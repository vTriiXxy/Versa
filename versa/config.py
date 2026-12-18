"""
Configuración centralizada de Versa mediante variables de entorno.
Soporta ejecución dual transparente:
- `VERSA_MODE=local` (por defecto): uso en PC personal con integración de carpetas del SO y sin bloqueo PIN.
- `VERSA_MODE=server`: uso en servidor casero o VPS con aislamiento temporal TTL, descarga vía HTTP y PIN opcional.
"""
from dataclasses import dataclass
import os
from pathlib import Path
import tempfile
from typing import Literal

from downloader_app.core.models import (
    DEFAULT_CONCURRENT_FRAGMENTS,
    DEFAULT_COOKIE_BROWSER,
)

AppMode = Literal["local", "server"]


@dataclass(frozen=True)
class VersaConfig:
    """Parámetros globales de operación de Versa."""
    mode: AppMode = "local"
    host: str = "127.0.0.1"
    port: int = 8000
    pin: str | None = None
    output_dir: Path | None = None
    temp_dir: Path = Path(tempfile.gettempdir()) / "versa_workspace"
    temp_ttl_minutes: int = 60
    max_workers: int = 3
    max_job_history: int = 100
    cookie_browser: str = DEFAULT_COOKIE_BROWSER
    concurrent_fragments: int = DEFAULT_CONCURRENT_FRAGMENTS
    force_ipv4: bool = False
    cors_origins: tuple[str, ...] = ("*",)

    @property
    def auth_enabled(self) -> bool:
        """Indica si el acceso requiere validación previa por PIN/clave."""
        return bool(self.pin and self.pin.strip())

    @property
    def allow_os_Integration(self) -> bool:
        """Habilita integración con el explorador del SO únicamente en modo local."""
        return self.mode == "local"

    @classmethod
    def from_env(cls) -> "VersaConfig":
        raw_mode = os.environ.get("VERSA_MODE", os.environ.get("APP_MODE", "local")).strip().lower()
        mode: AppMode = "server" if raw_mode == "server" else "local"

        default_host = "0.0.0.0" if mode == "server" else "127.0.0.1"
        host = (
            os.environ.get("VERSA_HOST")
            or os.environ.get("DOWNLOADER_HOST")
            or default_host
        ).strip() or default_host

        raw_port = (
            os.environ.get("VERSA_PORT")
            or os.environ.get("DOWNLOADER_PORT")
            or "8000"
        ).strip()
        try:
            port = max(1, min(65535, int(raw_port)))
        except ValueError:
            port = 8000

        raw_pin = os.environ.get("VERSA_PIN", os.environ.get("HUB_PIN", "")).strip()
        pin = raw_pin if raw_pin else None

        raw_out = (
            os.environ.get("VERSA_OUTPUT_DIR")
            or os.environ.get("DOWNLOADER_OUTPUT_DIR")
            or ""
        ).strip()
        output_dir = Path(raw_out).expanduser() if raw_out else None

        raw_temp = os.environ.get("VERSA_TEMP_DIR", "").strip()
        temp_dir = (
            Path(raw_temp).expanduser()
            if raw_temp
            else Path(tempfile.gettempdir()) / "versa_workspace"
        )

        raw_ttl = os.environ.get("VERSA_TEMP_TTL_MINUTES", "60").strip()
        try:
            temp_ttl_minutes = max(1, min(10080, int(raw_ttl)))
        except ValueError:
            temp_ttl_minutes = 60

        raw_workers = (
            os.environ.get("VERSA_MAX_WORKERS")
            or os.environ.get("DOWNLOADER_MAX_WORKERS")
            or "3"
        ).strip()
        try:
            max_workers = max(1, min(12, int(raw_workers)))
        except ValueError:
            max_workers = 3

        raw_history = (
            os.environ.get("VERSA_MAX_HISTORY")
            or os.environ.get("DOWNLOADER_MAX_HISTORY")
            or "100"
        ).strip()
        try:
            max_history = max(10, int(raw_history))
        except ValueError:
            max_history = 100

        cookie_browser = (
            os.environ.get("VERSA_COOKIES")
            or os.environ.get("DOWNLOADER_COOKIES")
            or DEFAULT_COOKIE_BROWSER
        ).strip().lower() or DEFAULT_COOKIE_BROWSER

        raw_fragments = (
            os.environ.get("VERSA_CONCURRENT_FRAGMENTS")
            or os.environ.get("DOWNLOADER_CONCURRENT_FRAGMENTS")
            or str(DEFAULT_CONCURRENT_FRAGMENTS)
        ).strip()
        try:
            concurrent_fragments = max(1, min(16, int(raw_fragments)))
        except ValueError:
            concurrent_fragments = DEFAULT_CONCURRENT_FRAGMENTS

        raw_ipv4 = (
            os.environ.get("VERSA_FORCE_IPV4")
            or os.environ.get("DOWNLOADER_FORCE_IPV4")
            or "0"
        ).strip().lower()
        force_ipv4 = raw_ipv4 in ("1", "true", "yes", "on")

        raw_cors = (
            os.environ.get("VERSA_CORS_ORIGINS")
            or os.environ.get("DOWNLOADER_CORS_ORIGINS")
            or "*"
        ).strip()
        cors_origins = tuple(o.strip() for o in raw_cors.split(",") if o.strip()) or ("*",)

        return cls(
            mode=mode,
            host=host,
            port=port,
            pin=pin,
            output_dir=output_dir,
            temp_dir=temp_dir,
            temp_ttl_minutes=temp_ttl_minutes,
            max_workers=max_workers,
            max_job_history=max_history,
            cookie_browser=cookie_browser,
            concurrent_fragments=concurrent_fragments,
            force_ipv4=force_ipv4,
            cors_origins=cors_origins,
        )
