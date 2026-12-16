"""
Orquestador asíncrono universal de tareas de Versa (VersaJobManager).
Permite a cualquier módulo (descargador, PDF, Office, FFmpeg local) encolar trabajos pesados,
reportar progreso en tiempo real vía Server-Sent Events (SSE) y cancelarlos con seguridad.
"""
from concurrent.futures import Future, ThreadPoolExecutor
import queue
import threading
from typing import Any, Callable
import uuid

from versa.shared.models import (
    JobExecutionResult,
    JobProgressUpdate,
    JobRunContext,
    VersaJob,
    VersaJobStatus,
    utc_now_iso,
)

JobRunnerFn = Callable[[JobRunContext], JobExecutionResult]


class VersaJobManager:
    """Gestor thread-safe multi-herramienta con difusión pub/sub para conexiones SSE."""

    MAX_LOGS_PER_JOB = 40
    SUBSCRIBER_QUEUE_SIZE = 250

    def __init__(self, max_workers: int = 3, max_history: int = 100):
        self._max_workers = max(1, int(max_workers))
        self._max_history = max(10, int(max_history))

        self._lock = threading.RLock()
        self._executor = ThreadPoolExecutor(
            max_workers=self._max_workers,
            thread_name_prefix="versa-worker",
        )
        self._jobs: dict[str, VersaJob] = {}
        self._job_order: list[str] = []
        self._cancel_events: dict[str, threading.Event] = {}
        self._futures: dict[str, Future] = {}
        self._subscribers: set[queue.Queue] = set()

    def subscribe(self) -> queue.Queue:
        """Registra un cliente SSE para recibir eventos de tareas en tiempo real."""
        q: queue.Queue = queue.Queue(maxsize=self.SUBSCRIBER_QUEUE_SIZE)
        with self._lock:
            self._subscribers.add(q)
        return q

    def unsubscribe(self, q: queue.Queue) -> None:
        """Da de baja un cliente SSE previamente suscrito."""
        with self._lock:
            self._subscribers.discard(q)

    def _broadcast(self, event_type: str, payload: dict) -> None:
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

    def _append_log_locked(self, job: VersaJob, text: str) -> None:
        clean = text.strip()
        if not clean:
            return
        job.logs.append(clean)
        if len(job.logs) > self.MAX_LOGS_PER_JOB:
            job.logs = job.logs[-self.MAX_LOGS_PER_JOB:]
        job.status_message = clean
        job.updated_at = utc_now_iso()

    def _prune_history_locked(self) -> None:
        while len(self._job_order) > self._max_history:
            removable_id = next(
                (jid for jid in self._job_order if self._jobs[jid].status in VersaJobStatus.TERMINAL),
                None,
            )
            if removable_id is None:
                break
            self._job_order.remove(removable_id)
            self._jobs.pop(removable_id, None)
            self._cancel_events.pop(removable_id, None)
            self._futures.pop(removable_id, None)

    def submit_task(
        self,
        *,
        tool_id: str,
        tool_name: str,
        input_summary: str,
        runner: JobRunnerFn,
        params: dict[str, Any] | None = None,
        title: str | None = None,
        thumbnail: str | None = None,
        output_dir: str | None = None,
        job_id: str | None = None,
    ) -> dict[str, Any]:
        """Encola una tarea arbitraria de cualquier módulo de Versa y notifica por SSE."""
        assigned_id = job_id or uuid.uuid4().hex[:12]
        cancel_event = threading.Event()
        job = VersaJob(
            id=assigned_id,
            tool_id=tool_id,
            tool_name=tool_name,
            input_summary=input_summary,
            params=dict(params or {}),
            status=VersaJobStatus.QUEUED,
            title=title,
            thumbnail=thumbnail,
            output_dir=output_dir,
            logs=[f"[{tool_name}] Tarea agregada a la cola."],
        )

        with self._lock:
            self._jobs[assigned_id] = job
            self._job_order.append(assigned_id)
            self._cancel_events[assigned_id] = cancel_event
            self._prune_history_locked()
            snapshot = job.to_dict()
            future = self._executor.submit(self._execute_job, assigned_id, runner)
            self._futures[assigned_id] = future

        self._broadcast("job_created", snapshot)
        return snapshot

    def _execute_job(self, job_id: str, runner: JobRunnerFn) -> None:
        with self._lock:
            job = self._jobs.get(job_id)
            cancel_event = self._cancel_events.get(job_id)
            if job is None or cancel_event is None:
                return
            if cancel_event.is_set() or job.status == VersaJobStatus.CANCELLED:
                job.status = VersaJobStatus.CANCELLED
                self._append_log_locked(job, "Cancelada antes de iniciar.")
                snapshot = job.to_dict()
            else:
                job.status = VersaJobStatus.RUNNING
                self._append_log_locked(job, "Procesando tarea...")
                snapshot = job.to_dict()

        self._broadcast("job_updated", snapshot)
        if snapshot["status"] == VersaJobStatus.CANCELLED:
            return

        def _report_progress(update: JobProgressUpdate) -> None:
            with self._lock:
                current = self._jobs.get(job_id)
                if current is None:
                    return
                if update.title and not current.title:
                    current.title = update.title
                if update.thumbnail and not current.thumbnail:
                    current.thumbnail = update.thumbnail
                if update.filename and update.filename != "unknown_file":
                    current.filename = update.filename
                if update.downloaded_bytes is not None:
                    current.downloaded_bytes = update.downloaded_bytes
                if update.total_bytes is not None:
                    current.total_bytes = update.total_bytes
                if update.percent is not None:
                    current.percent = max(current.percent, min(100.0, update.percent))
                current.speed = update.speed
                current.eta = update.eta
                if update.status_message:
                    current.status_message = update.status_message
                current.updated_at = utc_now_iso()
                prog_snapshot = current.to_dict()
            self._broadcast("job_updated", prog_snapshot)

        def _report_log(message: str) -> None:
            with self._lock:
                current = self._jobs.get(job_id)
                if current is None:
                    return
                self._append_log_locked(current, message)
                log_snapshot = current.to_dict()
            self._broadcast("job_updated", log_snapshot)

        ctx = JobRunContext(
            job_id=job_id,
            cancel_event=cancel_event,
            report_progress=_report_progress,
            report_log=_report_log,
        )

        try:
            result = runner(ctx)
        except Exception as exc:
            result = JobExecutionResult(
                success=False,
                error_message=f"Error inesperado en el módulo: {exc}",
            )

        with self._lock:
            current = self._jobs.get(job_id)
            if current is None:
                return
            if result.title and not current.title:
                current.title = result.title
            if result.filename:
                current.filename = result.filename
            if result.output_dir:
                current.output_dir = result.output_dir
            if result.file_id:
                current.file_id = result.file_id
            if result.download_url:
                current.download_url = result.download_url
            if result.metadata:
                current.metadata.update(result.metadata)

            if result.cancelled or cancel_event.is_set():
                current.status = VersaJobStatus.CANCELLED
                current.speed = None
                current.eta = None
                current.error_message = result.error_message or "Tarea cancelada por el usuario."
                self._append_log_locked(current, "Tarea cancelada.")
            elif result.success:
                current.status = VersaJobStatus.COMPLETED
                current.percent = 100.0
                current.speed = None
                current.eta = 0
                self._append_log_locked(current, "Tarea completada con éxito.")
            else:
                current.status = VersaJobStatus.FAILED
                current.speed = None
                current.eta = None
                current.error_message = result.error_message or "La tarea falló durante el procesamiento."
                self._append_log_locked(current, current.error_message)

            final_snapshot = current.to_dict()

        self._broadcast("job_updated", final_snapshot)

    def list_jobs(self, tool_id: str | None = None) -> list[dict[str, Any]]:
        """Lista todas las tareas (o las filtradas por herramienta) de más reciente a más antigua."""
        with self._lock:
            items = [
                self._jobs[jid].to_dict()
                for jid in reversed(self._job_order)
                if jid in self._jobs and (tool_id is None or self._jobs[jid].tool_id == tool_id)
            ]
            return items

    def get_job(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            job = self._jobs.get(job_id)
            return job.to_dict() if job is not None else None

    def cancel_job(self, job_id: str) -> dict[str, Any] | None:
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                return None
            if job.status in VersaJobStatus.TERMINAL:
                return job.to_dict()

            cancel_event = self._cancel_events.get(job_id)
            if cancel_event is not None:
                cancel_event.set()

            future = self._futures.get(job_id)
            if future is not None and future.cancel():
                job.status = VersaJobStatus.CANCELLED
                job.error_message = "Cancelada en cola por el usuario."
                self._append_log_locked(job, "Cancelada mientras esperaba en cola.")
            else:
                self._append_log_locked(job, "Cancelando tarea...")

            snapshot = job.to_dict()

        self._broadcast("job_updated", snapshot)
        return snapshot

    def clear_finished_jobs(self, tool_id: str | None = None) -> int:
        removed = 0
        with self._lock:
            remaining_order = []
            for jid in self._job_order:
                job = self._jobs.get(jid)
                if (
                    job is not None
                    and job.status in VersaJobStatus.TERMINAL
                    and (tool_id is None or job.tool_id == tool_id)
                ):
                    self._jobs.pop(jid, None)
                    self._cancel_events.pop(jid, None)
                    self._futures.pop(jid, None)
                    removed += 1
                elif job is not None:
                    remaining_order.append(jid)
            self._job_order = remaining_order

        if removed > 0:
            self._broadcast("jobs_cleared", {"removed": removed, "tool_id": tool_id})
        return removed

    def shutdown(self, wait: bool = False) -> None:
        with self._lock:
            for ev in self._cancel_events.values():
                ev.set()
            for fut in self._futures.values():
                fut.cancel()
        self._executor.shutdown(wait=wait, cancel_futures=True)
