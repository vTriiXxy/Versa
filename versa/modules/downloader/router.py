"""
Router FastAPI del módulo Media Downloader (`/api/v1/downloader/*`).
"""
import asyncio
from fastapi import APIRouter, HTTPException, Query, Request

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
    fetch_video_info,
)
from versa.modules.downloader.schemas import (
    CreateDownloadJobRequest,
    DownloaderCatalogResponse,
    MediaInfoResponse,
)
from versa.modules.downloader.service import enqueue_download_job


def create_downloader_router() -> APIRouter:
    router = APIRouter(prefix="/api/v1/downloader", tags=["Media Downloader"])

    @router.get("/catalog", response_model=DownloaderCatalogResponse)
    async def get_downloader_catalog(request: Request):
        cfg = request.app.state.config
        default_cookies = (
            "none"
            if cfg.mode == "server" and cfg.cookie_browser == "auto"
            else (cfg.cookie_browser or DEFAULT_COOKIE_BROWSER)
        )
        return DownloaderCatalogResponse(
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
                "cookie_browser": default_cookies,
                "embed_metadata": True,
                "embed_thumbnail": True,
                "allow_playlist": False,
            },
        )

    @router.get("/info", response_model=MediaInfoResponse)
    async def inspect_media_url(
        request: Request,
        url: str = Query(..., min_length=1, description="URL del video o playlist."),
        cookies: str = Query(default=DEFAULT_COOKIE_BROWSER, description="Modo de cookies."),
    ):
        cfg = request.app.state.config
        effective_cookies = "none" if cfg.mode == "server" and cookies == "auto" else cookies
        try:
            info = await asyncio.to_thread(
                fetch_video_info,
                url,
                effective_cookies,
                force_ipv4=cfg.force_ipv4,
            )
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        except RuntimeError as exc:
            raise HTTPException(status_code=502, detail=str(exc)) from exc
        return MediaInfoResponse(**info.to_dict())

    @router.post("/jobs", status_code=201)
    async def submit_download_job(payload: CreateDownloadJobRequest, request: Request):
        cfg = request.app.state.config
        job_manager = request.app.state.job_manager
        temp_storage = request.app.state.temp_storage
        download_fn = getattr(request.app.state, "download_fn", None)

        kwargs = {
            "config": cfg,
            "job_manager": job_manager,
            "temp_storage": temp_storage,
        }
        if download_fn is not None:
            kwargs["download_fn"] = download_fn

        try:
            created = enqueue_download_job(payload, **kwargs)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        return {"job": created}

    return router
