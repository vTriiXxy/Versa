"""
Gestor de almacenamiento temporal y entrega segura de archivos generados (TempStorageManager).
Administra directorios aislados por tarea y limpieza automática basada en tiempo de vida (TTL).
"""
from dataclasses import dataclass
import mimetypes
from pathlib import Path
import shutil
import threading
import time
import uuid


@dataclass
class ManagedFile:
    """Descriptor de un archivo disponible para descarga por HTTP."""
    id: str
    path: Path
    download_name: str
    media_type: str
    size_bytes: int
    created_ts: float
    expires_ts: float
    persist_on_disk: bool = False
    cleanup_dir: Path | None = None

    @property
    def download_url(self) -> str:
        return f"/api/v1/files/{self.id}"


class TempStorageManager:
    """Almacén thread-safe de archivos temporales y enlaces de descarga con expiración TTL."""

    def __init__(self, base_dir: Path, ttl_minutes: int = 60):
        self._base_dir = Path(base_dir).resolve()
        self._jobs_dir = self._base_dir / "jobs"
        self._ttl_seconds = max(60, int(ttl_minutes) * 60)
        self._lock = threading.RLock()
        self._files: dict[str, ManagedFile] = {}
        self._jobs_dir.mkdir(parents=True, exist_ok=True)

    @property
    def base_dir(self) -> Path:
        return self._base_dir

    def create_job_workspace(self, job_id: str) -> Path:
        """Crea y retorna un subdirectorio limpio y aislado para una tarea específica."""
        safe_id = "".join(ch for ch in job_id if ch.isalnum() or ch in ("-", "_")) or uuid.uuid4().hex[:12]
        workspace = self._jobs_dir / safe_id
        workspace.mkdir(parents=True, exist_ok=True)
        return workspace

    def register_file(
        self,
        file_path: Path | str,
        *,
        download_name: str | None = None,
        media_type: str | None = None,
        persist_on_disk: bool = False,
        cleanup_dir: Path | None = None,
    ) -> ManagedFile:
        """Registra un archivo existente en disco para su descarga controlada vía `/api/v1/files/{id}`."""
        self.cleanup_expired()

        resolved = Path(file_path).resolve()
        if not resolved.is_file():
            raise FileNotFoundError(f"El archivo a registrar no existe: {resolved}")

        final_name = (download_name or resolved.name).strip() or resolved.name
        guessed_mime, _ = mimetypes.guess_type(final_name)
        final_mime = media_type or guessed_mime or "application/octet-stream"
        now = time.time()
        file_id = uuid.uuid4().hex[:16]

        managed = ManagedFile(
            id=file_id,
            path=resolved,
            download_name=final_name,
            media_type=final_mime,
            size_bytes=resolved.stat().st_size,
            created_ts=now,
            expires_ts=now + self._ttl_seconds,
            persist_on_disk=persist_on_disk,
            cleanup_dir=cleanup_dir.resolve() if cleanup_dir is not None else None,
        )
        with self._lock:
            self._files[file_id] = managed
        return managed

    def get_file(self, file_id: str) -> ManagedFile | None:
        """Obtiene un archivo gestionado si aún es válido y existe en disco."""
        self.cleanup_expired()
        with self._lock:
            entry = self._files.get(file_id)
            if entry is None:
                return None
            if not entry.path.is_file():
                self._files.pop(file_id, None)
                return None
            return entry

    def cleanup_expired(self) -> int:
        """Elimina registros expirados y borra del disco aquellos archivos no persistentes."""
        now = time.time()
        expired_entries: list[ManagedFile] = []
        with self._lock:
            expired_ids = [fid for fid, item in self._files.items() if item.expires_ts <= now]
            for fid in expired_ids:
                item = self._files.pop(fid, None)
                if item is not None:
                    expired_entries.append(item)

        for item in expired_entries:
            if not item.persist_on_disk:
                self._safe_delete_entry(item)

        return len(expired_entries)

    def _safe_delete_entry(self, item: ManagedFile) -> None:
        try:
            if item.cleanup_dir and self._is_inside_base(item.cleanup_dir):
                shutil.rmtree(item.cleanup_dir, ignore_errors=True)
            elif self._is_inside_base(item.path) and item.path.exists():
                item.path.unlink(missing_ok=True)
        except OSError:
            pass

    def _is_inside_base(self, target: Path) -> bool:
        try:
            target.resolve().relative_to(self._base_dir)
            return True
        except ValueError:
            return False
