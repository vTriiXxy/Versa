"""
Router FastAPI para conversión de documentos Office a PDF (`/api/v1/office/*`).
"""
from fastapi import APIRouter, File, HTTPException, Request, UploadFile

from versa.modules.office_converter.engine import ALL_OFFICE_EXTENSIONS
from versa.modules.office_converter.service import enqueue_office_to_pdf


def create_office_router() -> APIRouter:
    router = APIRouter(prefix="/api/v1/office", tags=["Office Converter"])

    @router.get("/formats")
    async def list_supported_office_formats():
        return {"extensions": sorted(ALL_OFFICE_EXTENSIONS)}

    @router.post("/to-pdf", status_code=201)
    async def office_to_pdf_endpoint(
        request: Request,
        files: list[UploadFile] = File(...),
    ):
        if not files:
            raise HTTPException(status_code=400, detail="Sube al menos un archivo Office.")

        convert_fn = getattr(request.app.state, "office_convert_fn", None)
        kwargs = {
            "job_manager": request.app.state.job_manager,
            "temp_storage": request.app.state.temp_storage,
        }
        if convert_fn is not None:
            kwargs["convert_fn"] = convert_fn

        created = await enqueue_office_to_pdf(files, **kwargs)
        return {"job": created}

    return router
