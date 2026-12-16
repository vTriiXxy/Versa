"""
Validadores puros de dominio para URLs, modos, calidades, formatos y navegadores.
"""
from urllib.parse import parse_qs, urlparse

from downloader_app.core.models import (
    AUDIO_FORMATS,
    AUDIO_QUALITIES,
    SUPPORTED_BROWSERS,
    VALID_MODES,
    VIDEO_QUALITIES,
)


def validate_mode(mode: str) -> str:
    """Valida que el modo de descarga sea 'video' o 'audio'."""
    if mode not in VALID_MODES:
        raise ValueError(f"Modo inválido: {mode!r}. Debe ser 'video' o 'audio'.")
    return mode


def validate_video_quality(quality: str) -> str:
    """Valida la resolución máxima de video solicitada."""
    normalized = (quality or '').strip().lower()
    if normalized not in VIDEO_QUALITIES:
        allowed = ", ".join(VIDEO_QUALITIES)
        raise ValueError(f"Calidad de video inválida: {quality!r}. Opciones válidas: {allowed}.")
    return normalized


def validate_audio_quality(quality: str) -> str:
    """Valida el bitrate de audio en kbps."""
    normalized = str(quality or '').strip().lower().removesuffix('k').removesuffix('kbps').strip()
    if normalized not in AUDIO_QUALITIES:
        allowed = ", ".join(AUDIO_QUALITIES)
        raise ValueError(f"Calidad de audio inválida: {quality!r}. Opciones válidas (kbps): {allowed}.")
    return normalized


def validate_audio_format(audio_format: str) -> str:
    """Valida el formato de salida de audio."""
    normalized = (audio_format or '').strip().lower().lstrip('.')
    if normalized not in AUDIO_FORMATS:
        allowed = ", ".join(AUDIO_FORMATS)
        raise ValueError(f"Formato de audio inválido: {audio_format!r}. Opciones válidas: {allowed}.")
    return normalized


def validate_cookie_browser(browser: str) -> str:
    """Valida el modo o navegador configurado para lectura de cookies."""
    normalized = (browser or '').strip().lower()
    if normalized not in SUPPORTED_BROWSERS:
        allowed = ", ".join(SUPPORTED_BROWSERS)
        raise ValueError(f"Navegador de cookies inválido: {browser!r}. Opciones válidas: {allowed}.")
    return normalized


def is_pure_playlist_url(url: str) -> bool:
    """Detecta URLs de YouTube que apuntan directamente a una playlist sin video individual."""
    parsed = urlparse(url)
    host = parsed.netloc.lower()
    if not ('youtube.com' in host or 'youtu.be' in host):
        return False
    query = parse_qs(parsed.query)
    path = parsed.path.rstrip('/').lower()
    return path == '/playlist' and 'list' in query and 'v' not in query


def validate_url(url: str, allow_playlist: bool = False) -> tuple[bool, str]:
    """
    Valida que la URL sea un enlace HTTP/HTTPS válido y sin espacios.
    Retorna (es_valida, url_limpia_o_mensaje_error).
    """
    if not isinstance(url, str):
        return False, "Error: La URL debe ser una cadena de texto."

    clean_url = url.strip()
    if not clean_url:
        return False, "Error: No se introdujo ninguna URL."

    if any(char.isspace() for char in clean_url):
        return False, "Error: La URL no debe contener espacios ni saltos de línea."

    parsed = urlparse(clean_url)
    if parsed.scheme.lower() not in ('http', 'https') or not parsed.netloc:
        return False, "Error: La URL debe ser válida y comenzar con 'http://' o 'https://'."

    if not allow_playlist and is_pure_playlist_url(clean_url):
        return (
            False,
            "Error: Se detectó una URL de playlist completa. Activa 'Permitir playlist' o '--allow-playlist' si deseas descargar toda la lista.",
        )

    return True, clean_url
