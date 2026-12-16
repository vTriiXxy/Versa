"""
Pruebas de integración de la API REST v1 y SSE (`downloader_app.web.app`).
Se ejecutan automáticamente cuando `fastapi` y `httpx` están instalados en el entorno.
"""
import importlib.util
import time
import unittest
from unittest.mock import patch

from downloader_app.config import AppConfig
from downloader_app.core.models import DownloadResult, VideoInfo
from downloader_app.services.job_manager import JobManager

_HAS_WEB_DEPS = (
    importlib.util.find_spec("fastapi") is not None
    and importlib.util.find_spec("httpx") is not None
)


@unittest.skipUnless(_HAS_WEB_DEPS, "Requiere instalar 'fastapi' y 'httpx' (pip install -r requirements.txt)")
class TestWebAPI(unittest.TestCase):

    def setUp(self):
        from fastapi.testclient import TestClient
        from downloader_app.web.app import create_app

        def fast_fake_download(url, options=None, on_progress=None, on_status=None, cancel_event=None):
            return DownloadResult(success=True, url=url, title="Video API", filename="video_api.mp4")

        self.manager = JobManager(max_workers=1, download_fn=fast_fake_download)
        app = create_app(config=AppConfig(), job_manager=self.manager)
        self.client = TestClient(app)

    def tearDown(self):
        self.client.close()
        self.manager.shutdown(wait=True)

    def test_index_health_and_catalog(self):
        idx = self.client.get("/")
        self.assertEqual(idx.status_code, 200)
        self.assertIn("YouTube Downloader", idx.text)

        health = self.client.get("/api/v1/health")
        self.assertEqual(health.status_code, 200)
        self.assertEqual(health.json()["status"], "ok")

        catalog = self.client.get("/api/v1/catalog")
        self.assertEqual(catalog.status_code, 200)
        self.assertIn("1080p", catalog.json()["video_qualities"])

    @patch("downloader_app.web.app.fetch_video_info")
    def test_info_endpoint(self, mock_info):
        mock_info.return_value = VideoInfo(
            title="Test API Info",
            uploader="Canal",
            duration=180,
            webpage_url="https://www.youtube.com/watch?v=api",
            available_heights=(1080, 720),
        )
        res = self.client.get("/api/v1/info", params={"url": "https://www.youtube.com/watch?v=api"})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()["duration_formatted"], "03:00")

    def test_jobs_lifecycle_and_sse_snapshot(self):
        bad = self.client.post("/api/v1/jobs", json={"url": "invalida"})
        self.assertEqual(bad.status_code, 400)

        created = self.client.post("/api/v1/jobs", json={
            "url": "https://www.youtube.com/watch?v=ok",
            "mode": "video",
            "video_quality": "720p",
        })
        self.assertEqual(created.status_code, 201)
        job_id = created.json()["job"]["id"]

        for _ in range(50):
            detail = self.client.get(f"/api/v1/jobs/{job_id}").json()["job"]
            if detail["status"] == "completed":
                break
            time.sleep(0.02)

        self.assertEqual(detail["status"], "completed")

        sse = self.client.get("/api/v1/events?once=true")
        self.assertEqual(sse.status_code, 200)
        self.assertIn("event: snapshot", sse.text)

        cleared = self.client.delete("/api/v1/jobs/finished")
        self.assertEqual(cleared.status_code, 200)
        self.assertEqual(cleared.json()["removed"], 1)


if __name__ == "__main__":
    unittest.main()
