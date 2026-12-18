"""
Pruebas unitarias y de integración para Fase 4 de Versa:
- Estudio FFmpeg Local (`versa.modules.media_converter`):
  parseo de tiempos, inspección `ffprobe`, compresión MP4, extracción MP3,
  conversión a GIF animado y recorte/conversión de video vía endpoints `/api/v1/media/*`.
"""
from pathlib import Path
import subprocess
import tempfile
import time
import unittest

from fastapi.testclient import TestClient

from downloader_app.core.system import find_ffmpeg
from versa.app import create_versa_app
from versa.config import VersaConfig
from versa.modules.media_converter.engine import format_duration_hms, parse_time_to_seconds


class TestMediaConverterModule(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.base = Path(self._tmp.name)
        self.temp_dir = self.base / "temp_workspace"
        self.dist_dir = self.base / "dist"
        self.dist_dir.mkdir(parents=True, exist_ok=True)
        (self.dist_dir / "index.html").write_text("<html><body>Versa</body></html>", encoding="utf-8")

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def _wait_job(self, client: TestClient, job_id: str) -> dict:
        for _ in range(120):
            job = client.get(f"/api/v1/jobs/{job_id}").json()["job"]
            if job["status"] in ("completed", "failed", "cancelled"):
                return job
            time.sleep(0.05)
        self.fail(f"La tarea {job_id} no finalizó a tiempo.")

    def test_time_parsing_and_formatting(self) -> None:
        self.assertIsNone(parse_time_to_seconds(""))
        self.assertEqual(parse_time_to_seconds("45.5"), 45.5)
        self.assertEqual(parse_time_to_seconds("1:30"), 90.0)
        self.assertEqual(parse_time_to_seconds("01:02:03"), 3723.0)
        self.assertEqual(format_duration_hms(65), "01:05")
        self.assertEqual(format_duration_hms(3661), "1:01:01")

        with self.assertRaises(ValueError):
            parse_time_to_seconds("-5")
        with self.assertRaises(ValueError):
            parse_time_to_seconds("abc")

    @unittest.skipUnless(find_ffmpeg() is not None, "Requiere FFmpeg instalado en el sistema")
    def test_media_converter_endpoints_with_real_ffmpeg(self) -> None:
        ffmpeg_bin = find_ffmpeg()
        assert ffmpeg_bin is not None

        sample_mp4 = self.base / "clip_test.mp4"
        subprocess.run(
            [
                ffmpeg_bin,
                "-y",
                "-f", "lavfi",
                "-i", "testsrc=duration=1.2:size=320x240:rate=15",
                "-f", "lavfi",
                "-i", "sine=frequency=440:duration=1.2",
                "-c:v", "libx264",
                "-pix_fmt", "yuv420p",
                "-c:a", "aac",
                "-shortest",
                str(sample_mp4),
            ],
            check=True,
            capture_output=True,
        )
        mp4_bytes = sample_mp4.read_bytes()

        cfg = VersaConfig(mode="local", temp_dir=self.temp_dir)
        app = create_versa_app(config=cfg, frontend_dist_dir=self.dist_dir)

        with TestClient(app) as client:
            # 1. Inspect local media
            insp = client.post(
                "/api/v1/media/inspect",
                files={"file": ("clip_test.mp4", mp4_bytes, "video/mp4")},
            )
            self.assertEqual(insp.status_code, 200)
            insp_json = insp.json()
            self.assertTrue(insp_json["has_video"])
            self.assertEqual(insp_json["width"], 320)
            self.assertEqual(insp_json["height"], 240)

            # 2. Compress MP4
            res_comp = client.post(
                "/api/v1/media/compress-video",
                files={"file": ("clip_test.mp4", mp4_bytes, "video/mp4")},
                data={"preset": "whatsapp"},
            )
            self.assertEqual(res_comp.status_code, 201)
            job_comp = self._wait_job(client, res_comp.json()["job"]["id"])
            self.assertEqual(job_comp["status"], "completed", job_comp.get("error_message"))
            self.assertIn("saved_percent", job_comp["metadata"])
            self.assertEqual(client.get(job_comp["download_url"]).status_code, 200)

            # 3. Extract MP3 audio with trim
            res_audio = client.post(
                "/api/v1/media/convert-audio",
                files={"file": ("clip_test.mp4", mp4_bytes, "video/mp4")},
                data={"audio_format": "mp3", "bitrate_kbps": "192", "trim_start": "0", "trim_end": "0.8"},
            )
            self.assertEqual(res_audio.status_code, 201)
            job_audio = self._wait_job(client, res_audio.json()["job"]["id"])
            self.assertEqual(job_audio["status"], "completed", job_audio.get("error_message"))
            self.assertTrue(job_audio["filename"].endswith(".mp3"))
            self.assertGreater(len(client.get(job_audio["download_url"]).content), 500)

            # 4. Video -> GIF
            res_gif = client.post(
                "/api/v1/media/to-gif",
                files={"file": ("clip_test.mp4", mp4_bytes, "video/mp4")},
                data={"fps": "10", "width": "240"},
            )
            self.assertEqual(res_gif.status_code, 201)
            job_gif = self._wait_job(client, res_gif.json()["job"]["id"])
            self.assertEqual(job_gif["status"], "completed", job_gif.get("error_message"))
            gif_bytes = client.get(job_gif["download_url"]).content
            self.assertTrue(gif_bytes.startswith(b"GIF8"))

            # 5. Convert / Mute Video container -> MKV
            res_conv = client.post(
                "/api/v1/media/convert-video",
                files={"file": ("clip_test.mp4", mp4_bytes, "video/mp4")},
                data={"target_format": "mkv", "mute_audio": "true"},
            )
            self.assertEqual(res_conv.status_code, 201)
            job_conv = self._wait_job(client, res_conv.json()["job"]["id"])
            self.assertEqual(job_conv["status"], "completed", job_conv.get("error_message"))
            self.assertTrue(job_conv["filename"].endswith(".mkv"))


if __name__ == "__main__":
    unittest.main()
