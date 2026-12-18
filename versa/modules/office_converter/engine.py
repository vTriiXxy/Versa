"""
Motor híbrido multiplataforma para convertir documentos Office (`.docx`, `.xlsx`, `.pptx`,
`.doc`, `.xls`, `.ppt`, `.rtf`, `.odt`, `.ods`, `.odp`, `.csv`) a PDF:
- En Windows con Microsoft Office instalado: usa automatización COM nativa (máxima fidelidad).
- En Linux / Docker / equipos sin Office: usa LibreOffice `--headless`.
"""
import os
from pathlib import Path
import subprocess
import threading

from versa.shared.capabilities import detect_ms_office_apps, find_libreoffice

OFFICE_WORD_EXTS = frozenset({".docx", ".doc", ".rtf", ".odt"})
OFFICE_EXCEL_EXTS = frozenset({".xlsx", ".xls", ".ods", ".csv"})
OFFICE_PPT_EXTS = frozenset({".pptx", ".ppt", ".odp"})
ALL_OFFICE_EXTENSIONS = OFFICE_WORD_EXTS | OFFICE_EXCEL_EXTS | OFFICE_PPT_EXTS

_COM_LOCK = threading.Lock()

_POWERSHELL_COM_SCRIPT = r"""
$ErrorActionPreference = 'Stop'
$inPath = [System.IO.Path]::GetFullPath($env:VERSA_OFFICE_INPUT)
$outPath = [System.IO.Path]::GetFullPath($env:VERSA_OFFICE_OUTPUT)
$kind = $env:VERSA_OFFICE_KIND

if ($kind -eq 'word') {
    $app = $null
    $doc = $null
    try {
        $app = New-Object -ComObject Word.Application
        $app.Visible = $false
        $app.DisplayAlerts = 0
        $doc = $app.Documents.Open($inPath, $false, $true)
        $doc.SaveAs2([ref]$outPath, [ref]17)
    } finally {
        if ($doc -ne $null) { try { $doc.Close($false) } catch {} }
        if ($app -ne $null) { try { $app.Quit($false) } catch {} }
    }
} elseif ($kind -eq 'excel') {
    $app = $null
    $wb = $null
    try {
        $app = New-Object -ComObject Excel.Application
        $app.Visible = $false
        $app.DisplayAlerts = $false
        $app.ScreenUpdating = $false
        $wb = $app.Workbooks.Open($inPath, 0, $true)
        $wb.ExportAsFixedFormat(0, $outPath)
    } finally {
        if ($wb -ne $null) { try { $wb.Close($false) } catch {} }
        if ($app -ne $null) { try { $app.Quit() } catch {} }
    }
} elseif ($kind -eq 'powerpoint') {
    $app = $null
    $pres = $null
    try {
        $app = New-Object -ComObject PowerPoint.Application
        $pres = $app.Presentations.Open($inPath, -1, 0, 0)
        $pres.SaveAs($outPath, 32)
    } finally {
        if ($pres -ne $null) { try { $pres.Close() } catch {} }
        if ($app -ne $null) { try { $app.Quit() } catch {} }
    }
} else {
    throw "Tipo de documento Office no soportado: $kind"
}
"""


def _classify_office_kind(ext: str) -> str:
    low = ext.lower()
    if low in OFFICE_WORD_EXTS:
        return "word"
    if low in OFFICE_EXCEL_EXTS:
        return "excel"
    if low in OFFICE_PPT_EXTS:
        return "powerpoint"
    raise ValueError(f"Extensión de Office no soportada: '{ext}'.")


def _convert_with_windows_com(input_path: Path, output_pdf: Path, kind: str) -> Path:
    env = os.environ.copy()
    env["VERSA_OFFICE_INPUT"] = str(input_path.resolve())
    env["VERSA_OFFICE_OUTPUT"] = str(output_pdf.resolve())
    env["VERSA_OFFICE_KIND"] = kind

    with _COM_LOCK:
        proc = subprocess.run(
            [
                "powershell.exe",
                "-NoProfile",
                "-NonInteractive",
                "-ExecutionPolicy",
                "Bypass",
                "-Command",
                _POWERSHELL_COM_SCRIPT,
            ],
            env=env,
            capture_output=True,
            text=True,
            timeout=120,
        )

    if proc.returncode != 0 or not output_pdf.is_file():
        err_detail = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(
            f"Error al convertir '{input_path.name}' con Microsoft Office ({kind}): "
            f"{err_detail or 'no se generó el PDF de salida.'}"
        )
    return output_pdf


def _convert_with_libreoffice(input_path: Path, output_dir: Path, soffice_bin: str) -> Path:
    output_dir.mkdir(parents=True, exist_ok=True)
    user_profile = output_dir / ".lo_profile"
    user_profile.mkdir(parents=True, exist_ok=True)

    proc = subprocess.run(
        [
            soffice_bin,
            "--headless",
            "--norestore",
            f"-env:UserInstallation=file:///{user_profile.resolve().as_posix()}",
            "--convert-to",
            "pdf",
            "--outdir",
            str(output_dir.resolve()),
            str(input_path.resolve()),
        ],
        capture_output=True,
        text=True,
        timeout=120,
    )

    expected = output_dir / f"{input_path.stem}.pdf"
    if proc.returncode != 0 or not expected.is_file():
        err_detail = (proc.stderr or proc.stdout or "").strip()
        raise RuntimeError(
            f"Error al convertir '{input_path.name}' con LibreOffice: "
            f"{err_detail or 'no se generó el archivo PDF.'}"
        )
    return expected


def convert_office_file_to_pdf(input_path: Path, output_dir: Path) -> tuple[Path, str]:
    """
    Convierte un archivo Office a PDF retornando `(ruta_pdf, motor_usado)`.
    Usa Microsoft Office nativo si está disponible para ese tipo en Windows,
    o LibreOffice `--headless` como alternativa multiplataforma.
    """
    if not input_path.is_file():
        raise FileNotFoundError(f"El archivo '{input_path}' no existe.")

    output_dir.mkdir(parents=True, exist_ok=True)
    ext = input_path.suffix.lower()
    kind = _classify_office_kind(ext)
    output_pdf = output_dir / f"{input_path.stem}.pdf"

    ms_apps = detect_ms_office_apps()
    libreoffice_bin = find_libreoffice()

    # Para formatos OpenDocument (.odt/.ods/.odp), priorizar LibreOffice si está instalado
    if ext in (".odt", ".ods", ".odp") and libreoffice_bin is not None:
        return _convert_with_libreoffice(input_path, output_dir, libreoffice_bin), "libreoffice"

    if os.name == "nt" and ms_apps.get(kind):
        try:
            return _convert_with_windows_com(input_path, output_pdf, kind), f"ms_{kind}"
        except Exception:
            if libreoffice_bin is not None:
                return _convert_with_libreoffice(input_path, output_dir, libreoffice_bin), "libreoffice"
            raise

    if libreoffice_bin is not None:
        return _convert_with_libreoffice(input_path, output_dir, libreoffice_bin), "libreoffice"

    raise RuntimeError(
        "No se detectó Microsoft Office ni LibreOffice en este equipo para convertir "
        f"'{input_path.name}'. Instala LibreOffice o Microsoft Office para habilitar Office → PDF."
    )
