"""
===================================================================================================================
⚡ Versa — Daily Utility Suite (Lanzador Unificado)
Inicia el servidor FastAPI + la interfaz SPA en React desde un único comando (`python start.py`).
Si `frontend/dist` no existe aún (por ejemplo tras `git clone`), compila automáticamente el frontend si Node.js está disponible.

© 2025 - 2026 Cristopher Macaya (vTriiXxy) | Licencia MIT
===================================================================================================================
"""
import argparse
from dataclasses import replace
import os
from pathlib import Path
import shutil
import subprocess
import sys
import threading
import webbrowser

import uvicorn

from versa import APP_NAME, APP_TAGLINE, __version__
from versa.app import create_versa_app
from versa.config import VersaConfig

REPO_ROOT = Path(__file__).resolve().parent
FRONTEND_DIR = REPO_ROOT / "frontend"
FRONTEND_DIST_INDEX = FRONTEND_DIR / "dist" / "index.html"


def _resolve_npm_binary() -> str | None:
    candidates = ("npm.cmd", "npm") if os.name == "nt" else ("npm",)
    for binary in candidates:
        found = shutil.which(binary)
        if found:
            return found
    return None


def ensure_frontend_built(force_rebuild: bool = False) -> bool:
    """Verifica que el bundle de producción de React exista; si falta o se pide rebuild, lo compila."""
    if FRONTEND_DIST_INDEX.is_file() and not force_rebuild:
        return True

    if not (FRONTEND_DIR / "package.json").is_file():
        return False

    npm_bin = _resolve_npm_binary()
    if npm_bin is None:
        print("[!] Aviso: Node.js / npm no detectado para compilar `frontend/`.")
        return FRONTEND_DIST_INDEX.is_file()

    if not (FRONTEND_DIR / "node_modules").is_dir():
        print("[*] Instalando dependencias del frontend React por primera vez...")
        subprocess.run([npm_bin, "install"], cwd=str(FRONTEND_DIR), check=True)

    print("[*] Compilando interfaz SPA de Versa (Vite + React)...")
    subprocess.run([npm_bin, "run", "build"], cwd=str(FRONTEND_DIR), check=True)
    return FRONTEND_DIST_INDEX.is_file()


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=f"{APP_NAME} ({APP_TAGLINE}) — Lanzador unificado Local / Servidor."
    )
    parser.add_argument(
        "--mode",
        choices=("local", "server"),
        default=None,
        help="Modo de ejecución: 'local' (PC personal) o 'server' (servidor casero / VPS).",
    )
    parser.add_argument("--host", default=None, help="Host de escucha HTTP (ej. 127.0.0.1 o 0.0.0.0).")
    parser.add_argument("--port", type=int, default=None, help="Puerto HTTP (por defecto 8000).")
    parser.add_argument("--pin", default=None, help="PIN opcional para bloquear el acceso web.")
    parser.add_argument(
        "--no-browser",
        action="store_true",
        help="No abrir el navegador automáticamente al iniciar en modo local.",
    )
    parser.add_argument(
        "--rebuild-ui",
        action="store_true",
        help="Forzar recompilación de la interfaz React antes de levantar el servidor.",
    )
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    cfg = VersaConfig.from_env()

    if args.mode:
        default_host = "0.0.0.0" if args.mode == "server" else "127.0.0.1"
        cfg = replace(cfg, mode=args.mode, host=args.host or default_host)
    if args.host:
        cfg = replace(cfg, host=args.host)
    if args.port:
        cfg = replace(cfg, port=max(1, min(65535, args.port)))
    if args.pin is not None:
        cfg = replace(cfg, pin=args.pin.strip() or None)

    ensure_frontend_built(force_rebuild=args.rebuild_ui)

    browser_host = "127.0.0.1" if cfg.host in ("0.0.0.0", "::") else cfg.host
    url = f"http://{browser_host}:{cfg.port}"

    print("=" * 74)
    print(f"⚡ {APP_NAME} v{__version__} — {APP_TAGLINE}")
    print(f"   Modo activo   : {cfg.mode.upper()}" + (" (Protegido con PIN)" if cfg.auth_enabled else ""))
    print(f"   Panel Web     : {url}")
    print(f"   API OpenAPI   : {url}/docs")
    print("=" * 74)

    if cfg.mode == "local" and not args.no_browser:
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()

    app = create_versa_app(config=cfg)
    uvicorn.run(app, host=cfg.host, port=cfg.port, log_level="info")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
