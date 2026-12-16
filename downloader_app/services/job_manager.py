"""
Gestor asíncrono de trabajos de descarga (JobManager).
Permite encolar múltiples descargas, consultar su progreso en tiempo real (SSE/REST),
cancelarlas de forma segura y mantener un historial acotado en memoria.
"""
from concurrent.futures import Future, ThreadPoolExecutor
from dataclasses import dataclass, field
from datetime import datetime, timezone
import queue
import threading
from typing import Callable
import uuid

from downloader_app.core.engine import download_media
from downloader_app.core.models import (
    DownloadOptions,
    DownloadResult,
    JobStatus,
    ProgressEvent,
)
from downloader_app.core.system import get_download_path
from downloader_app.core.validators import (
    validate_audio_format,
    validate_audio_quality,
    validate_cookie_browser,
    validate_mode,
    validate_url,
    validate_video_quality,
)


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@dataclass
class DownloadJob:
    """Estado completo y serializable de una tarea de descarga."""
    id: str
    url: str
    options: DownloadOptions
    status: str = JobStatus.QUEUED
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
    error_message: str | None = None
    created_at: str = field(default_factory=_utc_now_iso)
    updated_at: str = field(default_factory=_utc_now_iso)

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "url": self.url,
            "options": self.options.to_dict(),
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
            "error_message": self.error_message,
            "created_at": self.created_at,
            "updated_at": self.updated_at,
        }


class JobManager:
    """Orquestador thread-safe de descargas concurrentes con soporte de suscripción SSE."""

    MAX_LOGS_PER_JOB = 30
    SUBSCRIBER_QUEUE_SIZE = 200

    def __init__(
        self,
        max_workers: int = 2,
        max_history: int = 100,
        default_output_dir: str | None = None,
        download_fn: Callable[..., DownloadResult] = download_media,
    ):
        self._max_workers = max(1, int(max_workers))
        self._max_history = max(10, int(max_history))
        self._default_output_dir = default_output_dir
        self._download_fn = download_fn

        self._lock = threading.RLock()
        self._executor = ThreadPoolExecutor(
            max_workers=self._max_workers,
            thread_name_prefix="downloader-worker",
        )
        self._jobs: dict[str, DownloadJob] = {}
        self._job_order: list[str] = []
        self._cancel_events: dict[str, threading.Event] = {}
        self._futures: dict[str, Future] = {}
        self._subscribers: set[queue.Queue] = set()

    def subscribe(self) -> queue.Queue:
        """Registra un consumidor de eventos en tiempo real (por ejemplo conexión SSE)."""
        q: queue.Queue = queue.Queue(maxsize=self.SUBSCRIBER_QUEUE_SIZE)
        with self._lock:
            self._subscribers.add(q)
        return q

    def unsubscribe(self, q: queue.Queue) -> None:
        """Elimina un consumidor de eventos previamente registrado."""
        with self._lock:
            self._subscribers.discard(q)

    def _broadcast(self, event_type: str, payload: dict) -> None:
        """Envía un evento a todos los suscriptores activos sin bloquear a los workers."""
        message = {"event": event_type, "data": payload}
        with self._lock:
            subscribers = list(self._subscribers)

        for sub_q in subscribers:
            try:
                sub_q.put_nowait(message)
            except queue.Full:
                try:
                    sub_q.get_nowait()
                    sub_q.put_nowait(message)
                except (queue.Empty, queue.Full):
                    pass

    def _append_log_locked(self, job: DownloadJob, text: str) -> None:
        clean = text.strip()
        if not clean:
            return
        job.logs.append(clean)
        if len(job.logs) > self.MAX_LOGS_PER_JOB:
            job.logs = job.logs[-self.MAX_LOGS_PER_JOB:]
        job.status_message = clean
        job.updated_at = _utc_now_iso()

    def _prune_history_locked(self) -> None:
        """Elimina tareas antiguas finalizadas si se supera max_history."""
        while len(self._job_order) > self._max_history:
            removable_id = next(
                (jid for jid in self._job_order if self._jobs[jid].status in JobStatus.TERMINAL),
                None,
            )
            if removable_id is None:
                break
            self._job_order.remove(removable_id)
            self._jobs.pop(removable_id, None)
            self._cancel_events.pop(removable_id, None)
            self._futures.pop(removable_id, None)

    def submit_job(
        self,
        url: str,
        options: DownloadOptions | None = None,
        title: str | None = None,
        thumbnail: str | None = None,
    ) -> dict:
        """Valida los parámetros, registra la tarea en cola y programa su ejecución asíncrona."""
        raw_opts = options or DownloadOptions()
        mode = validate_mode(raw_opts.mode)
        v_quality = validate_video_quality(raw_opts.video_quality)
        a_quality = validate_audio_quality(raw_opts.audio_quality)
        a_format = validate_audio_format(raw_opts.audio_format)
        c_browser = validate_cookie_browser(raw_opts.cookie_browser)

        is_valid, clean_or_err = validate_url(url, allow_playlist=raw_opts.allow_playlist)
        if not is_valid:
            raise ValueError(clean_or_err)

        effective_out = raw_opts.output_dir if raw_opts.output_dir is not None else self._default_output_dir
        normalized_options = DownloadOptions(
            mode=mode,
            output_dir=effective_out,
            video_quality=v_quality,
            audio_quality=a_quality,
            audio_format=a_format,
            embed_metadata=bool(raw_opts.embed_metadata),
            embed_thumbnail=bool(raw_opts.embed_thumbnail),
            cookie_browser=c_browser,
            allow_playlist=bool(raw_opts.allow_playlist),
        )

        target_dir = str(get_download_path(mode, base_dir=effective_out))
        job_id = uuid.uuid4().hex[:12]
        cancel_event = threading.Event()
        job = DownloadJob(
            id=job_id,
            url=clean_or_err,
            options=normalized_options,
            status=JobStatus.QUEUED,
            title=title,
            thumbnail=thumbnail,
            output_dir=target_dir,
            logs=["Tarea agregada a la cola."],
        )

        with self._lock:
            self._jobs[job_id] = job
            self._job_order.append(job_id)
            self._cancel_events[job_id] = cancel_event
            self._prune_history_locked()
            snapshot = job.to_dict()
            future = self._executor.submit(self._run_job, job_id)
            self._futures[job_id] = future

        self._broadcast("job_created", snapshot)
        return snapshot

    def _run_job(self, job_id: str) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            cancel_event = self._cancel_events.get(job_id)
            if job is None or cancel_event is None:
                return
            if cancel_event.is_set() or job.status == JobStatus.CANCELLED:
                job.status = JobStatus.CANCELLED
                self._append_log_locked(job, "Cancelada antes de iniciar.")
                snapshot = job.to_dict()
            else:
                job.status = JobStatus.RUNNING
                self._append_log_locked(job, "Iniciando descarga...")
                snapshot = job.to_dict()
                url = job.url
                opts = job.options

        self._broadcast("job_updated", snapshot)
        if snapshot["status"] == JobStatus.CANCELLED:
            return

        def _on_progress(event: ProgressEvent) -> None:
            with self._lock:
                current = self._jobs.get(job_id)
                if current is None:
                    return
                if event.title and not current.title:
                    current.title = event.title
                if event.thumbnail and not current.thumbnail:
                    current.thumbnail = event.thumbnail
                if event.filename and event.filename != "unknown_file":
                    current.filename = event.filename
                if event.downloaded_bytes is not None:
                    current.downloaded_bytes = event.downloaded_bytes
                if event.total_bytes is not None:
                    current.total_bytes = event.total_bytes
                if event.percent is not None:
                    current.percent = max(current.percent, event.percent)
                current.speed = event.speed
                current.eta = event.eta
                if event.status == "finished":
                    current.status_message = "Procesando archivo con FFmpeg..."
                elif event.status == "downloading":
                    current.status_message = "Descargando..."
                current.updated_at = _utc_now_iso()
                prog_snapshot = current.to_dict()

            self._broadcast("job_updated", prog_snapshot)

        def _on_status(message: str) -> None:
            with self._lock:
                current = self._jobs.get(job_id)
                if current is None:
                    return
                self._append_log_locked(current, message)
                status_snapshot = current.to_dict()
            self._broadcast("job_updated", status_snapshot)

        result = self._download_fn(
            url,
            options=opts,
            on_progress=_on_progress,
            on_status=_on_status,
            cancel_event=cancel_event,
        )

        with self._lock:
            current = self._jobs.get(job_id)
            if current is None:
                return
            if result.title and not current.title:
                current.title = result.title
            if result.filename:
                current.filename = result.filename
            if result.output_dir is not None:
                current.output_dir = str(result.output_dir)

            if result.cancelled or cancel_event.is_set():
                current.status = JobStatus.CANCELLED
                current.speed = None
                current.eta = None
                current.error_message = result.error_message or "Descarga cancelada por el usuario."
                self._append_log_locked(current, "Descarga cancelada.")
            elif result.success:
                current.status = JobStatus.COMPLETED
                current.percent = 100.0
                current.speed = None
                current.eta = 0
                self._append_log_locked(current, "Descarga completada con éxito.")
            else:
                current.status = JobStatus.FAILED
                current.speed = None
                current.eta = None
                current.error_message = result.error_message or "Error desconocido durante la descarga."
                self._append_log_locked(current, current.error_message)

            final_snapshot = current.to_dict()

        self._broadcast("job_updated", final_snapshot)

    def list_jobs(self) -> list[dict]:
        """Retorna todas las tareas ordenadas de la más reciente a la más antigua."""
        with self._lock:
            return [self._jobs[jid].to_dict() for jid in reversed(self._job_order) if jid in self._jobs]

    def get_job(self, job_id: str) -> dict | None:
        """Obtiene el detalle de una tarea por su identificador."""
        with self._lock:
            job = self._jobs.get(job_id)
            return job.to_dict() if job is not None else None

    def cancel_job(self, job_id: str) -> dict | None:
        """Solicita la cancelación inmediata de una tarea en cola o en ejecución."""
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                return None
            if job.status in JobStatus.TERMINAL:
                return job.to_dict()

            cancel_event = self._cancel_events.get(job_id)
            if cancel_event is not None:
                cancel_event.set()

            future = self._futures.get(job_id)
            if future is not None and future.cancel():
                job.status = JobStatus.CANCELLED
                job.error_message = "Cancelada en cola por el usuario."
                self._append_log_locked(job, "Cancelada mientras esperaba en cola.")
            else:
                self._append_log_locked(job, "Cancelando descarga...")

            snapshot = job.to_dict()

        self._broadcast("job_updated", snapshot)
        return snapshot

    def clear_finished_jobs(self) -> int:
        """Elimina del historial todas las tareas ya completadas, fallidas o canceladas."""
        removed = 0
        with self._lock:
            remaining_order = []
            for jid in self._job_order:
                job = self._jobs.get(jid)
                if job is not None and job.status in JobStatus.TERMINAL:
                    self._jobs.pop(jid, None)
                    self._cancel_events.pop(jid, None)
                    self._futures.pop(jid, None)
                    removed += 1
                elif job is not None:
                    remaining_order.append(jid)
            self._job_order = remaining_order

        if removed > 0:
            self._broadcast("jobs_cleared", {"removed": removed})
        return removed

    def shutdown(self, wait: bool = False) -> None:
        """Cancela las tareas activas y cierra el pool de hilos."""
        with self._lock:
            for ev in self._cancel_events.values():
                ev.set()
            for fut in self._futures.values():
                fut.cancel()
        self._executor.shutdown(wait=wait, cancel_futures=True)
