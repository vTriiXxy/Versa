"""
Modelos compartidos para tareas asíncronas multi-herramienta de Versa.
"""
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path
import threading
from typing import Any, Callable


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class VersaJobStatus:
    """Estados del ciclo de vida de cualquier tarea ejecutada en Versa."""
    QUEUED = "queued"
    RUNNING = "running"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"

    TERMINAL = frozenset({COMPLETED, FAILED, CANCELLED})


@dataclass
class JobProgressUpdate:
    """Actualización parcial emitida por un worker mientras procesa una tarea."""
    percent: float | None = None
    status_message: str | None = None
    title: str | None = None
    thumbnail: str | None = None
    filename: str | None = None
    downloaded_bytes: int | None = None
    total_bytes: int | None = None
    speed: float | None = None
    eta: int | None = None


@dataclass
class JobExecutionResult:
    """Resultado devuelto por el runner de cualquier módulo al finalizar su trabajo."""
    success: bool
    title: str | None = None
    filename: str | None = None
    output_dir: str | None = None
    file_path: Path | None = None
    file_id: str | None = None
    download_url: str | None = None
    error_message: str | None = None
    cancelled: bool = False
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass
class JobRunContext:
    """Contexto inyectado al runner de una herramienta durante su ejecución en background."""
    job_id: str
    cancel_event: threading.Event
    report_progress: Callable[[JobProgressUpdate], None]
    report_log: Callable[[str], None]


@dataclass
class VersaJob:
    """Estado serializable de una tarea perteneciente a cualquier módulo de Versa."""
    id: str
    tool_id: str
    tool_name: str
    input_summary: str
    params: dict[str, Any] = field(default_factory=dict)
    status: str = VersaJobStatus.QUEUED
    title: str | None = None
    thumbnail: str | None = None
    filename: str | None = None
    percent: float = 0.0
    downloaded_bytes: int | None = None
    total_bytes: int | None = None
    speed: float | None = None
    eta: int | None = None
    status_message: str = "En cola..."
    logs: list[str] = field(default_factory=list)
    output_dir: str | None = None
    file_id: str | None = None
    download_url: str | None = None
    error_message: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)
    created_at: str = field(default_factory=utc_now_iso)
    updated_at: str = field(default_factory=utc_now_iso)

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.id,
            "tool_id": self.tool_id,
            "tool_name": self.tool_name,
            "input_summary": self.input_summary,
            "params": dict(self.params),
            "status": self.status,
            "title": self.title,
            "thumbnail": self.thumbnail,
            "filename": self.filename,
            "percent": round(self.percent, 1),
            "downloaded_bytes": self.downloaded_bytes,
            "total_bytes": self.total_bytes,
            "speed": self.speed,
            "eta": self.eta,
            "status_message": self.status_message,
            "logs": list(self.logs),
            "output_dir": self.output_dir,
            "file_id": self.file_id,
            "download_url": self.download_url,
            "error_message": self.error_message,
            "metadata": dict(self.metadata),
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }
