"""
Esquemas Pydantic para validación y documentación OpenAPI (/docs) de la API REST v1.
"""
from typing import Literal
from pydantic import BaseModel, Field

from downloader_app.core.models import (
    DEFAULT_AUDIO_FORMAT,
    DEFAULT_AUDIO_QUALITY,
    DEFAULT_COOKIE_BROWSER,
    DEFAULT_VIDEO_QUALITY,
)


class HealthResponse(BaseModel):
    status: str = "ok"
    service: str = "youtube-downloader"
    version: str
    ffmpeg_available: bool
    ffmpeg_path: str | None
    js_runtimes: list[str]
    downloads_dir: str
    video_dir: str
    audio_dir: str


class CatalogResponse(BaseModel):
    modes: list[str]
    video_qualities: list[str]
    audio_qualities: list[str]
    audio_formats: list[str]
    cookie_browsers: list[str]
    defaults: dict


class VideoInfoResponse(BaseModel):
    title: str
    uploader: str
    duration: int | None
    duration_formatted: str
    webpage_url: str
    thumbnail: str | None
    is_playlist: bool
    playlist_count: int | None
    available_heights: list[int]


class CreateJobRequest(BaseModel):
    url: str = Field(..., min_length=1, description="URL HTTP/HTTPS del video o playlist.")
    mode: Literal["video", "audio"] = Field(default="video", description="Modo de descarga: video (MP4) o audio.")
    video_quality: str = Field(default=DEFAULT_VIDEO_QUALITY, description="Calidad máxima de video (ej. best, 1080p, 720p).")
    audio_quality: str = Field(default=DEFAULT_AUDIO_QUALITY, description="Bitrate de audio en kbps (320, 256, 192, 128).")
    audio_format: str = Field(default=DEFAULT_AUDIO_FORMAT, description="Formato de audio (mp3, m4a, opus, wav).")
    embed_metadata: bool = Field(default=True, description="Incrustar metadatos y capítulos mediante FFmpeg.")
    embed_thumbnail: bool = Field(default=True, description="Incrustar carátula en formatos de audio compatibles.")
    cookie_browser: str = Field(default=DEFAULT_COOKIE_BROWSER, description="Modo de cookies (auto, chrome, firefox, edge, none).")
    allow_playlist: bool = Field(default=False, description="Permitir descargar playlists completas.")
    output_dir: str | None = Field(default=None, description="Carpeta destino personalizada opcional.")
    title: str | None = Field(default=None, description="Título conocido opcional (desde vista previa).")
    thumbnail: str | None = Field(default=None, description="Miniatura conocida opcional (desde vista previa).")


class OpenFolderRequest(BaseModel):
    mode: Literal["video", "audio"] = "video"
