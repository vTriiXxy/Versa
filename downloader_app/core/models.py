"""
Modelos de dominio, constantes y DTOs serializables del núcleo de descarga.
"""
from dataclasses import dataclass
from pathlib import Path

VALID_MODES = ('video', 'audio')

VIDEO_QUALITIES = ('best', '2160p', '1440p', '1080p', '720p', '480p', '360p')
DEFAULT_VIDEO_QUALITY = 'best'
VIDEO_QUALITY_HEIGHTS = {
    'best': None,
    '2160p': 2160,
    '1440p': 1440,
    '1080p': 1080,
    '720p': 720,
    '480p': 480,
    '360p': 360,
}

AUDIO_QUALITIES = ('320', '256', '192', '128')
DEFAULT_AUDIO_QUALITY = '192'

AUDIO_FORMATS = ('mp3', 'm4a', 'opus', 'wav')
DEFAULT_AUDIO_FORMAT = 'mp3'

DEFAULT_COOKIE_BROWSER = 'auto'
SUPPORTED_BROWSERS = ('auto', 'chrome', 'edge', 'firefox', 'brave', 'opera', 'vivaldi', 'none')

DEFAULT_CONCURRENT_FRAGMENTS = 6
DEFAULT_HTTP_CHUNK_SIZE = 10 * 1024 * 1024  # 10 MB por chunk para evitar estrangulamiento
DEFAULT_INFO_CACHE_TTL_SECONDS = 300
DEFAULT_PROGRESS_THROTTLE_SECONDS = 0.12

JS_RUNTIME_BINARIES = (
    ('deno', ('deno',)),
    ('node', ('node',)),
    ('bun', ('bun',)),
    ('quickjs', ('qjs', 'quickjs')),
)


class JobStatus:
    """Estados posibles de una tarea de descarga."""
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"

    TERMINAL = frozenset({COMPLETED, FAILED, CANCELLED})


class DownloadCancelledError(Exception):
    """Excepción interna lanzada cuando la descarga se cancela mediante un threading.Event."""


@dataclass
class ProgressEvent:
    """Evento estructurado de progreso emitido durante la descarga."""
    status: str
    filename: str
    downloaded_bytes: int | None = None
    total_bytes: int | None = None
    speed: float | None = None
    eta: int | None = None
    percent: float | None = None
    title: str | None = None
    thumbnail: str | None = None

    def to_dict(self) -> dict:
        return {
            "status": self.status,
            "filename": self.filename,
            "downloaded_bytes": self.downloaded_bytes,
            "total_bytes": self.total_bytes,
            "speed": self.speed,
            "eta": self.eta,
            "percent": self.percent,
            "title": self.title,
            "thumbnail": self.thumbnail,
        }


@dataclass
class DownloadOptions:
    """Opciones completas de descarga independientes de la interfaz de usuario."""
    mode: str = 'video'
    output_dir: Path | str | None = None
    video_quality: str = DEFAULT_VIDEO_QUALITY
    audio_quality: str = DEFAULT_AUDIO_QUALITY
    audio_format: str = DEFAULT_AUDIO_FORMAT
    embed_metadata: bool = True
    embed_thumbnail: bool = True
    cookie_browser: str = DEFAULT_COOKIE_BROWSER
    allow_playlist: bool = False
    concurrent_fragments: int = DEFAULT_CONCURRENT_FRAGMENTS
    http_chunk_size: int = DEFAULT_HTTP_CHUNK_SIZE
    force_ipv4: bool = False

    def to_dict(self) -> dict:
        return {
            "mode": self.mode,
            "output_dir": str(self.output_dir) if self.output_dir is not None else None,
            "video_quality": self.video_quality,
            "audio_quality": self.audio_quality,
            "audio_format": self.audio_format,
            "embed_metadata": self.embed_metadata,
            "embed_thumbnail": self.embed_thumbnail,
            "cookie_browser": self.cookie_browser,
            "allow_playlist": self.allow_playlist,
            "concurrent_fragments": self.concurrent_fragments,
            "http_chunk_size": self.http_chunk_size,
            "force_ipv4": self.force_ipv4,
        }


@dataclass
class DownloadResult:
    """Resultado estructurado de una operación de descarga."""
    success: bool
    url: str
    output_dir: Path | None = None
    title: str | None = None
    filename: str | None = None
    error_message: str | None = None
    cancelled: bool = False

    def to_dict(self) -> dict:
        return {
            "success": self.success,
            "url": self.url,
            "output_dir": str(self.output_dir) if self.output_dir is not None else None,
            "title": self.title,
            "filename": self.filename,
            "error_message": self.error_message,
            "cancelled": self.cancelled,
        }


@dataclass
class VideoInfo:
    """Metadatos resumidos de un video o playlist obtenidos sin descargar."""
    title: str
    uploader: str
    duration: int | None
    webpage_url: str
    thumbnail: str | None = None
    is_playlist: bool = False
    playlist_count: int | None = None
    available_heights: tuple[int, ...] = ()

    @property
    def duration_formatted(self) -> str:
        if self.duration is None or self.duration < 0:
            return "Desconocida"
        hours, rem = divmod(int(self.duration), 3600)
        minutes, seconds = divmod(rem, 60)
        if hours > 0:
            return f"{hours:d}:{minutes:02d}:{seconds:02d}"
        return f"{minutes:02d}:{seconds:02d}"

    def to_dict(self) -> dict:
        return {
            "title": self.title,
            "uploader": self.uploader,
            "duration": self.duration,
            "duration_formatted": self.duration_formatted,
            "webpage_url": self.webpage_url,
            "thumbnail": self.thumbnail,
            "is_playlist": self.is_playlist,
            "playlist_count": self.playlist_count,
            "available_heights": list(self.available_heights),
        }
