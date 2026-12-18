"""
Aplicación principal FastAPI de Versa (Daily Utility Suite).
Unifica autenticación opcional por PIN, capacidades del sistema, cola global SSE,
entrega segura de archivos temporales, routers modulares y hosting estático de la SPA React.
"""
import asyncio
from contextlib import asynccontextmanager
import json
from pathlib import Path
import queue
from typing import Callable, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from downloader_app.core.models import DownloadResult
from downloader_app.core.system import get_download_path, open_directory_in_os
from versa import APP_NAME, APP_TAGLINE, __version__
from versa.config import VersaConfig
from versa.modules.downloader.router import create_downloader_router
from versa.modules.media_converter.router import create_media_converter_router
from versa.modules.office_converter.router import create_office_router
from versa.modules.pdf_tools.router import create_pdf_router
from versa.shared.capabilities import collect_system_capabilities
from versa.shared.job_manager import VersaJobManager
from versa.shared.security import SESSION_COOKIE_NAME, PinGuard
from versa.shared.temp_storage import TempStorageManager

REPO_ROOT = Path(__file__).resolve().parent.parent
BRAND_DIR = REPO_ROOT / "assets" / "brand"
FRONTEND_DIST_DIR = REPO_ROOT / "frontend" / "dist"


class UnlockPinRequest(BaseModel):
    pin: str = Field(..., min_length=1, description="PIN o clave de acceso configurada en VERSA_PIN.")


class OpenLocalFolderRequest(BaseModel):
    target: Literal["video", "audio", "downloads"] = "video"


def create_versa_app(
    config: VersaConfig | None = None,
    job_manager: VersaJobManager | None = None,
    temp_storage: TempStorageManager | None = None,
    download_fn: Callable[..., DownloadResult] | None = None,
    office_convert_fn: Callable[[Path, Path], tuple[Path, str]] | None = None,
    frontend_dist_dir: Path | None = None,
) -> FastAPI:
    """Fábrica principal del servidor FastAPI de Versa."""
    cfg = config or VersaConfig.from_env()
    owns_manager = job_manager is None
    manager = job_manager or VersaJobManager(
        max_workers=cfg.max_workers,
        max_history=cfg.max_job_history,
    )
    storage = temp_storage or TempStorageManager(
        base_dir=cfg.temp_dir,
        ttl_minutes=cfg.temp_ttl_minutes,
    )
    pin_guard = PinGuard(cfg)
    dist_dir = frontend_dist_dir if frontend_dist_dir is not None else FRONTEND_DIST_DIR

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        storage.cleanup_expired()
        yield
        if owns_manager:
            manager.shutdown(wait=False)

    app = FastAPI(
        title=f"{APP_NAME} API — {APP_TAGLINE}",
        description=(
            "Suite de utilidades diarias todo en uno para descarga multimedia, "
            "gestión de PDF y conversión de formatos."
        ),
        version=__version__,
        lifespan=lifespan,
    )

    allow_all_origins = "*" in cfg.cors_origins
    app.add_middleware(
        CORSMiddleware,
        allow_origins=list(cfg.cors_origins),
        allow_credentials=not allow_all_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.state.config = cfg
    app.state.job_manager = manager
    app.state.temp_storage = storage
    app.state.pin_guard = pin_guard
    if download_fn is not None:
        app.state.download_fn = download_fn
    if office_convert_fn is not None:
        app.state.office_convert_fn = office_convert_fn

    def verify_access(request: Request) -> None:
        pin_guard.require_auth(request)

    # ── Autenticación opcional (Modo Servidor / VPS) ─────────────────────────
    @app.get("/api/v1/auth/status", tags=["Auth"])
    async def get_auth_status(request: Request):
        return {
            "auth_required": pin_guard.enabled,
            "authenticated": pin_guard.is_request_authenticated(request),
            "mode": cfg.mode,
        }

    @app.post("/api/v1/auth/unlock", tags=["Auth"])
    async def unlock_with_pin(payload: UnlockPinRequest, response: Response):
        if not pin_guard.verify_pin(payload.pin):
            raise HTTPException(status_code=401, detail="PIN incorrecto.")
        token = pin_guard.issue_token() if pin_guard.enabled else ""
        if token:
            response.set_cookie(
                key=SESSION_COOKIE_NAME,
                value=token,
                httponly=True,
                samesite="lax",
                max_age=60 * 60 * 24 * 14,
            )
        return {"authenticated": True, "token": token}

    @app.post("/api/v1/auth/logout", tags=["Auth"])
    async def logout_session(response: Response):
        response.delete_cookie(key=SESSION_COOKIE_NAME)
        return {"authenticated": not pin_guard.enabled}

    # ── Sistema y Capacidades ────────────────────────────────────────────────
    @app.get("/api/v1/system/health", tags=["System"])
    async def get_health():
        return {
            "status": "ok",
            "app": APP_NAME,
            "version": __version__,
            "mode": cfg.mode,
            "auth_required": pin_guard.enabled,
        }

    @app.get(
        "/api/v1/system/capabilities",
        tags=["System"],
        dependencies=[Depends(verify_access)],
    )
    async def get_capabilities():
        return collect_system_capabilities(cfg)

    @app.post(
        "/api/v1/system/open-folder",
        tags=["System"],
        dependencies=[Depends(verify_access)],
    )
    async def open_local_folder(payload: OpenLocalFolderRequest, request: Request):
        if cfg.mode != "local":
            raise HTTPException(
                status_code=403,
                detail="Abrir carpetas del sistema está deshabilitado en modo servidor.",
            )
        client_host = request.client.host if request.client else ""
        if client_host not in ("127.0.0.1", "::1", "localhost", "testclient"):
            raise HTTPException(
                status_code=403,
                detail="Abrir carpetas solo se permite desde la máquina local.",
            )
        if payload.target == "downloads":
            from downloader_app.core.system import get_system_downloads_dir
            folder = cfg.output_dir if cfg.output_dir is not None else get_system_downloads_dir()
        else:
            folder = get_download_path(payload.target, base_dir=cfg.output_dir)

        try:
            await asyncio.to_thread(open_directory_in_os, folder)
        except OSError as exc:
            raise HTTPException(status_code=500, detail=f"No se pudo abrir la carpeta: {exc}") from exc
        return {"opened": str(folder)}

    # ── Gestión Global de Tareas y Eventos SSE ───────────────────────────────
    @app.get(
        "/api/v1/jobs",
        tags=["Jobs"],
        dependencies=[Depends(verify_access)],
    )
    async def list_all_jobs(tool_id: str | None = Query(default=None)):
        return {"jobs": manager.list_jobs(tool_id=tool_id)}

    @app.delete(
        "/api/v1/jobs/finished",
        tags=["Jobs"],
        dependencies=[Depends(verify_access)],
    )
    async def clear_finished_jobs(tool_id: str | None = Query(default=None)):
        removed = manager.clear_finished_jobs(tool_id=tool_id)
        storage.cleanup_expired()
        return {"removed": removed}

    @app.get(
        "/api/v1/jobs/{job_id}",
        tags=["Jobs"],
        dependencies=[Depends(verify_access)],
    )
    async def get_single_job(job_id: str):
        job = manager.get_job(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail="Tarea no encontrada.")
        return {"job": job}

    @app.post(
        "/api/v1/jobs/{job_id}/cancel",
        tags=["Jobs"],
        dependencies=[Depends(verify_access)],
    )
    async def cancel_single_job(job_id: str):
        job = manager.cancel_job(job_id)
        if job is None:
            raise HTTPException(status_code=404, detail="Tarea no encontrada.")
        return {"job": job}

    @app.get(
        "/api/v1/events",
        tags=["Events"],
        dependencies=[Depends(verify_access)],
    )
    async def stream_global_events(
        request: Request,
        once: bool = Query(default=False, include_in_schema=False),
    ):
        sub_queue = manager.subscribe()

        async def event_generator():
            try:
                snapshot_json = json.dumps({"jobs": manager.list_jobs()}, ensure_ascii=False)
                yield f"event: snapshot\ndata: {snapshot_json}\n\n"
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

    # ── Entrega de Archivos Procesados / Temporales ──────────────────────────
    @app.get(
        "/api/v1/files/{file_id}",
        tags=["Files"],
        dependencies=[Depends(verify_access)],
    )
    async def download_managed_file(file_id: str):
        managed = storage.get_file(file_id)
        if managed is None:
            raise HTTPException(
                status_code=404,
                detail="El archivo solicitado ya expiró o no existe.",
            )
        return FileResponse(
            path=str(managed.path),
            filename=managed.download_name,
            media_type=managed.media_type,
        )

    # ── Routers Modulares de Herramientas ────────────────────────────────────
    app.include_router(create_downloader_router(), dependencies=[Depends(verify_access)])
    app.include_router(create_pdf_router(), dependencies=[Depends(verify_access)])
    app.include_router(create_office_router(), dependencies=[Depends(verify_access)])
    app.include_router(create_media_converter_router(), dependencies=[Depends(verify_access)])

    # ── Activos de Marca (/brand) y Frontend SPA React (/) ───────────────────
    if BRAND_DIR.is_dir():
        app.mount("/brand", StaticFiles(directory=str(BRAND_DIR)), name="brand")

    if dist_dir.is_dir() and (dist_dir / "assets").is_dir():
        app.mount("/assets", StaticFiles(directory=str(dist_dir / "assets")), name="spa-assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa(full_path: str):
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404, detail="Endpoint API no encontrado.")

        if dist_dir.is_dir():
            if full_path:
                candidate = (dist_dir / full_path).resolve()
                try:
                    candidate.relative_to(dist_dir.resolve())
                    if candidate.is_file():
                        return FileResponse(str(candidate))
                except ValueError:
                    pass

            index_html = dist_dir / "index.html"
            if index_html.is_file():
                return FileResponse(str(index_html))

        return HTMLResponse(
            status_code=503,
            content=(
                "<html><body style='background:#0B1020;color:#E2E8F0;font-family:system-ui;padding:3rem'>"
                "<h2>Versa — Frontend no compilado aún</h2>"
                "<p>Ejecuta <code>cd frontend && npm run build</code> o inicia con <code>python start.py</code>.</p>"
                "<p>Documentación interactiva API disponible en <a style='color:#15B8DF' href='/docs'>/docs</a>.</p>"
                "</body></html>"
            ),
        )

    return app
