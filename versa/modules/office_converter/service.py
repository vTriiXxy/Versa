"""
Servicio orquestador de Office → PDF: soporta lotes de 1 o varios documentos,
reporta progreso por archivo vía SSE y entrega `.pdf` o `.zip` vía `TempStorageManager`.
"""
from pathlib import Path
from typing import Callable
import uuid
from fastapi import UploadFile

from versa.modules.office_converter.engine import (
    ALL_OFFICE_EXTENSIONS,
    convert_office_file_to_pdf,
)
from versa.shared.job_manager import VersaJobManager
from versa.shared.models import JobExecutionResult, JobProgressUpdate, JobRunContext
from versa.shared.temp_storage import TempStorageManager
from versa.shared.uploads import (
    bundle_files_as_zip,
    cleanup_workspace_dir,
    save_upload_to_workspace,
)


async def enqueue_office_to_pdf(
    uploads: list[UploadFile],
    *,
    job_manager: VersaJobManager,
    temp_storage: TempStorageManager,
    convert_fn: Callable[[Path, Path], tuple[Path, str]] = convert_office_file_to_pdf,
) -> dict:
    job_id = uuid.uuid4().hex[:12]
    workspace = temp_storage.create_job_workspace(job_id)
    input_dir = workspace / "input"
    output_dir = workspace / "output"
    saved_paths: list[Path] = []

    try:
        for idx, up in enumerate(uploads):
            saved = await save_upload_to_workspace(
                up,
                input_dir,
                allowed_extensions=ALL_OFFICE_EXTENSIONS,
                prefix="" if len(uploads) == 1 else f"{idx:02d}_",
            )
            saved_paths.append(saved)
    except Exception:
        cleanup_workspace_dir(workspace)
        raise

    def _runner(ctx: JobRunContext) -> JobExecutionResult:
        generated_pdfs: list[Path] = []
        engines_used: list[str] = []
        total = len(saved_paths)

        for idx, src_path in enumerate(saved_paths, start=1):
            if ctx.cancel_event.is_set():
                cleanup_workspace_dir(workspace)
                return JobExecutionResult(
                    success=False,
                    cancelled=True,
                    title=src_path.name,
                    error_message="Conversión cancelada por el usuario.",
                )

            ctx.report_progress(
                JobProgressUpdate(
                    percent=((idx - 1) / total) * 100.0,
                    status_message=f"Convirtiendo {src_path.name} ({idx}/{total})...",
                )
            )
            try:
                pdf_out, engine_name = convert_fn(src_path, output_dir)
                generated_pdfs.append(pdf_out)
                if engine_name not in engines_used:
                    engines_used.append(engine_name)
            except Exception as exc:
                cleanup_workspace_dir(workspace)
                return JobExecutionResult(
                    success=False,
                    title=src_path.name,
                    error_message=str(exc),
                )

        if len(generated_pdfs) == 1:
            final_file = generated_pdfs[0]
        else:
            final_file = bundle_files_as_zip(
                generated_pdfs, workspace / "versa_office_pdfs.zip"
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
            metadata={"converted_count": len(generated_pdfs), "engines": engines_used},
        )

    summary = (
        f"{saved_paths[0].name} → PDF"
        if len(saved_paths) == 1
        else f"{len(saved_paths)} documentos Office → PDF"
    )
    return job_manager.submit_task(
        job_id=job_id,
        tool_id="office-to-pdf",
        tool_name="Office a PDF",
        input_summary=summary,
        runner=_runner,
        title=saved_paths[0].name if len(saved_paths) == 1 else f"Lote Office ({len(saved_paths)})",
    )
