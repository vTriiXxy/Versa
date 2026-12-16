"""
Esquemas Pydantic del módulo Media Downloader en Versa.
"""
from typing import Literal
from pydantic import BaseModel, Field

from downloader_app.core.models import (
    DEFAULT_AUDIO_FORMAT,
    DEFAULT_AUDIO_QUALITY,
    DEFAULT_COOKIE_BROWSER,
    DEFAULT_VIDEO_QUALITY,
)


class DownloaderCatalogResponse(BaseModel):
    modes: list[str]
    video_qualities: list[str]
    audio_qualities: list[str]
    audio_formats: list[str]
    cookie_browsers: list[str]
    defaults: dict


class MediaInfoResponse(BaseModel):
    title: str
    uploader: str
    duration: int | None
    duration_formatted: str
    webpage_url: str
    thumbnail: str | None
    is_playlist: bool
    playlist_count: int | None
    available_heights: list[int]


class CreateDownloadJobRequest(BaseModel):
    url: str = Field(..., min_length=1, description="URL HTTP/HTTPS del video o playlist.")
    mode: Literal["video", "audio"] = Field(default="video", description="Modo: video (MP4) o audio.")
    video_quality: str = Field(default=DEFAULT_VIDEO_QUALITY, description="Resolución máxima de video.")
    audio_quality: str = Field(default=DEFAULT_AUDIO_QUALITY, description="Bitrate de audio en kbps.")
    audio_format: str = Field(default=DEFAULT_AUDIO_FORMAT, description="Formato de audio (mp3, m4a, opus, wav).")
    embed_metadata: bool = Field(default=True, description="Incrustar etiquetas y capítulos.")
    embed_thumbnail: bool = Field(default=True, description="Incrustar carátula en audio compatible.")
    cookie_browser: str = Field(default=DEFAULT_COOKIE_BROWSER, description="Navegador de cookies.")
    allow_playlist: bool = Field(default=False, description="Permitir playlists completas.")
    output_dir: str | None = Field(default=None, description="Directorio personalizado (solo en modo local).")
    title: str | None = Field(default=None, description="Título anticipado desde vista previa.")
    thumbnail: str | None = Field(default=None, description="Miniatura anticipada desde vista previa.")
