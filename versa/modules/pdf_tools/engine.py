"""
Motor puro de procesamiento de documentos PDF e imágenes mediante PyMuPDF (`pymupdf`) y `Pillow`.
"""
import io
from pathlib import Path
import shutil
import threading
from typing import Callable, Literal

from PIL import Image, ImageOps
import pymupdf

PdfImageFormat = Literal["png", "jpeg"]
PdfSplitMode = Literal["range", "split_all"]
PdfPageSizeMode = Literal["fit", "a4", "letter"]
PdfCompressionLevel = Literal["lossless", "balanced", "maximum"]

PAGE_PRESETS_PT: dict[str, tuple[float, float]] = {
    "a4": (595.0, 842.0),
    "letter": (612.0, 792.0),
}


def parse_page_ranges(range_spec: str, total_pages: int) -> list[int]:
    """
    Convierte una especificación humana (ej. '1-3, 5, 8-10') en índices 0-based validados.
    Si `range_spec` está vacío, retorna todas las páginas `[0..total_pages-1]`.
    """
    if total_pages <= 0:
        raise ValueError("El documento PDF no contiene páginas.")

    clean = (range_spec or "").strip()
    if not clean:
        return list(range(total_pages))

    selected: list[int] = []
    seen: set[int] = set()

    for raw_part in clean.split(","):
        part = raw_part.strip()
        if not part:
            continue

        if "-" in part:
            bounds = part.split("-", 1)
            if len(bounds) != 2 or not bounds[0].strip().isdigit() or not bounds[1].strip().isdigit():
                raise ValueError(f"Rango de páginas inválido: '{part}'. Usa formato ej. '1-4, 6'.")
            start = int(bounds[0].strip())
            end = int(bounds[1].strip())
            if start < 1 or end < start or end > total_pages:
                raise ValueError(
                    f"El rango '{part}' está fuera de los límites del PDF (1-{total_pages})."
                )
            for page_num in range(start, end + 1):
                idx = page_num - 1
                if idx not in seen:
                    seen.add(idx)
                    selected.append(idx)
        else:
            if not part.isdigit():
                raise ValueError(f"Número de página inválido: '{part}'.")
            page_num = int(part)
            if page_num < 1 or page_num > total_pages:
                raise ValueError(
                    f"La página {page_num} está fuera de los límites del PDF (1-{total_pages})."
                )
            idx = page_num - 1
            if idx not in seen:
                seen.add(idx)
                selected.append(idx)

    if not selected:
        raise ValueError("No se especificó ninguna página válida.")
    return selected


def _open_pdf_checked(pdf_path: Path) -> pymupdf.Document:
    try:
        doc = pymupdf.open(str(pdf_path))
    except Exception as exc:
        raise ValueError(f"No se pudo abrir '{pdf_path.name}' como PDF válido: {exc}") from exc

    if doc.needs_pass:
        doc.close()
        raise ValueError(f"El archivo '{pdf_path.name}' está protegido con contraseña.")
    if doc.page_count <= 0:
        doc.close()
        raise ValueError(f"El archivo '{pdf_path.name}' no tiene páginas.")
    return doc


def inspect_pdf(pdf_path: Path) -> dict:
    """Obtiene metadatos rápidos de un PDF (páginas, tamaño y dimensiones de la primera página)."""
    with _open_pdf_checked(pdf_path) as doc:
        first_rect = doc[0].rect
        meta = doc.metadata or {}
        return {
            "filename": pdf_path.name,
            "page_count": doc.page_count,
            "size_bytes": pdf_path.stat().st_size,
            "title": (meta.get("title") or "").strip() or None,
            "author": (meta.get("author") or "").strip() or None,
            "first_page_width_pt": round(float(first_rect.width), 1),
            "first_page_height_pt": round(float(first_rect.height), 1),
        }


def pdf_to_images(
    pdf_path: Path,
    output_dir: Path,
    *,
    image_format: PdfImageFormat = "png",
    dpi: int = 150,
    quality: int = 90,
    page_range: str = "",
    on_progress: Callable[[float, str], None] | None = None,
    cancel_event: threading.Event | None = None,
) -> list[Path]:
    """Renderiza las páginas seleccionadas de un PDF a imágenes PNG o JPEG."""
    fmt = "jpeg" if image_format in ("jpg", "jpeg") else "png"
    safe_dpi = max(72, min(300, int(dpi)))
    safe_quality = max(40, min(100, int(quality)))
    output_dir.mkdir(parents=True, exist_ok=True)

    rendered_files: list[Path] = []
    stem = pdf_path.stem or "documento"

    with _open_pdf_checked(pdf_path) as doc:
        indices = parse_page_ranges(page_range, doc.page_count)
        total = len(indices)
        pad_width = max(2, len(str(doc.page_count)))

        for step_idx, page_idx in enumerate(indices, start=1):
            if cancel_event is not None and cancel_event.is_set():
                raise RuntimeError("Operación cancelada por el usuario.")

            page = doc[page_idx]
            pix = page.get_pixmap(dpi=safe_dpi, alpha=(fmt == "png"))
            page_label = str(page_idx + 1).zfill(pad_width)

            if fmt == "png":
                out_file = output_dir / f"{stem}_pag_{page_label}.png"
                pix.save(str(out_file))
            else:
                out_file = output_dir / f"{stem}_pag_{page_label}.jpg"
                img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
                img.save(str(out_file), format="JPEG", quality=safe_quality, optimize=True)

            rendered_files.append(out_file)
            if on_progress is not None:
                pct = (step_idx / total) * 100.0
                on_progress(pct, f"Renderizada página {step_idx} de {total}...")

    return rendered_files


def merge_pdfs(
    pdf_paths: list[Path],
    output_path: Path,
    *,
    on_progress: Callable[[float, str], None] | None = None,
    cancel_event: threading.Event | None = None,
) -> tuple[Path, int]:
    """Combina múltiples documentos PDF en orden secuencial."""
    if len(pdf_paths) < 2:
        raise ValueError("Debes subir al menos 2 archivos PDF para unirlos.")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    merged = pymupdf.open()
    total = len(pdf_paths)

    try:
        for idx, path in enumerate(pdf_paths, start=1):
            if cancel_event is not None and cancel_event.is_set():
                raise RuntimeError("Operación cancelada por el usuario.")
            with _open_pdf_checked(path) as src:
                merged.insert_pdf(src)
            if on_progress is not None:
                on_progress((idx / total) * 90.0, f"Unido archivo {idx} de {total}: {path.name}")

        merged.save(str(output_path), garbage=2, deflate=True)
        total_pages = merged.page_count
    finally:
        merged.close()

    if on_progress is not None:
        on_progress(100.0, f"PDF unido ({total_pages} páginas).")
    return output_path, total_pages


def split_pdf(
    pdf_path: Path,
    output_dir: Path,
    *,
    mode: PdfSplitMode = "range",
    page_range: str = "",
    chunk_size: int = 1,
    on_progress: Callable[[float, str], None] | None = None,
    cancel_event: threading.Event | None = None,
) -> list[Path]:
    """Extrae un rango específico a 1 PDF o divide todo el documento en lotes de N páginas."""
    output_dir.mkdir(parents=True, exist_ok=True)
    stem = pdf_path.stem or "documento"
    outputs: list[Path] = []

    with _open_pdf_checked(pdf_path) as src:
        if mode == "range":
            indices = parse_page_ranges(page_range, src.page_count)
            out_file = output_dir / f"{stem}_extracto.pdf"
            out_doc = pymupdf.open()
            try:
                for step_idx, page_idx in enumerate(indices, start=1):
                    if cancel_event is not None and cancel_event.is_set():
                        raise RuntimeError("Operación cancelada por el usuario.")
                    out_doc.insert_pdf(src, from_page=page_idx, to_page=page_idx)
                    if on_progress is not None:
                        on_progress(
                            (step_idx / len(indices)) * 90.0,
                            f"Extrayendo página {page_idx + 1}...",
                        )
                out_doc.save(str(out_file), garbage=2, deflate=True)
            finally:
                out_doc.close()
            outputs.append(out_file)
        else:
            step = max(1, int(chunk_size))
            chunks = [
                (start, min(start + step - 1, src.page_count - 1))
                for start in range(0, src.page_count, step)
            ]
            pad_width = max(2, len(str(src.page_count)))
            for idx, (start_p, end_p) in enumerate(chunks, start=1):
                if cancel_event is not None and cancel_event.is_set():
                    raise RuntimeError("Operación cancelada por el usuario.")
                label = (
                    f"{str(start_p + 1).zfill(pad_width)}"
                    if start_p == end_p
                    else f"{str(start_p + 1).zfill(pad_width)}-{str(end_p + 1).zfill(pad_width)}"
                )
                out_file = output_dir / f"{stem}_pag_{label}.pdf"
                out_doc = pymupdf.open()
                try:
                    out_doc.insert_pdf(src, from_page=start_p, to_page=end_p)
                    out_doc.save(str(out_file), garbage=2, deflate=True)
                finally:
                    out_doc.close()
                outputs.append(out_file)
                if on_progress is not None:
                    on_progress(
                        (idx / len(chunks)) * 100.0,
                        f"Generado bloque {idx} de {len(chunks)}...",
                    )

    return outputs


def images_to_pdf(
    image_paths: list[Path],
    output_path: Path,
    *,
    page_size: PdfPageSizeMode = "fit",
    on_progress: Callable[[float, str], None] | None = None,
    cancel_event: threading.Event | None = None,
) -> tuple[Path, int]:
    """Convierte una secuencia de imágenes en un documento PDF multipágina."""
    if not image_paths:
        raise ValueError("Debes subir al menos una imagen para crear el PDF.")

    output_path.parent.mkdir(parents=True, exist_ok=True)
    doc = pymupdf.open()
    total = len(image_paths)

    try:
        for idx, img_path in enumerate(image_paths, start=1):
            if cancel_event is not None and cancel_event.is_set():
                raise RuntimeError("Operación cancelada por el usuario.")

            with Image.open(img_path) as raw_img:
                img = ImageOps.exif_transpose(raw_img)
                if img.mode in ("RGBA", "LA") or (img.mode == "P" and "transparency" in img.info):
                    bg = Image.new("RGB", img.size, (255, 255, 255))
                    rgba = img.convert("RGBA")
                    bg.paste(rgba, mask=rgba.split()[3])
                    rgb_img = bg
                elif img.mode != "RGB":
                    rgb_img = img.convert("RGB")
                else:
                    rgb_img = img

                buf = io.BytesIO()
                rgb_img.save(buf, format="JPEG", quality=92, optimize=True)
                img_bytes = buf.getvalue()
                w_px, h_px = rgb_img.size

            if page_size in PAGE_PRESETS_PT:
                pw, ph = PAGE_PRESETS_PT[page_size]
                margin = 24.0
                avail_w = pw - margin * 2
                avail_h = ph - margin * 2
                scale = min(avail_w / max(1, w_px), avail_h / max(1, h_px))
                draw_w = w_px * scale
                draw_h = h_px * scale
                x0 = (pw - draw_w) / 2
                y0 = (ph - draw_h) / 2
                page = doc.new_page(width=pw, height=ph)
                page.insert_image(pymupdf.Rect(x0, y0, x0 + draw_w, y0 + draw_h), stream=img_bytes)
            else:
                # Ajustar página al tamaño proporcional de la imagen (en puntos a 96 DPI -> 72 pt)
                pt_w = max(72.0, float(w_px) * 0.75)
                pt_h = max(72.0, float(h_px) * 0.75)
                page = doc.new_page(width=pt_w, height=pt_h)
                page.insert_image(pymupdf.Rect(0, 0, pt_w, pt_h), stream=img_bytes)

            if on_progress is not None:
                on_progress((idx / total) * 90.0, f"Añadida imagen {idx} de {total}...")

        doc.save(str(output_path), garbage=2, deflate=True)
        page_count = doc.page_count
    finally:
        doc.close()

    if on_progress is not None:
        on_progress(100.0, f"PDF creado con {page_count} página(s).")
    return output_path, page_count


def compress_pdf(
    pdf_path: Path,
    output_path: Path,
    *,
    level: PdfCompressionLevel = "balanced",
    on_progress: Callable[[float, str], None] | None = None,
) -> dict:
    """Optimiza y comprime un PDF limpiando objetos redundantes y recomprimiendo imágenes embebidas."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    orig_bytes = pdf_path.stat().st_size

    if on_progress is not None:
        on_progress(25.0, "Analizando estructura e imágenes del PDF...")

    with _open_pdf_checked(pdf_path) as doc:
        if level == "balanced":
            doc.rewrite_images(
                dpi_threshold=180,
                dpi_target=150,
                quality=75,
                lossy=True,
                lossless=True,
                bitonal=False,
            )
        elif level == "maximum":
            doc.rewrite_images(
                dpi_threshold=120,
                dpi_target=96,
                quality=55,
                lossy=True,
                lossless=True,
                bitonal=False,
            )

        if on_progress is not None:
            on_progress(75.0, "Empaquetando flujos comprimidos...")

        doc.save(str(output_path), garbage=4, deflate=True, clean=True)

    new_bytes = output_path.stat().st_size
    if new_bytes > orig_bytes:
        shutil.copy2(pdf_path, output_path)
        new_bytes = orig_bytes

    saved_pct = round(((orig_bytes - new_bytes) / orig_bytes) * 100.0, 1) if orig_bytes > 0 else 0.0
    if on_progress is not None:
        on_progress(100.0, f"Compresión completada (-{saved_pct}%).")

    return {
        "output_path": output_path,
        "original_bytes": orig_bytes,
        "output_bytes": new_bytes,
        "saved_percent": saved_pct,
    }
