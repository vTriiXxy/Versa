"""
Servicio orquestador de Suite PDF: guarda archivos subidos en workspaces aislados,
ejecuta conversiones/ediciones en `VersaJobManager` con eventos SSE y registra resultados en `TempStorageManager`.
"""
from pathlib import Path
import uuid
from fastapi import UploadFile

from versa.modules.pdf_tools.engine import (
    PdfCompressionLevel,
    PdfImageFormat,
    PdfPageSizeMode,
    PdfSplitMode,
    compress_pdf,
    images_to_pdf,
    merge_pdfs,
    pdf_to_images,
    split_pdf,
)
from versa.shared.job_manager import VersaJobManager
from versa.shared.models import JobExecutionResult, JobProgressUpdate, JobRunContext
from versa.shared.temp_storage import TempStorageManager
from versa.shared.uploads import (
    bundle_files_as_zip,
    cleanup_workspace_dir,
    save_upload_to_workspace,
)

PDF_EXTENSIONS = frozenset({".pdf"})
IMAGE_EXTENSIONS = frozenset({".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".tiff"})


async def enqueue_pdf_to_images(
    upload: UploadFile,
    *,
    image_format: PdfImageFormat,
    dpi: int,
    quality: int,
    page_range: str,
    job_manager: VersaJobManager,
    temp_storage: TempStorageManager,
) -> dict:
    job_id = uuid.uuid4().hex[:12]
    workspace = temp_storage.create_job_workspace(job_id)
    input_dir = workspace / "input"
    output_dir = workspace / "output"

    try:
        pdf_path = await save_upload_to_workspace(
            upload, input_dir, allowed_extensions=PDF_EXTENSIONS
        )
    except Exception:
        cleanup_workspace_dir(workspace)
        raise

    fmt_label = "JPG" if image_format in ("jpg", "jpeg") else "PNG"

    def _runner(ctx: JobRunContext) -> JobExecutionResult:
        def _progress(pct: float, msg: str) -> None:
            ctx.report_progress(JobProgressUpdate(percent=pct, status_message=msg))

        try:
            files = pdf_to_images(
                pdf_path,
                output_dir,
                image_format=image_format,
                dpi=dpi,
                quality=quality,
                page_range=page_range,
                on_progress=_progress,
                cancel_event=ctx.cancel_event,
            )
        except Exception as exc:
            cleanup_workspace_dir(workspace)
            return JobExecutionResult(
                success=False,
                cancelled=ctx.cancel_event.is_set(),
                title=pdf_path.name,
                error_message=str(exc),
            )

        if len(files) == 1:
            final_file = files[0]
        else:
            zip_name = f"{pdf_path.stem}_paginas_{fmt_label.lower()}.zip"
            final_file = bundle_files_as_zip(files, workspace / zip_name)

        managed = temp_storage.register_file(
            final_file,
            download_name=final_file.name,
            persist_on_disk=False,
            cleanup_dir=workspace,
        )
        return JobExecutionResult(
            success=True,
            title=f"{pdf_path.stem} → {len(files)} {fmt_label}",
            filename=final_file.name,
            file_id=managed.id,
            download_url=managed.download_url,
            metadata={"pages_rendered": len(files), "dpi": dpi, "format": fmt_label},
        )

    return job_manager.submit_task(
        job_id=job_id,
        tool_id="pdf-to-image",
        tool_name="PDF a Imágenes HD",
        input_summary=f"{pdf_path.name} → {fmt_label} ({dpi} DPI)",
        runner=_runner,
        title=pdf_path.name,
    )


async def enqueue_merge_pdfs(
    uploads: list[UploadFile],
    *,
    output_name: str,
    job_manager: VersaJobManager,
    temp_storage: TempStorageManager,
) -> dict:
    job_id = uuid.uuid4().hex[:12]
    workspace = temp_storage.create_job_workspace(job_id)
    input_dir = workspace / "input"
    saved_paths: list[Path] = []

    try:
        for idx, up in enumerate(uploads):
            saved = await save_upload_to_workspace(
                up, input_dir, allowed_extensions=PDF_EXTENSIONS, prefix=f"{idx:03d}_"
            )
            saved_paths.append(saved)
    except Exception:
        cleanup_workspace_dir(workspace)
        raise

    clean_out = (output_name or "versa_unido").strip() or "versa_unido"
    if not clean_out.lower().endswith(".pdf"):
        clean_out = f"{clean_out}.pdf"
    final_path = workspace / Path(clean_out).name

    def _runner(ctx: JobRunContext) -> JobExecutionResult:
        def _progress(pct: float, msg: str) -> None:
            ctx.report_progress(JobProgressUpdate(percent=pct, status_message=msg))

        try:
            out_file, total_pages = merge_pdfs(
                saved_paths,
                final_path,
                on_progress=_progress,
                cancel_event=ctx.cancel_event,
            )
        except Exception as exc:
            cleanup_workspace_dir(workspace)
            return JobExecutionResult(
                success=False,
                cancelled=ctx.cancel_event.is_set(),
                title="Unir PDFs",
                error_message=str(exc),
            )

        managed = temp_storage.register_file(
            out_file,
            download_name=out_file.name,
            persist_on_disk=False,
            cleanup_dir=workspace,
        )
        return JobExecutionResult(
            success=True,
            title=f"{out_file.name} ({total_pages} págs)",
            filename=out_file.name,
            file_id=managed.id,
            download_url=managed.download_url,
            metadata={"files_merged": len(saved_paths), "total_pages": total_pages},
        )

    return job_manager.submit_task(
        job_id=job_id,
        tool_id="pdf-organizer",
        tool_name="Organizador PDF",
        input_summary=f"Unir {len(saved_paths)} PDFs → {final_path.name}",
        runner=_runner,
        title=final_path.name,
    )


async def enqueue_split_pdf(
    upload: UploadFile,
    *,
    mode: PdfSplitMode,
    page_range: str,
    chunk_size: int,
    job_manager: VersaJobManager,
    temp_storage: TempStorageManager,
) -> dict:
    job_id = uuid.uuid4().hex[:12]
    workspace = temp_storage.create_job_workspace(job_id)
    input_dir = workspace / "input"
    output_dir = workspace / "output"

    try:
        pdf_path = await save_upload_to_workspace(
            upload, input_dir, allowed_extensions=PDF_EXTENSIONS
        )
    except Exception:
        cleanup_workspace_dir(workspace)
        raise

    def _runner(ctx: JobRunContext) -> JobExecutionResult:
        def _progress(pct: float, msg: str) -> None:
            ctx.report_progress(JobProgressUpdate(percent=pct, status_message=msg))

        try:
            outputs = split_pdf(
                pdf_path,
                output_dir,
                mode=mode,
                page_range=page_range,
                chunk_size=chunk_size,
                on_progress=_progress,
                cancel_event=ctx.cancel_event,
            )
        except Exception as exc:
            cleanup_workspace_dir(workspace)
            return JobExecutionResult(
                success=False,
                cancelled=ctx.cancel_event.is_set(),
                title=pdf_path.name,
                error_message=str(exc),
            )

        if len(outputs) == 1:
            final_file = outputs[0]
        else:
            final_file = bundle_files_as_zip(outputs, workspace / f"{pdf_path.stem}_dividido.zip")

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
            metadata={"generated_files": len(outputs)},
        )

    summary = (
        f"Extraer ({page_range or 'todas'}) de {pdf_path.name}"
        if mode == "range"
        else f"Dividir cada {chunk_size} pág(s) • {pdf_path.name}"
    )
    return job_manager.submit_task(
        job_id=job_id,
        tool_id="pdf-organizer",
        tool_name="Organizador PDF",
        input_summary=summary,
        runner=_runner,
        title=pdf_path.name,
    )


async def enqueue_images_to_pdf(
    uploads: list[UploadFile],
    *,
    page_size: PdfPageSizeMode,
    output_name: str,
    job_manager: VersaJobManager,
    temp_storage: TempStorageManager,
) -> dict:
    job_id = uuid.uuid4().hex[:12]
    workspace = temp_storage.create_job_workspace(job_id)
    input_dir = workspace / "input"
    saved_images: list[Path] = []

    try:
        for idx, up in enumerate(uploads):
            saved = await save_upload_to_workspace(
                up, input_dir, allowed_extensions=IMAGE_EXTENSIONS, prefix=f"{idx:03d}_"
            )
            saved_images.append(saved)
    except Exception:
        cleanup_workspace_dir(workspace)
        raise

    clean_out = (output_name or "versa_imagenes").strip() or "versa_imagenes"
    if not clean_out.lower().endswith(".pdf"):
        clean_out = f"{clean_out}.pdf"
    final_path = workspace / Path(clean_out).name

    def _runner(ctx: JobRunContext) -> JobExecutionResult:
        def _progress(pct: float, msg: str) -> None:
            ctx.report_progress(JobProgressUpdate(percent=pct, status_message=msg))

        try:
            out_file, page_count = images_to_pdf(
                saved_images,
                final_path,
                page_size=page_size,
                on_progress=_progress,
                cancel_event=ctx.cancel_event,
            )
        except Exception as exc:
            cleanup_workspace_dir(workspace)
            return JobExecutionResult(
                success=False,
                cancelled=ctx.cancel_event.is_set(),
                title="Imágenes → PDF",
                error_message=str(exc),
            )

        managed = temp_storage.register_file(
            out_file,
            download_name=out_file.name,
            persist_on_disk=False,
            cleanup_dir=workspace,
        )
        return JobExecutionResult(
            success=True,
            title=f"{out_file.name} ({page_count} págs)",
            filename=out_file.name,
            file_id=managed.id,
            download_url=managed.download_url,
            metadata={"total_pages": page_count},
        )

    return job_manager.submit_task(
        job_id=job_id,
        tool_id="pdf-organizer",
        tool_name="Organizador PDF",
        input_summary=f"{len(saved_images)} imagen(es) → {final_path.name}",
        runner=_runner,
        title=final_path.name,
    )


async def enqueue_compress_pdf(
    upload: UploadFile,
    *,
    level: PdfCompressionLevel,
    job_manager: VersaJobManager,
    temp_storage: TempStorageManager,
) -> dict:
    job_id = uuid.uuid4().hex[:12]
    workspace = temp_storage.create_job_workspace(job_id)
    input_dir = workspace / "input"

    try:
        pdf_path = await save_upload_to_workspace(
            upload, input_dir, allowed_extensions=PDF_EXTENSIONS
        )
    except Exception:
        cleanup_workspace_dir(workspace)
        raise

    out_path = workspace / f"{pdf_path.stem}_comprimido.pdf"

    def _runner(ctx: JobRunContext) -> JobExecutionResult:
        def _progress(pct: float, msg: str) -> None:
            ctx.report_progress(JobProgressUpdate(percent=pct, status_message=msg))

        try:
            stats = compress_pdf(pdf_path, out_path, level=level, on_progress=_progress)
        except Exception as exc:
            cleanup_workspace_dir(workspace)
            return JobExecutionResult(
                success=False,
                title=pdf_path.name,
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
            title=f"{out_path.name} (-{stats['saved_percent']}%)",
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
        tool_id="pdf-organizer",
        tool_name="Organizador PDF",
        input_summary=f"Comprimir ({level}) • {pdf_path.name}",
        runner=_runner,
        title=pdf_path.name,
    )
