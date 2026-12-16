"""
Configuración centralizada de la aplicación mediante variables de entorno.
Facilita ejecutar el descargador de forma independiente o acoplado a otros servicios.
"""
from dataclasses import dataclass
import os
from pathlib import Path

from downloader_app.core.models import DEFAULT_COOKIE_BROWSER


@dataclass(frozen=True)
class AppConfig:
    """Parámetros globales del servicio y de la aplicación."""
    host: str = "127.0.0.1"
    port: int = 8000
    output_dir: Path | None = None
    max_workers: int = 2
    max_job_history: int = 100
    cookie_browser: str = DEFAULT_COOKIE_BROWSER
    cors_origins: tuple[str, ...] = ("*",)

    @classmethod
    def from_env(cls) -> "AppConfig":
        host = os.environ.get("DOWNLOADER_HOST", "127.0.0.1").strip() or "127.0.0.1"

        raw_port = os.environ.get("DOWNLOADER_PORT", "8000").strip()
        try:
            port = max(1, min(65535, int(raw_port)))
        except ValueError:
            port = 8000

        raw_out = os.environ.get("DOWNLOADER_OUTPUT_DIR", "").strip()
        output_dir = Path(raw_out).expanduser() if raw_out else None

        raw_workers = os.environ.get("DOWNLOADER_MAX_WORKERS", "2").strip()
        try:
            max_workers = max(1, min(8, int(raw_workers)))
        except ValueError:
            max_workers = 2

        raw_history = os.environ.get("DOWNLOADER_MAX_HISTORY", "100").strip()
        try:
            max_history = max(10, int(raw_history))
        except ValueError:
            max_history = 100

        cookie_browser = os.environ.get("DOWNLOADER_COOKIES", DEFAULT_COOKIE_BROWSER).strip().lower() or DEFAULT_COOKIE_BROWSER

        raw_cors = os.environ.get("DOWNLOADER_CORS_ORIGINS", "*").strip()
        cors_origins = tuple(o.strip() for o in raw_cors.split(",") if o.strip()) or ("*",)

        return cls(
            host=host,
            port=port,
            output_dir=output_dir,
            max_workers=max_workers,
            max_job_history=max_history,
            cookie_browser=cookie_browser,
            cors_origins=cors_origins,
        )
