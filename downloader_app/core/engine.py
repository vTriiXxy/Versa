"""
Motor principal de extracción y descarga sobre yt-dlp, con reintentos en cascada,
eventos estructurados y cancelación segura por hilos.
"""
import os
from pathlib import Path
import shutil
import threading
import time
from typing import Callable

import yt_dlp
from yt_dlp import dependencies as ytdlp_deps

from downloader_app.core.models import (
    DEFAULT_AUDIO_FORMAT,
    DEFAULT_AUDIO_QUALITY,
    DEFAULT_CONCURRENT_FRAGMENTS,
    DEFAULT_COOKIE_BROWSER,
    DEFAULT_HTTP_CHUNK_SIZE,
    DEFAULT_INFO_CACHE_TTL_SECONDS,
    DEFAULT_PROGRESS_THROTTLE_SECONDS,
    DEFAULT_VIDEO_QUALITY,
    VIDEO_QUALITY_HEIGHTS,
    DownloadCancelledError,
    DownloadOptions,
    DownloadResult,
    ProgressEvent,
    VideoInfo,
)
from downloader_app.core.system import detect_js_runtimes, find_ffmpeg, get_download_path
from downloader_app.core.validators import (
    validate_audio_format,
    validate_audio_quality,
    validate_cookie_browser,
    validate_mode,
    validate_url,
    validate_video_quality,
)


class _YtdlpLogger:
    """Logger silencioso para yt-dlp que evita escribir directamente en stdout/stderr."""

    def debug(self, msg):
        pass

    def warning(self, msg):
        pass

    def error(self, msg):
        pass


def can_embed_thumbnail(audio_format: str) -> bool:
    """
    Indica si yt-dlp puede incrustar miniatura en el formato de audio dado
    con las dependencias actualmente disponibles (FFmpeg o mutagen).
    """
    fmt = validate_audio_format(audio_format)
    if fmt in ('mp3', 'm4a'):
        return True
    if fmt == 'opus':
        return bool(getattr(ytdlp_deps, 'mutagen', None))
    return False


_MAX_INFO_CACHE_ENTRIES = 128
_INFO_CACHE_LOCK = threading.Lock()
_INFO_CACHE: dict[tuple[str, str], tuple[float, VideoInfo]] = {}


def clear_info_cache() -> None:
    """Limpia la caché temporal en memoria de metadatos de enlaces."""
    with _INFO_CACHE_LOCK:
        _INFO_CACHE.clear()


def build_audio_format_selector(audio_format: str = DEFAULT_AUDIO_FORMAT) -> str:
    """
    Prioriza streams nativos compatibles (M4A/Opus) para permitir empaquetado sin recodificar
    cuando el formato coincide, reduciendo tiempo de CPU y evitando pérdida generacional.
    """
    fmt = validate_audio_format(audio_format)
    if fmt == 'm4a':
        return 'bestaudio[ext=m4a]/bestaudio[acodec^=mp4a]/bestaudio/best'
    if fmt == 'opus':
        return 'bestaudio[acodec=opus]/bestaudio/best'
    return 'bestaudio/best'


def build_video_format_selector(video_quality: str = DEFAULT_VIDEO_QUALITY, stage: int = 0) -> str:
    """Construye el selector de formato de video para yt-dlp respetando la altura máxima elegida."""
    quality = validate_video_quality(video_quality)
    max_height = VIDEO_QUALITY_HEIGHTS[quality]

    if stage == 0:
        if max_height is None:
            return "bestvideo[ext=mp4]+bestaudio[ext=m4a]/bestvideo+bestaudio/best[ext=mp4]/best"
        return (
            f"bestvideo[height<={max_height}][ext=mp4]+bestaudio[ext=m4a]/"
            f"bestvideo[height<={max_height}]+bestaudio/"
            f"best[height<={max_height}][ext=mp4]/best[height<={max_height}]/best"
        )

    if stage == 1:
        if max_height is None:
            return "bestvideo+bestaudio/best"
        return f"bestvideo[height<={max_height}]+bestaudio/best[height<={max_height}]/best"

    if max_height is None:
        return "best/18"
    return f"best[height<={max_height}]/18/best"


def build_ydl_opts(
    mode: str,
    download_path: Path | str,
    cookie_browser: str = DEFAULT_COOKIE_BROWSER,
    allow_playlist: bool = False,
    video_quality: str = DEFAULT_VIDEO_QUALITY,
    audio_quality: str = DEFAULT_AUDIO_QUALITY,
    audio_format: str = DEFAULT_AUDIO_FORMAT,
    embed_metadata: bool = True,
    embed_thumbnail: bool = True,
    progress_hooks: list[Callable] | None = None,
    concurrent_fragments: int = DEFAULT_CONCURRENT_FRAGMENTS,
    http_chunk_size: int = DEFAULT_HTTP_CHUNK_SIZE,
    force_ipv4: bool = False,
) -> dict:
    """Construye el diccionario completo de opciones para yt-dlp optimizado en rendimiento."""
    validate_mode(mode)
    v_quality = validate_video_quality(video_quality)
    a_quality = validate_audio_quality(audio_quality)
    a_format = validate_audio_format(audio_format)
    c_browser = validate_cookie_browser(cookie_browser)

    opts = {
        'outtmpl': str(Path(download_path) / '%(title)s.%(ext)s'),
        'progress_hooks': list(progress_hooks) if progress_hooks is not None else [],
        'noplaylist': not allow_playlist,
        'noprogress': True,
        'quiet': True,
        'logger': _YtdlpLogger(),
        'concurrent_fragment_downloads': max(1, min(16, int(concurrent_fragments))),
        'http_chunk_size': max(1048576, int(http_chunk_size)),
        'retries': 5,
        'fragment_retries': 5,
        'socket_timeout': 20,
    }
    if force_ipv4:
        opts['source_address'] = '0.0.0.0'

    js_runtimes = detect_js_runtimes()
    if js_runtimes:
        opts['js_runtimes'] = js_runtimes
        opts['remote_components'] = ['ejs:github']

    ffmpeg_path = find_ffmpeg()
    if ffmpeg_path:
        if not shutil.which('ffmpeg'):
            opts['ffmpeg_location'] = str(Path(ffmpeg_path).parent)
        opts['postprocessor_args'] = {'ffmpeg': ['-threads', '0']}

    if c_browser not in ('none', 'auto'):
        opts['cookiesfrombrowser'] = (c_browser,)

    postprocessors = []

    if mode == 'audio':
        opts['format'] = build_audio_format_selector(a_format)
        extract_pp = {
            'key': 'FFmpegExtractAudio',
            'preferredcodec': a_format,
        }
        if a_format != 'wav':
            extract_pp['preferredquality'] = a_quality
        postprocessors.append(extract_pp)

        if embed_metadata:
            postprocessors.append({
                'key': 'FFmpegMetadata',
                'add_metadata': True,
                'add_chapters': True,
            })

        if embed_thumbnail and can_embed_thumbnail(a_format):
            opts['writethumbnail'] = True
            postprocessors.append({
                'key': 'EmbedThumbnail',
                'already_have_thumbnail': False,
            })
    else:
        opts['format'] = build_video_format_selector(v_quality, stage=0)
        opts['merge_output_format'] = 'mp4'
        if embed_metadata and ffmpeg_path:
            postprocessors.append({
                'key': 'FFmpegMetadata',
                'add_metadata': True,
                'add_chapters': True,
            })

    if postprocessors:
        opts['postprocessors'] = postprocessors

    return opts


def _is_cookie_error(error_msg: str) -> bool:
    cookie_markers = ('cookie', 'dpapi', 'keyring', 'sqlite')
    return any(marker in error_msg for marker in cookie_markers)


def _is_auth_required_error(error_msg: str) -> bool:
    auth_markers = (
        'sign in to confirm',
        'not a bot',
        'confirm your age',
        'members-only',
        'use --cookies',
    )
    return any(marker in error_msg for marker in auth_markers)


def _is_forbidden_or_format_error(error_msg: str) -> bool:
    markers = (
        '403',
        'forbidden',
        'requested format is not available',
        'format is not available',
    )
    return any(marker in error_msg for marker in markers)


def fetch_video_info(
    url: str,
    cookie_browser: str = DEFAULT_COOKIE_BROWSER,
    *,
    use_cache: bool = True,
    force_ipv4: bool = False,
) -> VideoInfo:
    """
    Obtiene título, autor, duración, miniatura y resoluciones disponibles sin descargar.
    Incluye caché temporal TTL en memoria para acelerar consultas repetidas.
    Lanza ValueError si la URL/configuración es inválida o RuntimeError si falla la extracción.
    """
    c_browser = validate_cookie_browser(cookie_browser)
    is_valid, validated_or_error = validate_url(url, allow_playlist=True)
    if not is_valid:
        raise ValueError(validated_or_error)

    clean_url = validated_or_error
    cache_key = (clean_url, c_browser)
    now = time.monotonic()

    if use_cache:
        with _INFO_CACHE_LOCK:
            cached = _INFO_CACHE.get(cache_key)
            if cached is not None:
                cached_ts, cached_info = cached
                if (now - cached_ts) < DEFAULT_INFO_CACHE_TTL_SECONDS:
                    return cached_info
                _INFO_CACHE.pop(cache_key, None)

    opts = {
        'quiet': True,
        'no_warnings': True,
        'skip_download': True,
        'extract_flat': 'in_playlist',
        'socket_timeout': 15,
        'logger': _YtdlpLogger(),
    }
    if force_ipv4:
        opts['source_address'] = '0.0.0.0'

    js_runtimes = detect_js_runtimes()
    if js_runtimes:
        opts['js_runtimes'] = js_runtimes
        opts['remote_components'] = ['ejs:github']

    if c_browser not in ('none', 'auto'):
        opts['cookiesfrombrowser'] = (c_browser,)

    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(clean_url, download=False)
    except Exception as e:
        raise RuntimeError(f"No se pudo obtener la información del enlace: {e}") from e

    if not info:
        raise RuntimeError("No se recibieron metadatos del enlace proporcionado.")

    is_playlist = info.get('_type') == 'playlist'
    entries = info.get('entries')
    playlist_count = None
    if is_playlist:
        if info.get('playlist_count') is not None:
            playlist_count = int(info['playlist_count'])
        elif isinstance(entries, list):
            playlist_count = len(entries)

    formats = info.get('formats') or []
    heights = tuple(sorted(
        {
            int(f['height'])
            for f in formats
            if f.get('height') and f.get('vcodec') not in (None, 'none')
        },
        reverse=True,
    ))

    result = VideoInfo(
        title=info.get('title') or 'Sin título',
        uploader=info.get('uploader') or info.get('channel') or 'Desconocido',
        duration=info.get('duration'),
        webpage_url=info.get('webpage_url') or clean_url,
        thumbnail=info.get('thumbnail'),
        is_playlist=is_playlist,
        playlist_count=playlist_count,
        available_heights=heights,
    )

    if use_cache:
        with _INFO_CACHE_LOCK:
            if len(_INFO_CACHE) >= _MAX_INFO_CACHE_ENTRIES:
                expired = [
                    k for k, (ts, _) in _INFO_CACHE.items()
                    if (now - ts) >= DEFAULT_INFO_CACHE_TTL_SECONDS
                ]
                for k in expired:
                    _INFO_CACHE.pop(k, None)
                if len(_INFO_CACHE) >= _MAX_INFO_CACHE_ENTRIES:
                    oldest_key = next(iter(_INFO_CACHE))
                    _INFO_CACHE.pop(oldest_key, None)
            _INFO_CACHE[cache_key] = (now, result)

    return result


def _make_engine_progress_hook(
    on_progress: Callable[[ProgressEvent], None] | None,
    raw_hook: Callable[[dict], None] | None,
    cancel_event: threading.Event | None,
    meta_tracker: dict,
    throttle_seconds: float = DEFAULT_PROGRESS_THROTTLE_SECONDS,
) -> Callable[[dict], None]:
    """Crea un hook de yt-dlp que verifica cancelación, captura título/archivo y emite ProgressEvent con throttling."""
    last_emit_ts = 0.0
    last_status: str | None = None

    def _hook(d: dict):
        nonlocal last_emit_ts, last_status

        if cancel_event is not None and cancel_event.is_set():
            raise DownloadCancelledError("Descarga cancelada.")

        if raw_hook is not None:
            raw_hook(d)

        status = d.get('status') or 'unknown'
        filename = os.path.basename(d.get('filename') or 'unknown_file')
        info_dict = d.get('info_dict') if isinstance(d.get('info_dict'), dict) else {}
        title = info_dict.get('title') or meta_tracker.get('title')
        thumbnail = info_dict.get('thumbnail') or meta_tracker.get('thumbnail')

        if title:
            meta_tracker['title'] = title
        if thumbnail:
            meta_tracker['thumbnail'] = thumbnail
        if filename != 'unknown_file':
            meta_tracker['filename'] = filename

        if on_progress is not None:
            downloaded = d.get('downloaded_bytes')
            total = d.get('total_bytes') or d.get('total_bytes_estimate')
            percent = None
            if isinstance(downloaded, (int, float)) and isinstance(total, (int, float)) and total > 0:
                percent = min(100.0, max(0.0, (downloaded / total) * 100.0))
            elif status == 'finished':
                percent = 100.0

            now = time.monotonic()
            should_emit = (
                status != 'downloading'
                or status != last_status
                or (percent is not None and percent >= 100.0)
                or (now - last_emit_ts) >= throttle_seconds
            )
            if not should_emit:
                return

            last_emit_ts = now
            last_status = status

            on_progress(ProgressEvent(
                status=status,
                filename=filename,
                downloaded_bytes=int(downloaded) if isinstance(downloaded, (int, float)) else None,
                total_bytes=int(total) if isinstance(total, (int, float)) else None,
                speed=d.get('speed'),
                eta=d.get('eta'),
                percent=percent,
                title=title,
                thumbnail=thumbnail,
            ))

    return _hook


def download_media(
    url: str,
    options: DownloadOptions | None = None,
    on_progress: Callable[[ProgressEvent], None] | None = None,
    on_status: Callable[[str], None] | None = None,
    cancel_event: threading.Event | None = None,
    raw_progress_hook: Callable[[dict], None] | None = None,
) -> DownloadResult:
    """Ejecuta una descarga multimedia con reintentos en cascada, independiente de la UI."""
    opts = options or DownloadOptions()
    validate_mode(opts.mode)
    v_quality = validate_video_quality(opts.video_quality)
    a_quality = validate_audio_quality(opts.audio_quality)
    a_format = validate_audio_format(opts.audio_format)
    c_browser = validate_cookie_browser(opts.cookie_browser)

    def emit(message: str):
        if on_status is not None:
            on_status(message)

    is_valid, validated_or_error = validate_url(url, allow_playlist=opts.allow_playlist)
    if not is_valid:
        emit(validated_or_error)
        return DownloadResult(success=False, url=str(url), error_message=validated_or_error)

    clean_url = validated_or_error
    download_path = get_download_path(opts.mode, base_dir=opts.output_dir)

    try:
        os.makedirs(download_path, exist_ok=True)
    except OSError as e:
        msg = f"Error al preparar la carpeta de descarga ({download_path}): {e}"
        emit(msg)
        return DownloadResult(success=False, url=clean_url, output_dir=download_path, error_message=msg)

    if opts.mode == 'audio':
        detail = f"{a_format.upper()} • {a_quality} kbps" if a_format != 'wav' else "WAV"
    else:
        detail = f"MP4 • {'Máxima calidad' if v_quality == 'best' else v_quality}"

    emit(f"Preparando descarga en modo '{opts.mode.upper()}' ({detail}) a: {download_path}")

    if opts.mode == 'audio' and opts.embed_thumbnail and not can_embed_thumbnail(a_format):
        emit(f"Aviso: El formato '{a_format.upper()}' no soporta incrustar carátula con las dependencias actuales; se continuará sin carátula.")

    meta_tracker: dict[str, str | None] = {'title': None, 'thumbnail': None, 'filename': None}
    hook = _make_engine_progress_hook(on_progress, raw_progress_hook, cancel_event, meta_tracker)

    current_opts = build_ydl_opts(
        opts.mode,
        download_path,
        cookie_browser=c_browser,
        allow_playlist=opts.allow_playlist,
        video_quality=v_quality,
        audio_quality=a_quality,
        audio_format=a_format,
        embed_metadata=opts.embed_metadata,
        embed_thumbnail=opts.embed_thumbnail,
        progress_hooks=[hook],
        concurrent_fragments=opts.concurrent_fragments,
        http_chunk_size=opts.http_chunk_size,
        force_ipv4=opts.force_ipv4,
    )

    retried_without_cookies = False
    retried_with_cookies = False
    fallback_stage = 0

    while True:
        if cancel_event is not None and cancel_event.is_set():
            msg = "Descarga cancelada por el usuario."
            emit(f"[!] {msg}")
            return DownloadResult(
                success=False,
                url=clean_url,
                output_dir=download_path,
                title=meta_tracker['title'],
                filename=meta_tracker['filename'],
                error_message=msg,
                cancelled=True,
            )

        try:
            with yt_dlp.YoutubeDL(current_opts) as ydl:
                ydl.download([clean_url])
            emit(f"¡Proceso finalizado para {clean_url}!")
            return DownloadResult(
                success=True,
                url=clean_url,
                output_dir=download_path,
                title=meta_tracker['title'],
                filename=meta_tracker['filename'],
            )

        except (KeyboardInterrupt, DownloadCancelledError):
            msg = "Descarga cancelada por el usuario."
            emit(f"[!] {msg}")
            return DownloadResult(
                success=False,
                url=clean_url,
                output_dir=download_path,
                title=meta_tracker['title'],
                filename=meta_tracker['filename'],
                error_message=msg,
                cancelled=True,
            )

        except yt_dlp.utils.PostProcessingError as e:
            msg = f"No se pudo procesar el archivo descargado. (Detalles: {e})"
            emit("--- ERROR DE POSTPROCESAMIENTO ---")
            emit(msg)
            if 'ffmpeg' in str(e).lower() or find_ffmpeg() is None:
                emit("Sugerencia: Asegúrate de tener FFmpeg instalado y disponible en el sistema.")
            return DownloadResult(
                success=False,
                url=clean_url,
                output_dir=download_path,
                title=meta_tracker['title'],
                filename=meta_tracker['filename'],
                error_message=msg,
            )

        except (yt_dlp.utils.YoutubeDLError, Exception) as e:
            error_msg = str(e).lower()

            if _is_cookie_error(error_msg) and 'cookiesfrombrowser' in current_opts and not retried_without_cookies:
                if retried_with_cookies:
                    msg = "La plataforma requiere autenticación, pero no se pudieron leer las cookies de Chrome."
                    emit(f"Aviso: {msg}")
                    emit("Sugerencia: Cierra Chrome o selecciona otro navegador de cookies (Edge / Firefox).")
                    return DownloadResult(
                        success=False,
                        url=clean_url,
                        output_dir=download_path,
                        title=meta_tracker['title'],
                        filename=meta_tracker['filename'],
                        error_message=msg,
                    )

                emit("Aviso: Problema al acceder a cookies del navegador (no disponible o bloqueado).")
                emit("Reintentando descarga sin cookies de navegador...")
                current_opts = dict(current_opts)
                current_opts.pop('cookiesfrombrowser', None)
                retried_without_cookies = True
                continue

            if (
                c_browser == 'auto'
                and _is_auth_required_error(error_msg)
                and 'cookiesfrombrowser' not in current_opts
                and not retried_with_cookies
            ):
                emit("Aviso: La plataforma solicitó autenticación. Reintentando con cookies de Chrome...")
                current_opts = dict(current_opts)
                current_opts['cookiesfrombrowser'] = ('chrome',)
                retried_with_cookies = True
                continue

            if _is_forbidden_or_format_error(error_msg) and fallback_stage < 2:
                current_opts = dict(current_opts)
                current_opts.pop('cookiesfrombrowser', None)
                if fallback_stage == 0:
                    emit("Aviso: Restricción o formato no disponible. Reintentando con clientes alternativos...")
                    current_opts['extractor_args'] = {
                        'youtube': {'player_client': ['default', 'web_safari', 'android']}
                    }
                    if opts.mode == 'video':
                        current_opts['format'] = build_video_format_selector(v_quality, stage=1)
                else:
                    emit("Aviso: Reintentando en modo de máxima compatibilidad...")
                    current_opts['extractor_args'] = {
                        'youtube': {'player_client': ['android', 'ios', 'web']}
                    }
                    if opts.mode == 'video':
                        current_opts['format'] = build_video_format_selector(v_quality, stage=2)
                fallback_stage += 1
                continue

            if isinstance(e, yt_dlp.utils.YoutubeDLError):
                msg = f"No se pudo procesar la URL. Revisa que sea correcta. (Detalles: {e})"
                emit("--- ERROR DE DESCARGA ---")
                emit(msg)
                if 'ffmpeg' in error_msg:
                    emit("Sugerencia: Verifica la instalación de FFmpeg en tu sistema.")
            else:
                msg = f"Ocurrió un error inesperado: {e}"
                emit(msg)
            return DownloadResult(
                success=False,
                url=clean_url,
                output_dir=download_path,
                title=meta_tracker['title'],
                filename=meta_tracker['filename'],
                error_message=msg,
            )
