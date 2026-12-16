"""
Detección de herramientas externas (FFmpeg, runtimes JavaScript), directorios reales
del sistema operativo y utilidades locales.
"""
import os
from pathlib import Path
import shutil
import subprocess
import sys

from downloader_app.core.models import JS_RUNTIME_BINARIES
from downloader_app.core.validators import validate_mode


def _find_windows_ffmpeg() -> str | None:
    """Busca ffmpeg.exe en rutas habituales de WinGet en Windows si no está en el PATH."""
    if os.name != 'nt':
        return None

    local_app_data = Path(os.environ.get('LOCALAPPDATA') or (Path.home() / "AppData" / "Local"))
    winget_root = local_app_data / "Microsoft" / "WinGet"

    link_candidate = winget_root / "Links" / "ffmpeg.exe"
    if link_candidate.is_file():
        return str(link_candidate)

    packages_dir = winget_root / "Packages"
    if packages_dir.is_dir():
        for match in sorted(packages_dir.glob("Gyan.FFmpeg*/**/bin/ffmpeg.exe")):
            if match.is_file():
                return str(match)

    return None


def find_ffmpeg() -> str | None:
    """Retorna la ruta del ejecutable ffmpeg si está en el PATH o en WinGet, o None."""
    path_in_env = shutil.which('ffmpeg')
    if path_in_env:
        return path_in_env
    return _find_windows_ffmpeg()


def detect_js_runtimes() -> dict[str, dict[str, str]]:
    """Detecta runtimes JavaScript instalados en el PATH compatibles con yt-dlp."""
    runtimes = {}
    for runtime_name, binaries in JS_RUNTIME_BINARIES:
        for binary in binaries:
            exe_path = shutil.which(binary)
            if exe_path:
                runtimes[runtime_name] = {'path': exe_path}
                break
    return runtimes


def _get_windows_downloads_dir() -> Path | None:
    """Obtiene la carpeta real de Descargas configurada en Windows (User Shell Folders)."""
    if os.name != 'nt':
        return None
    try:
        import winreg
        subkey = r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders"
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, subkey) as key:
            for value_name in ("{374DE290-123F-4565-9164-39C4925E467B}", "Downloads"):
                try:
                    raw_path, _ = winreg.QueryValueEx(key, value_name)
                    if raw_path and isinstance(raw_path, str):
                        expanded = os.path.expandvars(raw_path).strip()
                        if expanded:
                            return Path(expanded).expanduser()
                except FileNotFoundError:
                    continue
    except OSError:
        pass
    return None


def _get_xdg_downloads_dir() -> Path | None:
    """Obtiene XDG_DOWNLOAD_DIR en sistemas Linux/freedesktop si está configurado."""
    if os.name == 'nt':
        return None
    config_home = Path(os.environ.get("XDG_CONFIG_HOME") or (Path.home() / ".config"))
    user_dirs = config_home / "user-dirs.dirs"
    if not user_dirs.is_file():
        return None
    try:
        for line in user_dirs.read_text(encoding="utf-8", errors="ignore").splitlines():
            line = line.strip()
            if line.startswith("XDG_DOWNLOAD_DIR="):
                raw_val = line.split("=", 1)[1].strip().strip('"')
                raw_val = raw_val.replace("$HOME", str(Path.home()))
                if raw_val:
                    return Path(os.path.expandvars(raw_val)).expanduser()
    except OSError:
        pass
    return None


def get_system_downloads_dir() -> Path:
    """Retorna el directorio real de Descargas del usuario en Windows, Linux o macOS."""
    win_dir = _get_windows_downloads_dir()
    if win_dir is not None:
        return win_dir
    xdg_dir = _get_xdg_downloads_dir()
    if xdg_dir is not None:
        return xdg_dir
    return Path.home() / "Downloads"


def get_download_path(mode: str, base_dir: Path | str | None = None) -> Path:
    """
    Determina y devuelve la ruta de descarga según el modo ('audio' o 'video').
    Usa la carpeta real de Descargas del sistema salvo que se indique base_dir.
    """
    validate_mode(mode)
    if base_dir is not None:
        return Path(base_dir).expanduser()

    folder_name = "Downloads MP3" if mode == 'audio' else "Downloads MP4"
    return get_system_downloads_dir() / folder_name


def open_directory_in_os(target_dir: Path) -> None:
    """Abre una carpeta local en el explorador de archivos del sistema operativo."""
    os.makedirs(target_dir, exist_ok=True)
    resolved = str(target_dir.resolve())
    if os.name == 'nt':
        os.startfile(resolved)  # type: ignore[attr-defined]
    elif sys.platform == 'darwin':
        subprocess.Popen(['open', resolved])
    else:
        subprocess.Popen(['xdg-open', resolved])
