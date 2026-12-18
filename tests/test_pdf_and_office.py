"""
Pruebas unitarias e integración para Fase 3 de Versa:
- Suite PDF (`PyMuPDF` + `Pillow`): inspect, PDF→PNG/JPG, merge, split, imágenes→PDF y compress.
- Conversor Office → PDF (`MS Office` / `LibreOffice` + endpoints API `/api/v1/office/*`).
"""
import io
from pathlib import Path
import tempfile
import time
import unittest
import zipfile

from fastapi.testclient import TestClient
from PIL import Image
import pymupdf

from versa.app import create_versa_app
from versa.config import VersaConfig
from versa.modules.office_converter.engine import _classify_office_kind
from versa.modules.pdf_tools.engine import parse_page_ranges


def _make_sample_pdf_bytes(num_pages: int = 3, label: str = "Page") -> bytes:
    doc = pymupdf.open()
    try:
        for i in range(1, num_pages + 1):
            page = doc.new_page(width=400, height=500)
            page.insert_text((48, 72), f"{label} {i}", fontsize=18)
        return doc.tobytes()
    finally:
        doc.close()


def _make_sample_png_bytes(color: tuple[int, int, int, int] = (21, 184, 223, 180)) -> bytes:
    img = Image.new("RGBA", (120, 90), color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


class TestPdfAndOfficeModules(unittest.TestCase):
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
        for _ in range(80):
            job = client.get(f"/api/v1/jobs/{job_id}").json()["job"]
            if job["status"] in ("completed", "failed", "cancelled"):
                return job
            time.sleep(0.03)
        self.fail(f"La tarea {job_id} no terminó a tiempo.")

    def test_parse_page_ranges_validation(self) -> None:
        self.assertEqual(parse_page_ranges("", 4), [0, 1, 2, 3])
        self.assertEqual(parse_page_ranges("3, 1-2, 2", 5), [2, 0, 1])

        with self.assertRaises(ValueError):
            parse_page_ranges("1-6", 5)
        with self.assertRaises(ValueError):
            parse_page_ranges("4-2", 5)
        with self.assertRaises(ValueError):
            parse_page_ranges("abc", 5)

    def test_pdf_suite_endpoints_end_to_end(self) -> None:
        cfg = VersaConfig(mode="local", temp_dir=self.temp_dir)
        app = create_versa_app(config=cfg, frontend_dist_dir=self.dist_dir)

        pdf_3p = _make_sample_pdf_bytes(3, "DocA")
        pdf_2p = _make_sample_pdf_bytes(2, "DocB")
        png_bytes = _make_sample_png_bytes()

        with TestClient(app) as client:
            # 1. Inspect PDF
            insp = client.post(
                "/api/v1/pdf/inspect",
                files={"file": ("muestra.pdf", pdf_3p, "application/pdf")},
            )
            self.assertEqual(insp.status_code, 200)
            self.assertEqual(insp.json()["page_count"], 3)

            # 2. PDF -> PNG (rango 1 página -> entrega PNG directo)
            res_single_png = client.post(
                "/api/v1/pdf/to-images",
                files={"file": ("muestra.pdf", pdf_3p, "application/pdf")},
                data={"image_format": "png", "dpi": "100", "page_range": "2"},
            )
            self.assertEqual(res_single_png.status_code, 201)
            job_png = self._wait_job(client, res_single_png.json()["job"]["id"])
            self.assertEqual(job_png["status"], "completed")
            self.assertTrue(job_png["filename"].endswith(".png"))
            dl_png = client.get(job_png["download_url"])
            self.assertEqual(dl_png.status_code, 200)
            self.assertTrue(dl_png.content.startswith(b"\x89PNG"))

            # 3. PDF -> JPG (todas las páginas -> entrega ZIP con 3 JPGs)
            res_zip_jpg = client.post(
                "/api/v1/pdf/to-images",
                files={"file": ("muestra.pdf", pdf_3p, "application/pdf")},
                data={"image_format": "jpeg", "dpi": "72", "quality": "85"},
            )
            self.assertEqual(res_zip_jpg.status_code, 201)
            job_jpg = self._wait_job(client, res_zip_jpg.json()["job"]["id"])
            self.assertEqual(job_jpg["status"], "completed")
            self.assertTrue(job_jpg["filename"].endswith(".zip"))
            dl_zip = client.get(job_jpg["download_url"])
            with zipfile.ZipFile(io.BytesIO(dl_zip.content)) as zf:
                self.assertEqual(len(zf.namelist()), 3)
                self.assertTrue(all(name.endswith(".jpg") for name in zf.namelist()))

            # 4. Merge 2 PDFs -> 5 páginas
            res_merge = client.post(
                "/api/v1/pdf/merge",
                files=[
                    ("files", ("a.pdf", pdf_3p, "application/pdf")),
                    ("files", ("b.pdf", pdf_2p, "application/pdf")),
                ],
                data={"output_name": "unido_test"},
            )
            self.assertEqual(res_merge.status_code, 201)
            job_merge = self._wait_job(client, res_merge.json()["job"]["id"])
            self.assertEqual(job_merge["status"], "completed")
            merged_bytes = client.get(job_merge["download_url"]).content
            with pymupdf.open(stream=merged_bytes, filetype="pdf") as merged_doc:
                self.assertEqual(merged_doc.page_count, 5)

            # 5. Split PDF (split_all cada 2 páginas sobre 3 páginas -> ZIP de 2 PDFs)
            res_split = client.post(
                "/api/v1/pdf/split",
                files={"file": ("muestra.pdf", pdf_3p, "application/pdf")},
                data={"mode": "split_all", "chunk_size": "2"},
            )
            self.assertEqual(res_split.status_code, 201)
            job_split = self._wait_job(client, res_split.json()["job"]["id"])
            self.assertEqual(job_split["status"], "completed")
            split_zip = client.get(job_split["download_url"]).content
            with zipfile.ZipFile(io.BytesIO(split_zip)) as zf:
                self.assertEqual(len(zf.namelist()), 2)

            # 6. Images -> PDF (2 imágenes PNG RGBA -> PDF de 2 páginas)
            res_img_pdf = client.post(
                "/api/v1/pdf/from-images",
                files=[
                    ("files", ("img1.png", png_bytes, "image/png")),
                    ("files", ("img2.png", png_bytes, "image/png")),
                ],
                data={"page_size": "a4", "output_name": "album"},
            )
            self.assertEqual(res_img_pdf.status_code, 201)
            job_img_pdf = self._wait_job(client, res_img_pdf.json()["job"]["id"])
            self.assertEqual(job_img_pdf["status"], "completed")
            album_bytes = client.get(job_img_pdf["download_url"]).content
            with pymupdf.open(stream=album_bytes, filetype="pdf") as album_doc:
                self.assertEqual(album_doc.page_count, 2)

            # 7. Compress PDF
            res_comp = client.post(
                "/api/v1/pdf/compress",
                files={"file": ("muestra.pdf", pdf_3p, "application/pdf")},
                data={"level": "balanced"},
            )
            self.assertEqual(res_comp.status_code, 201)
            job_comp = self._wait_job(client, res_comp.json()["job"]["id"])
            self.assertEqual(job_comp["status"], "completed")
            self.assertIn("saved_percent", job_comp["metadata"])

    def test_office_converter_endpoints_and_classification(self) -> None:
        self.assertEqual(_classify_office_kind(".docx"), "word")
        self.assertEqual(_classify_office_kind(".xlsx"), "excel")
        self.assertEqual(_classify_office_kind(".pptx"), "powerpoint")
        with self.assertRaises(ValueError):
            _classify_office_kind(".exe")

        def fake_office_convert(in_path: Path, out_dir: Path) -> tuple[Path, str]:
            out_dir.mkdir(parents=True, exist_ok=True)
            pdf_out = out_dir / f"{in_path.stem}.pdf"
            pdf_out.write_bytes(_make_sample_pdf_bytes(1, in_path.stem))
            return pdf_out, "mock_office"

        cfg = VersaConfig(mode="server", temp_dir=self.temp_dir)
        app = create_versa_app(
            config=cfg,
            office_convert_fn=fake_office_convert,
            frontend_dist_dir=self.dist_dir,
        )

        with TestClient(app) as client:
            fmts = client.get("/api/v1/office/formats")
            self.assertEqual(fmts.status_code, 200)
            self.assertIn(".docx", fmts.json()["extensions"])

            bad = client.post(
                "/api/v1/office/to-pdf",
                files=[("files", ("script.exe", b"MZ", "application/octet-stream"))],
            )
            self.assertEqual(bad.status_code, 400)

            res_one = client.post(
                "/api/v1/office/to-pdf",
                files=[("files", ("informe.docx", b"PK\x03\x04dummy", "application/octet-stream"))],
            )
            self.assertEqual(res_one.status_code, 201)
            job_one = self._wait_job(client, res_one.json()["job"]["id"])
            self.assertEqual(job_one["status"], "completed")
            self.assertTrue(job_one["filename"].endswith(".pdf"))

            res_batch = client.post(
                "/api/v1/office/to-pdf",
                files=[
                    ("files", ("doc1.docx", b"dummy1", "application/octet-stream")),
                    ("files", ("hoja.xlsx", b"dummy2", "application/octet-stream")),
                ],
            )
            self.assertEqual(res_batch.status_code, 201)
            job_batch = self._wait_job(client, res_batch.json()["job"]["id"])
            self.assertEqual(job_batch["status"], "completed")
            self.assertTrue(job_batch["filename"].endswith(".zip"))
            zip_bytes = client.get(job_batch["download_url"]).content
            with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
                self.assertEqual(len(zf.namelist()), 2)


if __name__ == "__main__":
    unittest.main()
