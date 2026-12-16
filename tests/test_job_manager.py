"""
Pruebas unitarias para `downloader_app.services.job_manager.JobManager`.
"""
import threading
import time
import unittest

from downloader_app.core.models import (
    DownloadOptions,
    DownloadResult,
    JobStatus,
    ProgressEvent,
)
from downloader_app.services.job_manager import JobManager


class TestJobManager(unittest.TestCase):

    def _wait_for_terminal(self, manager: JobManager, job_id: str, timeout: float = 3.0) -> dict:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            job = manager.get_job(job_id)
            if job and job["status"] in JobStatus.TERMINAL:
                return job
            time.sleep(0.02)
        self.fail(f"La tarea {job_id} no finalizó dentro de {timeout}s.")

    def test_submit_progress_and_sse_broadcast(self):
        def fake_download(url, options=None, on_progress=None, on_status=None, cancel_event=None):
            if on_status:
                on_status("Descargando flujo...")
            if on_progress:
                on_progress(ProgressEvent(
                    status="downloading",
                    filename="demo.mp4",
                    downloaded_bytes=512,
                    total_bytes=1024,
                    percent=50.0,
                    title="Título Detectado",
                ))
            return DownloadResult(success=True, url=url, title="Título Detectado", filename="demo.mp4")

        manager = JobManager(max_workers=1, download_fn=fake_download)
        sub_q = manager.subscribe()
        try:
            created = manager.submit_job(
                "https://www.youtube.com/watch?v=ok1",
                options=DownloadOptions(mode="video", video_quality="1080p"),
            )
            final_job = self._wait_for_terminal(manager, created["id"])
            self.assertEqual(final_job["status"], JobStatus.COMPLETED)
            self.assertEqual(final_job["percent"], 100.0)
            self.assertEqual(final_job["title"], "Título Detectado")

            events = []
            while not sub_q.empty():
                events.append(sub_q.get_nowait()["event"])
            self.assertIn("job_created", events)
            self.assertIn("job_updated", events)
        finally:
            manager.unsubscribe(sub_q)
            manager.shutdown(wait=True)

    def test_cancel_running_job_and_clear_finished(self):
        started = threading.Event()

        def blocking_download(url, options=None, on_progress=None, on_status=None, cancel_event=None):
            started.set()
            while cancel_event is not None and not cancel_event.is_set():
                time.sleep(0.02)
            return DownloadResult(success=False, url=url, cancelled=True, error_message="Cancelada.")

        manager = JobManager(max_workers=1, download_fn=blocking_download)
        try:
            job = manager.submit_job("https://www.youtube.com/watch?v=block")
            self.assertTrue(started.wait(timeout=2.0))
            cancelled = manager.cancel_job(job["id"])
            self.assertIsNotNone(cancelled)

            final_job = self._wait_for_terminal(manager, job["id"])
            self.assertEqual(final_job["status"], JobStatus.CANCELLED)

            removed = manager.clear_finished_jobs()
            self.assertEqual(removed, 1)
            self.assertEqual(manager.list_jobs(), [])
        finally:
            manager.shutdown(wait=True)

    def test_submit_rejects_invalid_url_synchronously(self):
        manager = JobManager(max_workers=1)
        try:
            with self.assertRaises(ValueError):
                manager.submit_job("url_invalida")
            self.assertEqual(manager.list_jobs(), [])
        finally:
            manager.shutdown(wait=True)


if __name__ == '__main__':
    unittest.main()
