"""
Pruebas unitarias y de integración para el núcleo modular de Versa:
- Configuración Local vs Servidor (`VersaConfig`)
- Almacenamiento temporal y limpieza TTL (`TempStorageManager`)
- Protección opcional por PIN (`PinGuard` + `/api/v1/auth/*`)
- Gestor universal multi-herramienta + SSE (`VersaJobManager`)
- Módulo Media Downloader en modo `local` y modo `server`
"""
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from downloader_app.core.models import DownloadResult, ProgressEvent
from versa.app import create_versa_app
from versa.config import VersaConfig
from versa.shared.temp_storage import TempStorageManager


class TestVersaHub(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.base_path = Path(self._tmp.name)
        self.out_dir = self.base_path / "downloads"
        self.temp_dir = self.base_path / "temp_workspace"
        self.dist_dir = self.base_path / "dist"
        self.out_dir.mkdir(parents=True, exist_ok=True)
        self.dist_dir.mkdir(parents=True, exist_ok=True)
        (self.dist_dir / "index.html").write_text("<html><body>Versa SPA</body></html>", encoding="utf-8")

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_versa_config_env_modes(self) -> None:
        with patch.dict(
            os.environ,
            {
                "VERSA_MODE": "server",
                "VERSA_PIN": "9876",
                "VERSA_PORT": "9090",
                "VERSA_TEMP_TTL_MINUTES": "30",
                "VERSA_CONCURRENT_FRAGMENTS": "8",
                "VERSA_FORCE_IPV4": "1",
            },
            clear=False,
        ):
            cfg = VersaConfig.from_env()
            self.assertEqual(cfg.mode, "server")
            self.assertEqual(cfg.host, "0.0.0.0")
            self.assertEqual(cfg.port, 9090)
            self.assertTrue(cfg.auth_enabled)
            self.assertEqual(cfg.temp_ttl_minutes, 30)
            self.assertEqual(cfg.concurrent_fragments, 8)
            self.assertTrue(cfg.force_ipv4)

    def test_temp_storage_ttl_respects_persistence_flag(self) -> None:
        storage = TempStorageManager(base_dir=self.temp_dir, ttl_minutes=1)
        storage._ttl_seconds = 1  # Acelerar expiración para el test

        ws = storage.create_job_workspace("jobtemp1")
        ephemeral_file = ws / "converted.pdf"
        ephemeral_file.write_bytes(b"%PDF-1.4 dummy")

        permanent_file = self.out_dir / "saved_video.mp4"
        permanent_file.write_bytes(b"MP4DATA")

        m_temp = storage.register_file(
            ephemeral_file,
            persist_on_disk=False,
            cleanup_dir=ws,
        )
        m_perm = storage.register_file(
            permanent_file,
            persist_on_disk=True,
        )

        self.assertIsNotNone(storage.get_file(m_temp.id))
        self.assertIsNotNone(storage.get_file(m_perm.id))

        time.sleep(1.15)
        purged = storage.cleanup_expired()
        self.assertEqual(purged, 2)
        self.assertFalse(ephemeral_file.exists(), "El archivo efímero debe borrarse al expirar TTL")
        self.assertTrue(permanent_file.exists(), "El archivo local permanente NO debe borrarse")

    def test_pin_guard_blocks_and_unlocks_in_server_mode(self) -> None:
        cfg = VersaConfig(
            mode="server",
            pin="2468",
            output_dir=self.out_dir,
            temp_dir=self.temp_dir,
        )
        app = create_versa_app(config=cfg, frontend_dist_dir=self.dist_dir)

        with TestClient(app) as client:
            # SPA index y /health siguen públicos para cargar la pantalla de PIN
            res_spa = client.get("/")
            self.assertEqual(res_spa.status_code, 200)
            self.assertIn("Versa SPA", res_spa.text)

            res_status = client.get("/api/v1/auth/status")
            self.assertEqual(res_status.status_code, 200)
            self.assertTrue(res_status.json()["auth_required"])
            self.assertFalse(res_status.json()["authenticated"])

            # Endpoints protegidos devuelven 401 antes de desbloquear
            self.assertEqual(client.get("/api/v1/system/capabilities").status_code, 401)
            self.assertEqual(client.get("/api/v1/jobs").status_code, 401)

            # PIN incorrecto -> 401
            bad = client.post("/api/v1/auth/unlock", json={"pin": "0000"})
            self.assertEqual(bad.status_code, 401)

            # PIN correcto -> 200 + token + cookie
            ok = client.post("/api/v1/auth/unlock", json={"pin": "2468"})
            self.assertEqual(ok.status_code, 200)
            token = ok.json()["token"]
            self.assertTrue(len(token) > 16)

            # Ahora capabilities responde y oculta rutas del SO en modo server
            caps = client.get("/api/v1/system/capabilities")
            self.assertEqual(caps.status_code, 200)
            caps_body = caps.json()
            self.assertEqual(caps_body["mode"], "server")
            self.assertFalse(caps_body["allow_open_folder"])
            self.assertIsNone(caps_body["directories"]["downloads_dir"])

            # Abrir carpeta en modo server debe rechazarse con 403
            forbidden_folder = client.post("/api/v1/system/open-folder", json={"target": "video"})
            self.assertEqual(forbidden_folder.status_code, 403)

    def test_downloader_module_end_to_end_and_file_delivery(self) -> None:
        def fake_download(url, options, on_progress=None, on_status=None, cancel_event=None):
            target = Path(options.output_dir)
            target.mkdir(parents=True, exist_ok=True)
            ext = options.audio_format if options.mode == "audio" else "mp4"
            out_file = target / f"Demo Versa.{ext}"
            out_file.write_bytes(b"VERSA_MEDIA_STREAM_BYTES")
            if on_status:
                on_status("Descargando prueba en Versa...")
            if on_progress:
                on_progress(
                    ProgressEvent(
                        status="downloading",
                        filename=str(out_file),
                        downloaded_bytes=24,
                        total_bytes=24,
                        percent=100.0,
                        title="Demo Versa",
                    )
                )
            return DownloadResult(
                success=True,
                url=url,
                output_dir=target,
                title="Demo Versa",
                filename=str(out_file),
            )

        cfg = VersaConfig(
            mode="server",
            pin=None,
            output_dir=self.out_dir,
            temp_dir=self.temp_dir,
        )
        app = create_versa_app(
            config=cfg,
            download_fn=fake_download,
            frontend_dist_dir=self.dist_dir,
        )

        with TestClient(app) as client:
            cat = client.get("/api/v1/downloader/catalog")
            self.assertEqual(cat.status_code, 200)
            self.assertIn("2160p", cat.json()["video_qualities"])

            created = client.post(
                "/api/v1/downloader/jobs",
                json={
                    "url": "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
                    "mode": "audio",
                    "audio_format": "mp3",
                    "audio_quality": "320",
                },
            )
            self.assertEqual(created.status_code, 201)
            job_id = created.json()["job"]["id"]

            # Esperar finalización del worker
            final_job = None
            for _ in range(30):
                detail = client.get(f"/api/v1/jobs/{job_id}").json()["job"]
                if detail["status"] == "completed":
                    final_job = detail
                    break
                time.sleep(0.05)

            self.assertIsNotNone(final_job)
            assert final_job is not None
            self.assertEqual(final_job["tool_id"], "downloader")
            self.assertIsNotNone(final_job["download_url"])

            # Verificar descarga directa del archivo resultante por HTTP
            dl_res = client.get(final_job["download_url"])
            self.assertEqual(dl_res.status_code, 200)
            self.assertEqual(dl_res.content, b"VERSA_MEDIA_STREAM_BYTES")

            # Verificar snapshot SSE global
            sse_res = client.get("/api/v1/events?once=true")
            self.assertEqual(sse_res.status_code, 200)
            self.assertIn("event: snapshot", sse_res.text)

    def test_real_brand_assets_and_production_spa_serving(self) -> None:
        app = create_versa_app(config=VersaConfig(mode="local", output_dir=self.out_dir, temp_dir=self.temp_dir))
        with TestClient(app) as client:
            banner = client.get("/brand/versa-banner.svg")
            self.assertEqual(banner.status_code, 200)
            self.assertIn("<svg", banner.text)

            icon = client.get("/versa-icon.svg")
            self.assertEqual(icon.status_code, 200)
            self.assertIn("<svg", icon.text)

            root = client.get("/")
            self.assertEqual(root.status_code, 200)
            self.assertIn("Versa • Daily Utility Suite", root.text)


if __name__ == "__main__":
    unittest.main()
