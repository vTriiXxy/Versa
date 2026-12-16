"""
Interfaz de línea de comandos (CLI), menú interactivo en consola y lanzador del servidor web local.
"""
import argparse
from dataclasses import replace
import os
from pathlib import Path
import threading
import webbrowser
from tqdm import tqdm

from downloader_app import __version__
from downloader_app.config import AppConfig
from downloader_app.core import (
    AUDIO_FORMATS,
    AUDIO_QUALITIES,
    DEFAULT_AUDIO_FORMAT,
    DEFAULT_AUDIO_QUALITY,
    DEFAULT_COOKIE_BROWSER,
    DEFAULT_VIDEO_QUALITY,
    SUPPORTED_BROWSERS,
    VALID_MODES,
    VIDEO_QUALITIES,
    DownloadOptions,
    build_ydl_opts as _core_build_ydl_opts,
    download_media,
    fetch_video_info,
    find_ffmpeg,
    get_download_path,
    get_system_downloads_dir,
    validate_audio_format,
    validate_audio_quality,
    validate_url,
    validate_video_quality,
)

progress_bars: dict[str, tqdm] = {}

VIDEO_MENU_OPTIONS = {
    '': 'best',
    '1': 'best',
    '2': '2160p',
    '3': '1440p',
    '4': '1080p',
    '5': '720p',
    '6': '480p',
    '7': '360p',
}

AUDIO_MENU_PROFILES = {
    '': ('mp3', '192'),
    '1': ('mp3', '320'),
    '2': ('mp3', '192'),
    '3': ('mp3', '128'),
    '4': ('m4a', '256'),
    '5': ('opus', '192'),
    '6': ('wav', '192'),
}


def _cleanup_progress_bars() -> None:
    """Cierra y limpia cualquier barra de progreso tqdm activa."""
    for pbar in list(progress_bars.values()):
        try:
            pbar.close()
        except Exception:
            pass
    progress_bars.clear()


def progress_hook(d: dict) -> None:
    """Hook de consola para crear, actualizar y cerrar barras de progreso con tqdm."""
    file_key = os.path.basename(d.get('filename') or 'unknown_file')
    status = d.get('status')

    if status == 'downloading':
        total_bytes = d.get('total_bytes') or d.get('total_bytes_estimate')
        downloaded_bytes = d.get('downloaded_bytes')

        if file_key not in progress_bars:
            bar_total = total_bytes if total_bytes and total_bytes > 0 else None
            bar_format = '{l_bar}{bar:30}{r_bar}' if bar_total else '{desc}: {n_fmt} [{elapsed}, {rate_fmt}]'
            progress_bars[file_key] = tqdm(
                total=bar_total,
                unit='B',
                unit_scale=True,
                desc=file_key,
                colour='green',
                bar_format=bar_format,
            )

        pbar = progress_bars.get(file_key)
        if pbar is not None and isinstance(downloaded_bytes, (int, float)) and downloaded_bytes >= 0:
            if pbar.total is not None and downloaded_bytes > pbar.total:
                pbar.total = downloaded_bytes
            delta = downloaded_bytes - pbar.n
            if delta > 0:
                pbar.update(delta)

    elif status == 'finished':
        pbar = progress_bars.pop(file_key, None)
        if pbar is not None:
            if pbar.total is not None:
                remaining = pbar.total - pbar.n
                if remaining > 0:
                    pbar.update(remaining)
            pbar.close()

    elif status == 'error':
        pbar = progress_bars.pop(file_key, None)
        if pbar is not None:
            pbar.close()


def build_ydl_opts(
    mode: str,
    download_path: Path | str,
    cookie_browser: str = DEFAULT_COOKIE_BROWSER,
    allow_playlist: bool = False,
    video_quality: str = DEFAULT_VIDEO_QUALITY,
    audio_quality: str = DEFAULT_AUDIO_QUALITY,
    audio_format: str = DEFAULT_AUDIO_FORMAT,
    embed_metadata: bool = True,
    embed_thumbnail: bool = True,
) -> dict:
    """Construye opciones de yt-dlp conectando el progress_hook de consola."""
    return _core_build_ydl_opts(
        mode,
        download_path,
        cookie_browser=cookie_browser,
        allow_playlist=allow_playlist,
        video_quality=video_quality,
        audio_quality=audio_quality,
        audio_format=audio_format,
        embed_metadata=embed_metadata,
        embed_thumbnail=embed_thumbnail,
        progress_hooks=[progress_hook],
    )


def check_ffmpeg(verbose: bool = True) -> bool:
    """Verifica si FFmpeg está disponible y muestra una advertencia en consola si falta."""
    ffmpeg_exists = find_ffmpeg() is not None
    if not ffmpeg_exists and verbose:
        print("\n[!] ADVERTENCIA: No se encontró 'ffmpeg' en el sistema.")
        print("    FFmpeg es necesario para unir pistas de video, convertir audio e incrustar metadatos.")
        print("    En Windows puedes instalarlo con: winget install Gyan.FFmpeg\n")
    return ffmpeg_exists


def setup_download_directories(base_dir: Path | str | None = None) -> bool:
    """Verifica si las carpetas de descarga existen y, si no, las crea."""
    if base_dir is not None:
        target = Path(base_dir).expanduser()
        print(f"Verificando directorio de descarga ('{target}')...")
        try:
            os.makedirs(target, exist_ok=True)
            print("Directorio listo.")
            return True
        except OSError as e:
            print(f"Error al crear directorio: {e}")
            return False

    video_dir = get_download_path('video')
    audio_dir = get_download_path('audio')
    print(f"Verificando directorios de descarga en '{video_dir.parent}'...")
    try:
        os.makedirs(video_dir, exist_ok=True)
        os.makedirs(audio_dir, exist_ok=True)
        print("Directorios listos.")
        return True
    except OSError as e:
        print(f"Error al crear directorios: {e}")
        return False


def start_download(
    url: str,
    mode: str,
    output_dir: Path | str | None = None,
    cookie_browser: str = DEFAULT_COOKIE_BROWSER,
    allow_playlist: bool = False,
    video_quality: str = DEFAULT_VIDEO_QUALITY,
    audio_quality: str = DEFAULT_AUDIO_QUALITY,
    audio_format: str = DEFAULT_AUDIO_FORMAT,
    embed_metadata: bool = True,
    embed_thumbnail: bool = True,
) -> bool:
    """Ejecuta una descarga desde consola mostrando mensajes y barra de progreso tqdm."""
    options = DownloadOptions(
        mode=mode,
        output_dir=output_dir,
        video_quality=video_quality,
        audio_quality=audio_quality,
        audio_format=audio_format,
        embed_metadata=embed_metadata,
        embed_thumbnail=embed_thumbnail,
        cookie_browser=cookie_browser,
        allow_playlist=allow_playlist,
    )

    def _on_console_status(message: str):
        if progress_bars:
            _cleanup_progress_bars()
        print(f"\n{message}" if message.startswith(("Preparando", "Aviso:", "---", "[!]", "Error")) else message)

    try:
        result = download_media(
            url,
            options=options,
            on_status=_on_console_status,
            raw_progress_hook=progress_hook,
        )
        return result.success
    finally:
        _cleanup_progress_bars()


def show_url_info(url: str, cookie_browser: str = DEFAULT_COOKIE_BROWSER) -> bool:
    """Consulta e imprime en consola los metadatos de un video o playlist sin descargarlo."""
    print("\nConsultando información del enlace...")
    try:
        info = fetch_video_info(url, cookie_browser=cookie_browser)
    except (ValueError, RuntimeError) as e:
        print(f"\n{e}")
        return False

    print("\n" + "-" * 80)
    print(f"Título      : {info.title}")
    print(f"Canal/Autor : {info.uploader}")
    if info.is_playlist:
        count_txt = str(info.playlist_count) if info.playlist_count is not None else "Desconocido"
        print(f"Tipo        : Playlist ({count_txt} elementos)")
    else:
        print(f"Duración    : {info.duration_formatted}")
        if info.available_heights:
            heights_str = ", ".join(f"{h}p" for h in info.available_heights)
            print(f"Calidades   : {heights_str}")
    print(f"URL         : {info.webpage_url}")
    print("-" * 80)
    return True


def launch_web_server(
    host: str | None = None,
    port: int | None = None,
    output_dir: str | None = None,
    cookie_browser: str | None = None,
    open_browser: bool = True,
) -> int:
    """Inicia el servidor FastAPI + Uvicorn para la interfaz web local y la API REST."""
    try:
        import uvicorn
        from downloader_app.web.app import create_app
    except ImportError:
        print("\n[!] Faltan las dependencias del servidor web ('fastapi' y 'uvicorn').")
        print("    Instálalas ejecutando en tu terminal:")
        print("    pip install -r requirements.txt\n")
        return 1

    base_cfg = AppConfig.from_env()
    cfg = replace(
        base_cfg,
        host=host or base_cfg.host,
        port=port or base_cfg.port,
        output_dir=Path(output_dir).expanduser() if output_dir else base_cfg.output_dir,
        cookie_browser=cookie_browser or base_cfg.cookie_browser,
    )

    browser_host = "127.0.0.1" if cfg.host in ("0.0.0.0", "::") else cfg.host
    app_url = f"http://{browser_host}:{cfg.port}"
    print("\n" + "=" * 90)
    print(f"🌐 Iniciando Downloader Web Server v{__version__}")
    print(f"   • Panel Web Local : {app_url}")
    print(f"   • API OpenAPI Docs: {app_url}/docs")
    print("   Presiona Ctrl+C para detener el servidor.")
    print("=" * 90 + "\n")

    if open_browser:
        threading.Timer(1.0, lambda: webbrowser.open(app_url)).start()

    fastapi_app = create_app(config=cfg)
    uvicorn.run(fastapi_app, host=cfg.host, port=cfg.port, log_level="info")
    return 0


def show_menu(base_dir=None) -> str:
    """Muestra el menú principal y retorna la elección del usuario."""
    target_root = Path(base_dir).expanduser() if base_dir is not None else get_system_downloads_dir()
    print("\n" + "=" * 147)
    print(f"Downloader v{__version__} • © 2025 - 2026 Cristopher Macaya (vTriiXxy) | Licencia MIT")
    print(f"Carpeta base de descargas: {target_root}")
    print("=" * 147)
    print("¿Qué te gustaría hacer?")
    print("[1] Descargar Video (MP4)")
    print("[2] Descargar solo Audio (MP3 / M4A / OPUS / WAV)")
    print("[3] Ver información de un enlace (sin descargar)")
    print("[w] Abrir Interfaz Web Local (FastAPI)")
    print("[i] Ver Instrucciones de Nuevo")
    print("[q] Salir del programa")
    return input("Elige una opción: ").strip().lower()


def prompt_video_quality() -> str:
    """Solicita la resolución máxima deseada para video MP4."""
    print("\nCalidad de Video (MP4):")
    print("[1] Máxima disponible (por defecto - Enter)")
    print("[2] 2160p (4K)")
    print("[3] 1440p (2K)")
    print("[4] 1080p (Full HD)")
    print("[5] 720p  (HD)")
    print("[6] 480p  (SD)")
    print("[7] 360p  (Ligero)")
    choice = input("Elige calidad [Enter = 1]: ").strip().lower()
    if choice in VIDEO_MENU_OPTIONS:
        return VIDEO_MENU_OPTIONS[choice]
    if choice in VIDEO_QUALITIES:
        return choice
    print("Opción no reconocida; se usará la máxima calidad disponible.")
    return DEFAULT_VIDEO_QUALITY


def prompt_audio_preferences() -> tuple[str, str]:
    """Solicita el perfil de formato y calidad de audio."""
    print("\nFormato y calidad de Audio (incrusta metadatos y carátula cuando aplica):")
    print("[1] MP3  • 320 kbps (Alta calidad)")
    print("[2] MP3  • 192 kbps (Estándar - por defecto / Enter)")
    print("[3] MP3  • 128 kbps (Ligero)")
    print("[4] M4A  • 256 kbps (AAC con carátula)")
    print("[5] OPUS • 192 kbps (Alta eficiencia)")
    print("[6] WAV  • Sin pérdida (PCM)")
    choice = input("Elige perfil de audio [Enter = 2]: ").strip().lower()
    if choice in AUDIO_MENU_PROFILES:
        return AUDIO_MENU_PROFILES[choice]
    print("Opción no reconocida; se usará MP3 a 192 kbps.")
    return DEFAULT_AUDIO_FORMAT, DEFAULT_AUDIO_QUALITY


def clear_screen() -> None:
    """Limpia la pantalla de la consola, compatible con Windows, Mac y Linux."""
    os.system('cls' if os.name == 'nt' else 'clear')


INSTRUCTIONS_TEXT = f"""--- Descargador de Videos de YouTube (v{__version__}) ---
© 2025 - 2026 Cristopher Macaya (vTriiXxy)
Diseñado & Creado con ❤️ | Protegido bajo Licencia MIT (LICENSE)
===================================================================================================================
¡Bienvenido! Puedes usar este proyecto tanto desde consola como en su Interfaz Web Local (--web).

Dependencias principales:
* "yt-dlp" & "tqdm": Motor de descarga y barras de progreso en consola.
* "fastapi" & "uvicorn": Servidor API REST + Interfaz Web Local.
* "FFmpeg": Unión de pistas MP4, conversión de audio y metadatos/carátulas.

Instalación rápida:
   pip install -r requirements.txt
   winget install Gyan.FFmpeg

Para abrir directamente el panel web local:
   python downloader.py --web
==================================================================================================================="""


def show_instructions(pause: bool = True) -> None:
    """Muestra el mensaje de bienvenida y las instrucciones de instalación."""
    clear_screen()
    print(INSTRUCTIONS_TEXT)
    if pause:
        input("\nPresiona Enter para volver al menú principal...")


def parse_args(argv=None):
    """Analiza los argumentos de línea de comandos."""
    parser = argparse.ArgumentParser(
        description="Descargador de YouTube modular (CLI + Servicio Web Local FastAPI).",
    )
    parser.add_argument(
        'url',
        nargs='?',
        help="URL directa a procesar en CLI (si se omite y no se usa --web, inicia el menú interactivo).",
    )
    parser.add_argument(
        '-w', '--web',
        action='store_true',
        help="Inicia el servidor de la Interfaz Web Local y API REST (FastAPI + Uvicorn).",
    )
    parser.add_argument(
        '--host',
        default=None,
        help="Host para el servidor web (default: 127.0.0.1 o DOWNLOADER_HOST).",
    )
    parser.add_argument(
        '-p', '--port',
        type=int,
        default=None,
        help="Puerto para el servidor web (default: 8000 o DOWNLOADER_PORT).",
    )
    parser.add_argument(
        '--no-browser',
        action='store_true',
        help="No abrir automáticamente el navegador al iniciar con --web.",
    )
    parser.add_argument(
        '-m', '--mode',
        choices=VALID_MODES,
        default='video',
        help="Modo de descarga para ejecución directa por CLI (default: video).",
    )
    parser.add_argument(
        '-q', '--quality',
        default=None,
        help=(
            f"Calidad: para video ({', '.join(VIDEO_QUALITIES)}; default: {DEFAULT_VIDEO_QUALITY}) "
            f"o para audio en kbps ({', '.join(AUDIO_QUALITIES)}; default: {DEFAULT_AUDIO_QUALITY})."
        ),
    )
    parser.add_argument(
        '--audio-format',
        choices=AUDIO_FORMATS,
        default=DEFAULT_AUDIO_FORMAT,
        help=f"Formato de salida en modo audio (default: {DEFAULT_AUDIO_FORMAT}).",
    )
    parser.add_argument(
        '--no-thumbnail',
        action='store_true',
        help="No incrustar carátula (thumbnail) en archivos de audio.",
    )
    parser.add_argument(
        '--no-metadata',
        action='store_true',
        help="No incrustar metadatos ni capítulos con FFmpeg.",
    )
    parser.add_argument(
        '--info',
        action='store_true',
        help="Muestra título, autor, duración y calidades disponibles sin descargar.",
    )
    parser.add_argument(
        '-o', '--output',
        default=None,
        help="Carpeta de salida personalizada.",
    )
    parser.add_argument(
        '-c', '--cookies',
        choices=SUPPORTED_BROWSERS,
        default=DEFAULT_COOKIE_BROWSER,
        help="Navegador para cookies: 'auto' (solo si lo pide), navegador concreto o 'none' (default: auto).",
    )
    parser.add_argument(
        '--allow-playlist',
        action='store_true',
        help="Permite descargar listas de reproducción completas.",
    )
    parser.add_argument(
        '-v', '--version',
        action='version',
        version=f"%(prog)s {__version__}",
    )
    return parser.parse_args(argv)


def run_interactive(
    output_dir=None,
    cookie_browser=DEFAULT_COOKIE_BROWSER,
    allow_playlist=False,
    embed_metadata=True,
    embed_thumbnail=True,
) -> int:
    """Ejecuta el menú interactivo en consola."""
    show_instructions(pause=False)
    check_ffmpeg()

    if not setup_download_directories(base_dir=output_dir):
        return 1

    input("\nPresiona Enter para continuar al menú principal...")

    while True:
        clear_screen()
        choice = show_menu(base_dir=output_dir)

        if choice == '1':
            mode = 'video'
            video_quality = prompt_video_quality()
            audio_format, audio_quality = DEFAULT_AUDIO_FORMAT, DEFAULT_AUDIO_QUALITY
        elif choice == '2':
            mode = 'audio'
            video_quality = DEFAULT_VIDEO_QUALITY
            audio_format, audio_quality = prompt_audio_preferences()
        elif choice == '3':
            raw_url = input("Introduce la URL para consultar información: ")
            show_url_info(raw_url, cookie_browser=cookie_browser)
            input("\nPresiona Enter para volver al menú...")
            continue
        elif choice == 'w':
            return launch_web_server(output_dir=output_dir, cookie_browser=cookie_browser, open_browser=True)
        elif choice == 'i':
            show_instructions(pause=True)
            continue
        elif choice == 'q':
            print("Saliendo del programa. ¡Hasta luego!")
            return 0
        else:
            print("Opción no válida, por favor intenta de nuevo.")
            input("Presiona Enter para volver al menú...")
            continue

        if mode == 'audio' and not check_ffmpeg(verbose=False):
            print("\n[!] Aviso: FFmpeg no está instalado. La conversión de audio fallará hasta instalarlo.")

        raw_url = input(f"Introduce la URL para descargar en modo '{mode.upper()}': ")
        is_valid, result = validate_url(raw_url, allow_playlist=allow_playlist)
        if not is_valid:
            print(result)
            input("Presiona Enter para volver al menú...")
            continue

        start_download(
            result,
            mode,
            output_dir=output_dir,
            cookie_browser=cookie_browser,
            allow_playlist=allow_playlist,
            video_quality=video_quality,
            audio_quality=audio_quality,
            audio_format=audio_format,
            embed_metadata=embed_metadata,
            embed_thumbnail=embed_thumbnail,
        )
        input("\nProceso terminado. Presiona Enter para volver al menú...")


def main(argv=None) -> int:
    """Punto de entrada principal de la aplicación."""
    args = parse_args(argv)
    embed_metadata = not args.no_metadata
    embed_thumbnail = not args.no_thumbnail

    try:
        if args.web:
            return launch_web_server(
                host=args.host,
                port=args.port,
                output_dir=args.output,
                cookie_browser=args.cookies,
                open_browser=not args.no_browser,
            )

        if args.info and not args.url:
            print("\nError: Debes proporcionar una URL junto con la opción '--info'.")
            return 2

        if args.url:
            if args.info:
                return 0 if show_url_info(args.url, cookie_browser=args.cookies) else 1

            video_quality = DEFAULT_VIDEO_QUALITY
            audio_quality = DEFAULT_AUDIO_QUALITY
            if args.quality is not None:
                if args.mode == 'video':
                    video_quality = validate_video_quality(args.quality)
                else:
                    audio_quality = validate_audio_quality(args.quality)

            check_ffmpeg()
            success = start_download(
                args.url,
                args.mode,
                output_dir=args.output,
                cookie_browser=args.cookies,
                allow_playlist=args.allow_playlist,
                video_quality=video_quality,
                audio_quality=audio_quality,
                audio_format=args.audio_format,
                embed_metadata=embed_metadata,
                embed_thumbnail=embed_thumbnail,
            )
            return 0 if success else 1

        return run_interactive(
            output_dir=args.output,
            cookie_browser=args.cookies,
            allow_playlist=args.allow_playlist,
            embed_metadata=embed_metadata,
            embed_thumbnail=embed_thumbnail,
        )
    except ValueError as e:
        print(f"\nError de configuración: {e}")
        return 2
    except (KeyboardInterrupt, EOFError):
        print("\n\nPrograma finalizado por el usuario. ¡Hasta luego!")
        return 0
