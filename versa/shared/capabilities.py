"""
Detección multiplataforma de capacidades del sistema anfitrión (binarios nativos y motores Python).
Permite que el frontend adapte su interfaz automáticamente en PC local, otra PC tras `git clone` o un VPS.
"""
import importlib.util
import os
from pathlib import Path
import shutil
import sys

from downloader_app.core.system import (
    detect_js_runtimes,
    find_ffmpeg,
    get_download_path,
    get_system_downloads_dir,
)
from versa import APP_NAME, __version__
from versa.config import VersaConfig


def find_libreoffice() -> str | None:
    """Detecta LibreOffice (`soffice`) en PATH o rutas estándar de Windows/Linux/macOS."""
    for binary in ("soffice", "libreoffice"):
        found = shutil.which(binary)
        if found:
            return found

    if os.name == "nt":
        program_files = [
            os.environ.get("ProgramFiles", r"C:\Program Files"),
            os.environ.get("ProgramFiles(x86)", r"C:\Program Files (x86)"),
        ]
        for root in program_files:
            candidate = Path(root) / "LibreOffice" / "program" / "soffice.exe"
            if candidate.is_file():
                return str(candidate)
    return None


def _has_windows_com_app(prog_id: str) -> bool:
    if os.name != "nt":
        return False
    try:
        import winreg
        with winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, prog_id):
            return True
    except OSError:
        return False


def detect_ms_word_windows() -> bool:
    """Comprueba de forma rápida y sin abrir procesos si Microsoft Word está registrado en Windows."""
    return _has_windows_com_app("Word.Application")


def detect_ms_office_apps() -> dict[str, bool]:
    """Detecta disponibilidad de aplicaciones Microsoft Office registradas en Windows."""
    return {
        "word": _has_windows_com_app("Word.Application"),
        "excel": _has_windows_com_app("Excel.Application"),
        "powerpoint": _has_windows_com_app("PowerPoint.Application"),
    }


def _has_python_module(module_name: str) -> bool:
    return importlib.util.find_spec(module_name) is not None


def collect_system_capabilities(config: VersaConfig) -> dict:
    """Construye el reporte completo de capacidades y configuración pública para el cliente React."""
    ffmpeg_path = find_ffmpeg()
    js_runtimes = list(detect_js_runtimes().keys())
    libreoffice_path = find_libreoffice()
    ms_office = detect_ms_office_apps()
    has_ms_office = any(ms_office.values())

    if has_ms_office:
        office_engine = "ms_office"
    elif libreoffice_path is not None:
        office_engine = "libreoffice"
    else:
        office_engine = None

    local_dirs: dict[str, str | None] = {
        "downloads_dir": None,
        "video_dir": None,
        "audio_dir": None,
    }
    if config.mode == "local":
        base_downloads = config.output_dir if config.output_dir is not None else get_system_downloads_dir()
        local_dirs = {
            "downloads_dir": str(base_downloads),
            "video_dir": str(get_download_path("video", base_dir=config.output_dir)),
            "audio_dir": str(get_download_path("audio", base_dir=config.output_dir)),
        }

    return {
        "app": APP_NAME,
        "version": __version__,
        "mode": config.mode,
        "auth_required": config.auth_enabled,
        "allow_open_folder": config.mode == "local",
        "temp_ttl_minutes": config.temp_ttl_minutes,
        "platform": sys.platform,
        "engines": {
            "ffmpeg": {
                "available": ffmpeg_path is not None,
                "path": ffmpeg_path if config.mode == "local" else None,
            },
            "js_runtimes": js_runtimes,
            "office_to_pdf": {
                "available": office_engine is not None,
                "provider": office_engine,
                "libreoffice": libreoffice_path is not None,
                "ms_office": ms_office,
            },
            "pymupdf": _has_python_module("pymupdf") or _has_python_module("fitz"),
            "pillow": _has_python_module("PIL"),
            "yt_dlp": _has_python_module("yt_dlp"),
        },
        "directories": local_dirs,
    }
