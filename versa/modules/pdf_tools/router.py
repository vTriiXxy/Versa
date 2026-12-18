"""
Router FastAPI de Suite PDF (`/api/v1/pdf/*`).
"""
import asyncio
import tempfile
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile

from versa.modules.pdf_tools.engine import inspect_pdf
from versa.modules.pdf_tools.service import (
    PDF_EXTENSIONS,
    enqueue_compress_pdf,
    enqueue_images_to_pdf,
    enqueue_merge_pdfs,
    enqueue_pdf_to_images,
    enqueue_split_pdf,
)
from versa.shared.uploads import cleanup_workspace_dir, save_upload_to_workspace


def create_pdf_router() -> APIRouter:
    router = APIRouter(prefix="/api/v1/pdf", tags=["PDF Suite"])

    @router.post("/inspect")
    async def inspect_uploaded_pdf(file: UploadFile = File(...)):
        tmp_dir = Path(tempfile.mkdtemp(prefix="versa_pdf_inspect_"))
        try:
            saved = await save_upload_to_workspace(
                file, tmp_dir, allowed_extensions=PDF_EXTENSIONS
            )
            info = await asyncio.to_thread(inspect_pdf, saved)
            return info
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        finally:
            cleanup_workspace_dir(tmp_dir)

    @router.post("/to-images", status_code=201)
    async def pdf_to_images_endpoint(
        request: Request,
        file: UploadFile = File(...),
        image_format: Literal["png", "jpeg", "jpg"] = Form(default="png"),
        dpi: int = Form(default=150),
        quality: int = Form(default=90),
        page_range: str = Form(default=""),
    ):
        norm_fmt = "jpeg" if image_format in ("jpg", "jpeg") else "png"
        created = await enqueue_pdf_to_images(
            file,
            image_format=norm_fmt,
            dpi=dpi,
            quality=quality,
            page_range=page_range,
            job_manager=request.app.state.job_manager,
            temp_storage=request.app.state.temp_storage,
        )
        return {"job": created}

    @router.post("/merge", status_code=201)
    async def merge_pdfs_endpoint(
        request: Request,
        files: list[UploadFile] = File(...),
        output_name: str = Form(default="versa_unido.pdf"),
    ):
        if len(files) < 2:
            raise HTTPException(status_code=400, detail="Sube al menos 2 archivos PDF para unir.")
        created = await enqueue_merge_pdfs(
            files,
            output_name=output_name,
            job_manager=request.app.state.job_manager,
            temp_storage=request.app.state.temp_storage,
        )
        return {"job": created}

    @router.post("/split", status_code=201)
    async def split_pdf_endpoint(
        request: Request,
        file: UploadFile = File(...),
        mode: Literal["range", "split_all"] = Form(default="range"),
        page_range: str = Form(default=""),
        chunk_size: int = Form(default=1),
    ):
        created = await enqueue_split_pdf(
            file,
            mode=mode,
            page_range=page_range,
            chunk_size=chunk_size,
            job_manager=request.app.state.job_manager,
            temp_storage=request.app.state.temp_storage,
        )
        return {"job": created}

    @router.post("/from-images", status_code=201)
    async def images_to_pdf_endpoint(
        request: Request,
        files: list[UploadFile] = File(...),
        page_size: Literal["fit", "a4", "letter"] = Form(default="fit"),
        output_name: str = Form(default="versa_imagenes.pdf"),
    ):
        if not files:
            raise HTTPException(status_code=400, detail="Sube al menos una imagen.")
        created = await enqueue_images_to_pdf(
            files,
            page_size=page_size,
            output_name=output_name,
            job_manager=request.app.state.job_manager,
            temp_storage=request.app.state.temp_storage,
        )
        return {"job": created}

    @router.post("/compress", status_code=201)
    async def compress_pdf_endpoint(
        request: Request,
        file: UploadFile = File(...),
        level: Literal["lossless", "balanced", "maximum"] = Form(default="balanced"),
    ):
        created = await enqueue_compress_pdf(
            file,
            level=level,
            job_manager=request.app.state.job_manager,
            temp_storage=request.app.state.temp_storage,
        )
        return {"job": created}

    return router
