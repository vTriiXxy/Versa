"""
Utilidades compartidas para recepción segura de archivos subidos (`UploadFile`)
y empaquetado de múltiples resultados en `.zip` dentro de workspaces aislados.
"""
from pathlib import Path
import re
import shutil
import zipfile
from fastapi import HTTPException, UploadFile

DEFAULT_MAX_UPLOAD_MB = 250
_UNSAFE_FILENAME_CHARS = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


def sanitize_filename(raw_name: str | None, fallback: str = "archivo") -> str:
    """Normaliza un nombre de archivo subido evitando path traversal y caracteres inválidos."""
    candidate = Path(raw_name or fallback).name
    cleaned = _UNSAFE_FILENAME_CHARS.sub("_", candidate).strip(" .")
    return cleaned or fallback


def validate_extension(filename: str, allowed_extensions: frozenset[str]) -> str:
    """Valida y retorna la extensión en minúsculas (con punto) de un archivo subido."""
    ext = Path(filename).suffix.lower()
    if ext not in allowed_extensions:
        allowed_list = ", ".join(sorted(allowed_extensions))
        raise HTTPException(
            status_code=400,
            detail=f"Formato no soportado ('{ext or 'sin extensión'}'). Permitidos: {allowed_list}.",
        )
    return ext


async def save_upload_to_workspace(
    upload: UploadFile,
    dest_dir: Path,
    *,
    allowed_extensions: frozenset[str] | None = None,
    prefix: str = "",
    max_upload_mb: int = DEFAULT_MAX_UPLOAD_MB,
) -> Path:
    """Guarda un UploadFile en `dest_dir` validando extensión y límite de tamaño."""
    safe_name = sanitize_filename(upload.filename)
    if allowed_extensions is not None:
        validate_extension(safe_name, allowed_extensions)

    dest_dir.mkdir(parents=True, exist_ok=True)
    target = dest_dir / f"{prefix}{safe_name}"

    # Evitar colisiones si suben dos archivos con el mismo nombre
    counter = 1
    stem = target.stem
    suffix = target.suffix
    while target.exists():
        target = dest_dir / f"{stem}_{counter}{suffix}"
        counter += 1

    max_bytes = max(1, max_upload_mb) * 1024 * 1024
    written = 0

    try:
        with target.open("wb") as out_fh:
            while True:
                chunk = await upload.read(1024 * 1024)
                if not chunk:
                    break
                written += len(chunk)
                if written > max_bytes:
                    raise HTTPException(
                        status_code=413,
                        detail=f"El archivo '{safe_name}' supera el límite permitido de {max_upload_mb} MB.",
                    )
                out_fh.write(chunk)
    except Exception:
        target.unlink(missing_ok=True)
        raise
    finally:
        await upload.close()

    if written == 0:
        target.unlink(missing_ok=True)
        raise HTTPException(
            status_code=400,
            detail=f"El archivo '{safe_name}' está vacío.",
        )

    return target


def bundle_files_as_zip(files: list[Path], zip_path: Path) -> Path:
    """Empaqueta una lista de archivos en un único archivo ZIP comprimido."""
    used_names: dict[str, int] = {}
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for file_path in files:
            arcname = file_path.name
            count = used_names.get(arcname, 0)
            used_names[arcname] = count + 1
            if count > 0:
                arcname = f"{file_path.stem}_{count}{file_path.suffix}"
            zf.write(file_path, arcname=arcname)
    return zip_path


def cleanup_workspace_dir(workspace_dir: Path) -> None:
    """Elimina de forma segura un directorio temporal de trabajo."""
    shutil.rmtree(workspace_dir, ignore_errors=True)
