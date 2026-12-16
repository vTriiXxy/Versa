"""
Aplicación FastAPI para el servicio local de descargas.
Expone la API REST `/api/v1/...`, stream de eventos SSE `/api/v1/events`,
documentación OpenAPI `/docs` y la interfaz web moderna en `/`.
"""
import asyncio
from contextlib import asynccontextmanager
import json
from pathlib import Path
import queue

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from downloader_app import __version__
from downloader_app.config import AppConfig
from downloader_app.core import (
    AUDIO_FORMATS,
    AUDIO_QUALITIES,
    DEFAULT_AUDIO_FORMAT,
    DEFAULT_AUDIO_QUALITY,
    DEFAULT_COOKIE_BROWSER,
    DEFAULT_VIDEO_QUALITY,
    SUPPORTED_BROWSERS,
    VALID_MODES,
    VIDEO_QUALITIES,
    DownloadOptions,
    detect_js_runtimes,
    fetch_video_info,
    find_ffmpeg,
    get_download_path,
    get_system_downloads_dir,
    open_directory_in_os,
)
from downloader_app.services.job_manager import JobManager
from downloader_app.web.schemas import (
    CatalogResponse,
    CreateJobRequest,
    HealthResponse,
    OpenFolderRequest,
    VideoInfoResponse,
)

STATIC_DIR = Path(__file__).resolve().parent / "static"


def create_app(
    config: AppConfig | None = None,
    job_manager: JobManager | None = None,
) -> FastAPI:
    """Fábrica de aplicación FastAPI lista para ejecución independiente o integración."""
    cfg = config or AppConfig.from_env()
    owns_manager = job_manager is None
    manager = job_manager or JobManager(
        max_workers=cfg.max_workers,
        max_history=cfg.max_job_history,
        default_output_dir=str(cfg.output_dir) if cfg.output_dir else None,
    )

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        yield
        if owns_manager:
            manager.shutdown(wait=False)

    app = FastAPI(
        title="YouTube Video Downloader API",
        description=(
            "Microservicio local para descarga de video (MP4) y audio (MP3/M4A/OPUS/WAV) "
            "con cola asíncrona y eventos en tiempo real (SSE)."
        ),
        version=__version__,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(cfg.cors_origins),
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.state.config = cfg
    app.state.job_manager = manager

    if STATIC_DIR.is_dir():
        app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

    @app.get("/", include_in_schema=False)
    async def serve_index():
        index_file = STATIC_DIR / "index.html"
        if not index_file.is_file():
            raise HTTPException(status_code=404, detail="Interfaz web no encontrada.")
        return FileResponse(str(index_file))

    @app.get("/api/v1/health", response_model=HealthResponse, tags=["System"])
    async def get_health():
        ffmpeg_path = find_ffmpeg()
        runtimes = list(detect_js_runtimes().keys())
        base_downloads = cfg.output_dir if cfg.output_dir is not None else get_system_downloads_dir()
        video_dir = get_download_path("video", base_dir=cfg.output_dir)
        audio_dir = get_download_path("audio", base_dir=cfg.output_dir)
        return HealthResponse(
            version=__version__,
            ffmpeg_available=ffmpeg_path is not None,
            ffmpeg_path=ffmpeg_path,
            js_runtimes=runtimes,
            downloads_dir=str(base_downloads),
            video_dir=str(video_dir),
            audio_dir=str(audio_dir),
        )

    @app.get("/api/v1/catalog", response_model=CatalogResponse, tags=["System"])
    async def get_catalog():
        return CatalogResponse(
            modes=list(VALID_MODES),
            video_qualities=list(VIDEO_QUALITIES),
            audio_qualities=list(AUDIO_QUALITIES),
            audio_formats=list(AUDIO_FORMATS),
            cookie_browsers=list(SUPPORTED_BROWSERS),
            defaults={
                "mode": "video",
                "video_quality": DEFAULT_VIDEO_QUALITY,
                "audio_quality": DEFAULT_AUDIO_QUALITY,
                "audio_format": DEFAULT_AUDIO_FORMAT,
                "cookie_browser": cfg.cookie_browser or DEFAULT_COOKIE_BROWSER,
                "embed_metadata": True,
                "embed_thumbnail": True,
                "allow_playlist": False,
            },
        )

    @app.get("/api/v1/info", response_model=VideoInfoResponse, tags=["Media"])
    async def inspect_url(
        url: str = Query(..., min_length=1, description="URL del video o playlist a consultar."),
        cookies: str = Query(default=DEFAULT_COOKIE_BROWSER, description="Modo de cookies."),
    ):
        try:
            info = await asyncio.to_thread(fetch_video_info, url, cookies)
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e
        except RuntimeError as e:
            raise HTTPException(status_code=502, detail=str(e)) from e
        return VideoInfoResponse(**info.to_dict())

    @app.get("/api/v1/jobs", tags=["Jobs"])
    async def list_jobs():
        return {"jobs": manager.list_jobs()}

    @app.post("/api/v1/jobs", status_code=201, tags=["Jobs"])
    async def create_job(payload: CreateJobRequest):
        clean_out = payload.output_dir.strip() if payload.output_dir and payload.output_dir.strip() else None
        options = DownloadOptions(
            mode=payload.mode,
            output_dir=clean_out,
            video_quality=payload.video_quality,
            audio_quality=payload.audio_quality,
            audio_format=payload.audio_format,
            embed_metadata=payload.embed_metadata,
            embed_thumbnail=payload.embed_thumbnail,
            cookie_browser=payload.cookie_browser,
            allow_playlist=payload.allow_playlist,
        )
        try:
            created = manager.submit_job(
                payload.url,
                options=options,
                title=payload.title,
                thumbnail=payload.thumbnail,
            )
        except ValueError as e:
            raise HTTPException(status_code=400, detail=str(e)) from e
        return {"job": created}

    @app.delete("/api/v1/jobs/finished", tags=["Jobs"])
    async def clear_finished():
        removed = manager.clear_finished_jobs()
        return {"removed": removed}

    @app.get("/api/v1/jobs/{job_id}", tags=["Jobs"])
    async def get_job(job_id: str):
        job = manager.get_job(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail="Tarea no encontrada.")
        return {"job": job}

    @app.post("/api/v1/jobs/{job_id}/cancel", tags=["Jobs"])
    async def cancel_job(job_id: str):
        job = manager.cancel_job(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail="Tarea no encontrada.")
        return {"job": job}

    @app.get("/api/v1/events", tags=["Events"])
    async def stream_events(
        request: Request,
        once: bool = Query(default=False, include_in_schema=False),
    ):
        sub_queue = manager.subscribe()

        async def event_generator():
            try:
                initial_payload = json.dumps({"jobs": manager.list_jobs()}, ensure_ascii=False)
                yield f"event: snapshot\ndata: {initial_payload}\n\n"
                if once:
                    return

                idle_ticks = 0
                while True:
                    if await request.is_disconnected():
                        break
                    try:
                        msg = await asyncio.to_thread(sub_queue.get, True, 1.0)
                        idle_ticks = 0
                        ev_name = msg.get("event", "message")
                        data_json = json.dumps(msg.get("data", {}), ensure_ascii=False)
                        yield f"event: {ev_name}\ndata: {data_json}\n\n"
                    except queue.Empty:
                        idle_ticks += 1
                        if idle_ticks >= 15:
                            idle_ticks = 0
                            yield ": keepalive\n\n"
            except asyncio.CancelledError:
                return
            finally:
                manager.unsubscribe(sub_queue)

        return StreamingResponse(
            event_generator(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "Connection": "keep-alive",
                "X-Accel-Buffering": "no",
            },
        )

    @app.post("/api/v1/system/open-folder", tags=["System"])
    async def open_folder(payload: OpenFolderRequest, request: Request):
        client_host = request.client.host if request.client else ""
        if client_host not in ("127.0.0.1", "::1", "localhost", "testclient"):
            raise HTTPException(
                status_code=403,
                detail="Abrir carpetas del sistema solo está permitido desde el equipo local.",
            )
        target = get_download_path(payload.mode, base_dir=cfg.output_dir)
        try:
            await asyncio.to_thread(open_directory_in_os, target)
        except OSError as e:
            raise HTTPException(status_code=500, detail=f"No se pudo abrir la carpeta: {e}") from e
        return {"opened": str(target)}

    return app
