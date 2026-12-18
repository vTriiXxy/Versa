"""
Servicio adaptador que conecta el motor de descarga (`yt-dlp` + `FFmpeg`) con el
`VersaJobManager` global y el `TempStorageManager` para operar tanto en PC local como en VPS.
"""
from pathlib import Path
import time
from typing import Callable
import uuid
import zipfile

from downloader_app.core.engine import download_media
from downloader_app.core.models import DownloadOptions, DownloadResult, ProgressEvent
from downloader_app.core.system import get_download_path
from downloader_app.core.validators import (
    validate_audio_format,
    validate_audio_quality,
    validate_cookie_browser,
    validate_mode,
    validate_url,
    validate_video_quality,
)
from versa.config import VersaConfig
from versa.modules.downloader.schemas import CreateDownloadJobRequest
from versa.shared.job_manager import VersaJobManager
from versa.shared.models import JobExecutionResult, JobProgressUpdate, JobRunContext
from versa.shared.temp_storage import TempStorageManager


def _resolve_final_output_file(
    target_dir: Path,
    reported_filename: str | None,
    expected_ext: str,
    started_ts: float,
    isolated_workspace: bool,
) -> Path | None:
    """
    Localiza el archivo final real tras el postprocesado de FFmpeg (remux a MP4 o extracción a MP3/M4A/OPUS/WAV).
    Si en un workspace aislado de servidor se descargaron múltiples archivos (playlist), los empaqueta en un `.zip`.
    """
    if not target_dir.is_dir():
        return None

    if isolated_workspace:
        files = sorted(
            [
                p for p in target_dir.iterdir()
                if p.is_file() and not p.name.endswith((".part", ".ytdl", ".temp"))
            ],
            key=lambda p: p.stat().st_mtime,
        )
        if not files:
            return None
        if len(files) == 1:
            return files[0]

        zip_path = target_dir / "versa_playlist_bundle.zip"
        with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for f in files:
                if f != zip_path:
                    zf.write(f, arcname=f.name)
        return zip_path

    candidates: list[Path] = []
    if reported_filename:
        raw_path = Path(reported_filename)
        base_in_target = target_dir / raw_path.name
        candidates.append(base_in_target.with_suffix(f".{expected_ext}"))
        # yt-dlp a veces reporta sufijos de stream intermedios como `Titulo.f137.mp4`
        stem_parts = base_in_target.stem.rsplit(".", 1)
        if len(stem_parts) == 2 and stem_parts[1].startswith("f") and stem_parts[1][1:].isdigit():
            candidates.append(target_dir / f"{stem_parts[0]}.{expected_ext}")
        candidates.append(base_in_target)
        if raw_path.is_Absolute() if hasattr(raw_path, "is_Absolute") else raw_path.is_absolute():
            candidates.append(raw_path.with_suffix(f".{expected_ext}"))
            candidates.append(raw_path)

    for cand in candidates:
        if cand.is_file():
            return cand

    recent = [
        p for p in target_dir.iterdir()
        if p.is_file()
        and p.suffix.lower() == f".{expected_ext.lower()}"
        and p.stat().st_mtime >= (started_ts - 3.0)
    ]
    if recent:
        return max(recent, key=lambda p: p.stat().st_mtime)
    return None


def enqueue_download_job(
    payload: CreateDownloadJobRequest,
    *,
    config: VersaConfig,
    job_manager: VersaJobManager,
    temp_storage: TempStorageManager,
    download_fn: Callable[..., DownloadResult] = download_media,
) -> dict:
    """Valida la petición de descarga y la encola en el gestor universal de Versa."""
    mode = validate_mode(payload.mode)
    v_quality = validate_video_quality(payload.video_quality)
    a_quality = validate_audio_quality(payload.audio_quality)
    a_format = validate_audio_format(payload.audio_format)
    c_browser = validate_cookie_browser(payload.cookie_browser)

    is_valid, clean_url_or_err = validate_url(payload.url, allow_playlist=payload.allow_playlist)
    if not is_valid:
        raise ValueError(clean_url_or_err)

    job_id = uuid.uuid4().hex[:12]
    is_server_mode = config.mode == "server"

    if is_server_mode:
        target_dir = temp_storage.create_job_workspace(job_id)
        exposed_output_dir = None
    else:
        custom_out = (
            Path(payload.output_dir.strip()).expanduser()
            if payload.output_dir and payload.output_dir.strip()
            else config.output_dir
        )
        target_dir = get_download_path(mode, base_dir=custom_out)
        exposed_output_dir = str(target_dir)

    normalized_options = DownloadOptions(
        mode=mode,
        output_dir=target_dir,
        video_quality=v_quality,
        audio_quality=a_quality,
        audio_format=a_format,
        embed_metadata=bool(payload.embed_metadata),
        embed_thumbnail=bool(payload.embed_thumbnail),
        cookie_browser="none" if is_server_mode and c_browser == "auto" else c_browser,
        allow_playlist=bool(payload.allow_playlist),
        concurrent_fragments=config.concurrent_fragments,
        force_ipv4=config.force_ipv4,
    )

    expected_ext = a_format if mode == "audio" else "mp4"
    badge = f"{a_format.upper()} {a_quality}kbps" if mode == "audio" else f"MP4 {v_quality}"

    def _runner(ctx: JobRunContext) -> JobExecutionResult:
        started_ts = time.time()

        def _on_progress(ev: ProgressEvent) -> None:
            if ev.status == "finished":
                msg = "Procesando pistas y metadatos con FFmpeg..."
            elif ev.status == "downloading":
                msg = "Descargando flujo multimedia..."
            else:
                msg = None

            ctx.report_progress(
                JobProgressUpdate(
                    percent=ev.percent,
                    status_message=msg,
                    title=ev.title,
                    thumbnail=ev.thumbnail,
                    filename=Path(ev.filename).name if ev.filename else None,
                    downloaded_bytes=ev.downloaded_bytes,
                    total_bytes=ev.total_bytes,
                    speed=ev.speed,
                    eta=ev.eta,
                )
            )

        res = download_fn(
            clean_url_or_err,
            options=normalized_options,
            on_progress=_on_progress,
            on_status=ctx.report_log,
            cancel_event=ctx.cancel_event,
        )

        if res.cancelled or ctx.cancel_event.is_set():
            return JobExecutionResult(
                success=False,
                cancelled=True,
                title=res.title,
                error_message=res.error_message or "Descarga cancelada por el usuario.",
            )

        if not res.success:
            return JobExecutionResult(
                success=False,
                title=res.title,
                error_message=res.error_message or "No se pudo completar la descarga.",
            )

        final_file = _resolve_final_output_file(
            target_dir=target_dir,
            reported_filename=res.filename,
            expected_ext=expected_ext,
            started_ts=started_ts,
            isolated_workspace=is_server_mode,
        )

        file_id: str | None = None
        download_url: str | None = None
        resolved_name = Path(res.filename).name if res.filename else None

        if final_file is not None and final_file.is_file():
            resolved_name = final_file.name
            managed = temp_storage.register_file(
                final_file,
                download_name=final_file.name,
                persist_on_disk=not is_server_mode,
                cleanup_dir=target_dir if is_server_mode else None,
            )
            file_id = managed.id
            download_url = managed.download_url

        return JobExecutionResult(
            success=True,
            title=res.title,
            filename=resolved_name,
            output_dir=exposed_output_dir,
            file_path=final_file,
            file_id=file_id,
            download_url=download_url,
            metadata={
                "mode": mode,
                "format_badge": badge,
                "url": clean_url_or_err,
            },
        )

    return job_manager.submit_task(
        job_id=job_id,
        tool_id="downloader",
        tool_name="Media Downloader",
        input_summary=f"{badge} • {clean_url_or_err}",
        runner=_runner,
        params={
            "url": clean_url_or_err,
            "mode": mode,
            "video_quality": v_quality,
            "audio_quality": a_quality,
            "audio_format": a_format,
            "format_badge": badge,
        },
        title=payload.title,
        thumbnail=payload.thumbnail,
        output_dir=exposed_output_dir,
    )
