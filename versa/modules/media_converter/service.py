"""
Servicio orquestador de Estudio FFmpeg Local: recibe uploads multimedia,
ejecuta FFmpeg en segundo plano vía `VersaJobManager` con SSE y limpia al expirar TTL.
"""
import uuid
from fastapi import UploadFile

from versa.modules.media_converter.engine import (
    MEDIA_EXTENSIONS,
    LocalAudioFormat,
    LocalVideoFormat,
    VideoCompressPreset,
    compress_video,
    convert_audio_file,
    convert_video_container,
    video_to_gif,
)
from versa.shared.job_manager import VersaJobManager
from versa.shared.models import JobExecutionResult, JobProgressUpdate, JobRunContext
from versa.shared.temp_storage import TempStorageManager
from versa.shared.uploads import cleanup_workspace_dir, save_upload_to_workspace


async def enqueue_video_compress(
    upload: UploadFile,
    *,
    preset: VideoCompressPreset,
    max_height: int | None,
    trim_start: str,
    trim_end: str,
    mute_audio: bool,
    job_manager: VersaJobManager,
    temp_storage: TempStorageManager,
) -> dict:
    job_id = uuid.uuid4().hex[:12]
    workspace = temp_storage.create_job_workspace(job_id)
    input_dir = workspace / "input"

    try:
        src_path = await save_upload_to_workspace(
            upload, input_dir, allowed_extensions=MEDIA_EXTENSIONS, max_upload_mb=1024
        )
    except Exception:
        cleanup_workspace_dir(workspace)
        raise

    out_path = workspace / f"{src_path.stem}_comprimido.mp4"

    def _runner(ctx: JobRunContext) -> JobExecutionResult:
        def _progress(pct: float, msg: str) -> None:
            ctx.report_progress(JobProgressUpdate(percent=pct, status_message=msg))

        try:
            stats = compress_video(
                src_path,
                out_path,
                preset=preset,
                max_height=max_height,
                trim_start=trim_start,
                trim_end=trim_end,
                mute_audio=mute_audio,
                on_progress=_progress,
                cancel_event=ctx.cancel_event,
            )
        except Exception as exc:
            cleanup_workspace_dir(workspace)
            return JobExecutionResult(
                success=False,
                cancelled=ctx.cancel_event.is_set(),
                title=src_path.name,
                error_message=str(exc),
            )

        managed = temp_storage.register_file(
            stats["output_path"],
            download_name=out_path.name,
            persist_on_disk=False,
            cleanup_dir=workspace,
        )
        return JobExecutionResult(
            success=True,
            title=f"{out_path.name} ({stats['saved_percent']:+.1f}%)",
            filename=out_path.name,
            file_id=managed.id,
            download_url=managed.download_url,
            metadata={
                "original_bytes": stats["original_bytes"],
                "output_bytes": stats["output_bytes"],
                "saved_percent": stats["saved_percent"],
            },
        )

    return job_manager.submit_task(
        job_id=job_id,
        tool_id="local-media-studio",
        tool_name="Estudio FFmpeg Local",
        input_summary=f"Comprimir MP4 ({preset}) • {src_path.name}",
        runner=_runner,
        title=src_path.name,
    )


async def enqueue_audio_convert(
    upload: UploadFile,
    *,
    audio_format: LocalAudioFormat,
    bitrate_kbps: str,
    trim_start: str,
    trim_end: str,
    job_manager: VersaJobManager,
    temp_storage: TempStorageManager,
) -> dict:
    job_id = uuid.uuid4().hex[:12]
    workspace = temp_storage.create_job_workspace(job_id)
    input_dir = workspace / "input"

    try:
        src_path = await save_upload_to_workspace(
            upload, input_dir, allowed_extensions=MEDIA_EXTENSIONS, max_upload_mb=1024
        )
    except Exception:
        cleanup_workspace_dir(workspace)
        raise

    out_path = workspace / f"{src_path.stem}.{audio_format}"

    def _runner(ctx: JobRunContext) -> JobExecutionResult:
        def _progress(pct: float, msg: str) -> None:
            ctx.report_progress(JobProgressUpdate(percent=pct, status_message=msg))

        try:
            final_file = convert_audio_file(
                src_path,
                out_path,
                audio_format=audio_format,
                bitrate_kbps=bitrate_kbps,
                trim_start=trim_start,
                trim_end=trim_end,
                on_progress=_progress,
                cancel_event=ctx.cancel_event,
            )
        except Exception as exc:
            cleanup_workspace_dir(workspace)
            return JobExecutionResult(
                success=False,
                cancelled=ctx.cancel_event.is_set(),
                title=src_path.name,
                error_message=str(exc),
            )

        managed = temp_storage.register_file(
            final_file,
            download_name=final_file.name,
            persist_on_disk=False,
            cleanup_dir=workspace,
        )
        return JobExecutionResult(
            success=True,
            title=final_file.name,
            filename=final_file.name,
            file_id=managed.id,
            download_url=managed.download_url,
        )

    return job_manager.submit_task(
        job_id=job_id,
        tool_id="local-media-studio",
        tool_name="Estudio FFmpeg Local",
        input_summary=f"Extraer / Convertir a {audio_format.upper()} • {src_path.name}",
        runner=_runner,
        title=src_path.name,
    )


async def enqueue_video_to_gif(
    upload: UploadFile,
    *,
    fps: int,
    width: int,
    trim_start: str,
    trim_end: str,
    job_manager: VersaJobManager,
    temp_storage: TempStorageManager,
) -> dict:
    job_id = uuid.uuid4().hex[:12]
    workspace = temp_storage.create_job_workspace(job_id)
    input_dir = workspace / "input"

    try:
        src_path = await save_upload_to_workspace(
            upload, input_dir, allowed_extensions=MEDIA_EXTENSIONS, max_upload_mb=512
        )
    except Exception:
        cleanup_workspace_dir(workspace)
        raise

    out_path = workspace / f"{src_path.stem}.gif"

    def _runner(ctx: JobRunContext) -> JobExecutionResult:
        def _progress(pct: float, msg: str) -> None:
            ctx.report_progress(JobProgressUpdate(percent=pct, status_message=msg))

        try:
            final_file = video_to_gif(
                src_path,
                out_path,
                fps=fps,
                width=width,
                trim_start=trim_start,
                trim_end=trim_end,
                on_progress=_progress,
                cancel_event=ctx.cancel_event,
            )
        except Exception as exc:
            cleanup_workspace_dir(workspace)
            return JobExecutionResult(
                success=False,
                cancelled=ctx.cancel_event.is_set(),
                title=src_path.name,
                error_message=str(exc),
            )

        managed = temp_storage.register_file(
            final_file,
            download_name=final_file.name,
            persist_on_disk=False,
            cleanup_dir=workspace,
        )
        return JobExecutionResult(
            success=True,
            title=final_file.name,
            filename=final_file.name,
            file_id=managed.id,
            download_url=managed.download_url,
        )

    return job_manager.submit_task(
        job_id=job_id,
        tool_id="local-media-studio",
        tool_name="Estudio FFmpeg Local",
        input_summary=f"GIF ({fps} FPS, {width}px) • {src_path.name}",
        runner=_runner,
        title=src_path.name,
    )


async def enqueue_video_convert(
    upload: UploadFile,
    *,
    target_format: LocalVideoFormat,
    trim_start: str,
    trim_end: str,
    mute_audio: bool,
    job_manager: VersaJobManager,
    temp_storage: TempStorageManager,
) -> dict:
    job_id = uuid.uuid4().hex[:12]
    workspace = temp_storage.create_job_workspace(job_id)
    input_dir = workspace / "input"

    try:
        src_path = await save_upload_to_workspace(
            upload, input_dir, allowed_extensions=MEDIA_EXTENSIONS, max_upload_mb=1024
        )
    except Exception:
        cleanup_workspace_dir(workspace)
        raise

    out_path = workspace / f"{src_path.stem}_versa.{target_format}"

    def _runner(ctx: JobRunContext) -> JobExecutionResult:
        def _progress(pct: float, msg: str) -> None:
            ctx.report_progress(JobProgressUpdate(percent=pct, status_message=msg))

        try:
            final_file = convert_video_container(
                src_path,
                out_path,
                target_format=target_format,
                trim_start=trim_start,
                trim_end=trim_end,
                mute_audio=mute_audio,
                on_progress=_progress,
                cancel_event=ctx.cancel_event,
            )
        except Exception as exc:
            cleanup_workspace_dir(workspace)
            return JobExecutionResult(
                success=False,
                cancelled=ctx.cancel_event.is_set(),
                title=src_path.name,
                error_message=str(exc),
            )

        managed = temp_storage.register_file(
            final_file,
            download_name=final_file.name,
            persist_on_disk=False,
            cleanup_dir=workspace,
        )
        return JobExecutionResult(
            success=True,
            title=final_file.name,
            filename=final_file.name,
            file_id=managed.id,
            download_url=managed.download_url,
        )

    return job_manager.submit_task(
        job_id=job_id,
        tool_id="local-media-studio",
        tool_name="Estudio FFmpeg Local",
        input_summary=f"Convertir a {target_format.upper()} • {src_path.name}",
        runner=_runner,
        title=src_path.name,
    )
