"""
===================================================================================================================
📥 YouTube Video Downloader — Lanzador Principal
Punto de entrada ligero para ejecutar el menú interactivo, comandos CLI o el servidor Web Local (`--web`).

© 2025 - 2026 Cristopher Macaya (vTriiXxy)
Diseñado & Creado con ❤️ | Protegido bajo Licencia MIT (LICENSE)
===================================================================================================================
"""
from downloader_app import __version__
from downloader_app.cli.main import (
    build_ydl_opts,
    check_ffmpeg,
    launch_web_server,
    main,
    parse_args,
    progress_bars,
    progress_hook,
    setup_download_directories,
    show_url_info,
    start_download,
)
from downloader_app.core import (
    DownloadOptions,
    DownloadResult,
    ProgressEvent,
    VideoInfo,
    download_media,
    fetch_video_info,
    find_ffmpeg,
    get_download_path,
    get_system_downloads_dir,
    validate_url,
)

__all__ = [
    "__version__",
    "DownloadOptions",
    "DownloadResult",
    "ProgressEvent",
    "VideoInfo",
    "build_ydl_opts",
    "check_ffmpeg",
    "download_media",
    "fetch_video_info",
    "find_ffmpeg",
    "get_download_path",
    "get_system_downloads_dir",
    "launch_web_server",
    "main",
    "parse_args",
    "progress_bars",
    "progress_hook",
    "setup_download_directories",
    "show_url_info",
    "start_download",
    "validate_url",
]


if __name__ == "__main__":
    raise SystemExit(main())
