"""
Router FastAPI de Estudio FFmpeg Local (`/api/v1/media/*`).
"""
import asyncio
from pathlib import Path
import tempfile
from typing import Literal

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile

from versa.modules.media_converter.engine import MEDIA_EXTENSIONS, inspect_media_file
from versa.modules.media_converter.service import (
    enqueue_audio_convert,
    enqueue_video_compress,
    enqueue_video_convert,
    enqueue_video_to_gif,
)
from versa.shared.uploads import cleanup_workspace_dir, save_upload_to_workspace


def create_media_converter_router() -> APIRouter:
    router = APIRouter(prefix="/api/v1/media", tags=["Local Media Studio"])

    @router.post("/inspect")
    async def inspect_local_media(file: UploadFile = File(...)):
        tmp_dir = Path(tempfile.mkdtemp(prefix="versa_media_inspect_"))
        try:
            saved = await save_upload_to_workspace(
                file, tmp_dir, allowed_extensions=MEDIA_EXTENSIONS, max_upload_mb=1024
            )
            return await asyncio.to_thread(inspect_media_file, saved)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        finally:
            cleanup_workspace_dir(tmp_dir)

    @router.post("/compress-video", status_code=201)
    async def compress_video_endpoint(
        request: Request,
        file: UploadFile = File(...),
        preset: Literal["balanced", "whatsapp", "compact"] = Form(default="balanced"),
        max_height: int | None = Form(default=None),
        trim_start: str = Form(default=""),
        trim_end: str = Form(default=""),
        mute_audio: bool = Form(default=False),
    ):
        created = await enqueue_video_compress(
            file,
            preset=preset,
            max_height=max_height,
            trim_start=trim_start,
            trim_end=trim_end,
            mute_audio=mute_audio,
            job_manager=request.app.state.job_manager,
            temp_storage=request.app.state.temp_storage,
        )
        return {"job": created}

    @router.post("/convert-audio", status_code=201)
    async def convert_audio_endpoint(
        request: Request,
        file: UploadFile = File(...),
        audio_format: Literal["mp3", "m4a", "wav", "opus", "flac"] = Form(default="mp3"),
        bitrate_kbps: Literal["320", "256", "192", "128"] = Form(default="192"),
        trim_start: str = Form(default=""),
        trim_end: str = Form(default=""),
    ):
        created = await enqueue_audio_convert(
            file,
            audio_format=audio_format,
            bitrate_kbps=bitrate_kbps,
            trim_start=trim_start,
            trim_end=trim_end,
            job_manager=request.app.state.job_manager,
            temp_storage=request.app.state.temp_storage,
        )
        return {"job": created}

    @router.post("/to-gif", status_code=201)
    async def video_to_gif_endpoint(
        request: Request,
        file: UploadFile = File(...),
        fps: int = Form(default=15),
        width: int = Form(default=480),
        trim_start: str = Form(default=""),
        trim_end: str = Form(default=""),
    ):
        created = await enqueue_video_to_gif(
            file,
            fps=fps,
            width=width,
            trim_start=trim_start,
            trim_end=trim_end,
            job_manager=request.app.state.job_manager,
            temp_storage=request.app.state.temp_storage,
        )
        return {"job": created}

    @router.post("/convert-video", status_code=201)
    async def convert_video_endpoint(
        request: Request,
        file: UploadFile = File(...),
        target_format: Literal["mp4", "mkv", "mov", "webm"] = Form(default="mp4"),
        trim_start: str = Form(default=""),
        trim_end: str = Form(default=""),
        mute_audio: bool = Form(default=False),
    ):
        created = await enqueue_video_convert(
            file,
            target_format=target_format,
            trim_start=trim_start,
            trim_end=trim_end,
            mute_audio=mute_audio,
            job_manager=request.app.state.job_manager,
            temp_storage=request.app.state.temp_storage,
        )
        return {"job": created}

    return router
