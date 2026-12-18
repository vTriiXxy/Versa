"""
Motor puro de procesamiento multimedia local usando `ffmpeg` y `ffprobe`.
Incluye inspección de streams, compresión de video, extracción/conversión de audio,
generación de GIFs de alta calidad (`palettegen` + `paletteuse`), recorte temporal
y reporte de progreso en vivo con soporte de cancelación inmediata.
"""
from collections import deque
import json
from pathlib import Path
import subprocess
import threading
import time
from typing import Callable, Literal

from downloader_app.core.system import find_ffmpeg, find_ffprobe

VideoCompressPreset = Literal["balanced", "whatsapp", "compact"]
LocalAudioFormat = Literal["mp3", "m4a", "wav", "opus", "flac"]
LocalVideoFormat = Literal["mp4", "mkv", "mov", "webm"]

MEDIA_EXTENSIONS = frozenset({
    ".mp4", ".mkv", ".mov", ".avi", ".webm", ".m4v", ".flv", ".wmv",
    ".mp3", ".m4a", ".wav", ".opus", ".ogg", ".flac", ".aac", ".wma",
})


def _require_ffmpeg() -> str:
    path = find_ffmpeg()
    if not path:
        raise RuntimeError(
            "FFmpeg no está disponible en este equipo. Instálalo para usar el Estudio Multimedia."
        )
    return path


def format_duration_hms(seconds: float | None) -> str:
    if seconds is None or seconds < 0:
        return "Desconocida"
    total = int(round(seconds))
    hrs, rem = divmod(total, 3600)
    mins, secs = divmod(rem, 60)
    if hrs > 0:
        return f"{hrs:d}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"


def parse_time_to_seconds(spec: str | None) -> float | None:
    """Convierte '90', '1:30' o '00:01:30.5' a segundos flotantes; vacío retorna None."""
    clean = (spec or "").strip()
    if not clean:
        return None
    parts = clean.split(":")
    if len(parts) > 3:
        raise ValueError(f"Formato de tiempo inválido: '{spec}'. Usa segundos o MM:SS / HH:MM:SS.")
    try:
        nums = [float(p) for p in parts]
    except ValueError as exc:
        raise ValueError(f"Formato de tiempo inválido: '{spec}'.") from exc
    if any(n < 0 for n in nums):
        raise ValueError("El tiempo de recorte no puede ser negativo.")
    if len(nums) == 1:
        return nums[0]
    if len(nums) == 2:
        return nums[0] * 60.0 + nums[1]
    return nums[0] * 3600.0 + nums[1] * 60.0 + nums[2]


def _build_trim_args(trim_start: str, trim_end: str) -> tuple[list[str], float | None, float | None]:
    start_s = parse_time_to_seconds(trim_start)
    end_s = parse_time_to_seconds(trim_end)
    if start_s is not None and end_s is not None and end_s <= start_s:
        raise ValueError("El tiempo de fin debe ser mayor al tiempo de inicio.")

    args: list[str] = []
    if start_s is not None and start_s > 0:
        args.extend(["-ss", f"{start_s:.3f}"])
    if end_s is not None:
        duration = end_s - (start_s or 0.0)
        args.extend(["-t", f"{duration:.3f}"])
    return args, start_s, end_s


def inspect_media_file(file_path: Path) -> dict:
    """Inspecciona duración, resolución y códecs de un archivo multimedia con ffprobe."""
    if not file_path.is_file():
        raise ValueError(f"El archivo '{file_path.name}' no existe.")

    ffprobe_bin = find_ffprobe()
    size_bytes = file_path.stat().st_size
    if not ffprobe_bin:
        return {
            "filename": file_path.name,
            "size_bytes": size_bytes,
            "duration_seconds": None,
            "duration_formatted": "Desconocida",
            "has_video": True,
            "has_audio": True,
            "width": None,
            "height": None,
            "video_codec": None,
            "audio_codec": None,
        }

    proc = subprocess.run(
        [
            ffprobe_bin,
            "-v",
            "quiet",
            "-print_format",
            "json",
            "-show_format",
            "-show_streams",
            str(file_path),
        ],
        capture_output=True,
        text=True,
        timeout=30,
    )
    if proc.returncode != 0 or not proc.stdout.strip():
        raise ValueError(f"No se pudo leer '{file_path.name}' como archivo multimedia válido.")

    payload = json.loads(proc.stdout)
    fmt = payload.get("format") or {}
    streams = payload.get("streams") or []

    video_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    audio_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

    raw_dur = fmt.get("duration") or (video_stream or {}).get("duration") or (audio_stream or {}).get("duration")
    try:
        duration_sec = float(raw_dur) if raw_dur is not None else None
    except (TypeError, ValueError):
        duration_sec = None

    return {
        "filename": file_path.name,
        "size_bytes": size_bytes,
        "duration_seconds": round(duration_sec, 2) if duration_sec is not None else None,
        "duration_formatted": format_duration_hms(duration_sec),
        "has_video": video_stream is not None,
        "has_audio": audio_stream is not None,
        "width": int(video_stream["width"]) if video_stream and video_stream.get("width") else None,
        "height": int(video_stream["height"]) if video_stream and video_stream.get("height") else None,
        "video_codec": video_stream.get("codec_name") if video_stream else None,
        "audio_codec": audio_stream.get("codec_name") if audio_stream else None,
    }


def _compute_effective_duration(
    input_path: Path,
    start_s: float | None,
    end_s: float | None,
) -> float | None:
    if start_s is not None and end_s is not None:
        return max(0.1, end_s - start_s)
    try:
        info = inspect_media_file(input_path)
    except Exception:
        return None
    total = info.get("duration_seconds")
    if total is None:
        return None
    if end_s is not None:
        return max(0.1, min(total, end_s) - (start_s or 0.0))
    if start_s is not None:
        return max(0.1, total - start_s)
    return max(0.1, total)


def _run_ffmpeg_with_progress(
    ffmpeg_bin: str,
    input_args: list[str],
    output_args: list[str],
    output_path: Path,
    *,
    duration_seconds: float | None,
    on_progress: Callable[[float, str], None] | None = None,
    cancel_event: threading.Event | None = None,
) -> Path:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    cmd = [
        ffmpeg_bin,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        *input_args,
        *output_args,
        "-progress",
        "pipe:1",
        "-nostats",
        str(output_path),
    ]

    proc = subprocess.Popen(
        cmd,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
        encoding="utf-8",
        errors="replace",
    )

    stderr_tail: deque[str] = deque(maxlen=25)

    def _drain_stderr() -> None:
        if proc.stderr is None:
            return
        for line in proc.stderr:
            clean = line.strip()
            if clean:
                stderr_tail.append(clean)

    stderr_thread = threading.Thread(target=_drain_stderr, daemon=True)
    stderr_thread.start()

    last_emit = 0.0
    current_speed = ""
    try:
        if proc.stdout is not None:
            for raw_line in proc.stdout:
                if cancel_event is not None and cancel_event.is_set():
                    proc.terminate()
                    proc.wait(timeout=5)
                    raise RuntimeError("Tarea cancelada por el usuario.")

                line = raw_line.strip()
                if "=" not in line:
                    continue
                key, val = line.split("=", 1)

                if key == "speed":
                    current_speed = val.strip()
                elif key in ("out_time_us", "out_time_ms") and duration_seconds and on_progress:
                    try:
                        micros = int(val)
                    except ValueError:
                        continue
                    now = time.monotonic()
                    if (now - last_emit) >= 0.15:
                        last_emit = now
                        sec_done = max(0.0, micros / 1_000_000.0)
                        pct = min(99.0, max(1.0, (sec_done / duration_seconds) * 100.0))
                        spd_label = f" ({current_speed})" if current_speed and current_speed != "N/A" else ""
                        on_progress(pct, f"Procesando con FFmpeg... {pct:.0f}%{spd_label}")
                elif key == "progress" and val.strip() == "end" and on_progress:
                    on_progress(99.5, "Finalizando archivo...")

        ret = proc.wait()
        stderr_thread.join(timeout=2.0)
    finally:
        if proc.poll() is None:
            proc.kill()
            proc.wait()
        stderr_thread.join(timeout=2.0)
        if proc.stdout is not None:
            proc.stdout.close()
        if proc.stderr is not None:
            proc.stderr.close()

    if cancel_event is not None and cancel_event.is_set():
        output_path.unlink(missing_ok=True)
        raise RuntimeError("Tarea cancelada por el usuario.")

    if ret != 0 or not output_path.is_file():
        err_msg = " | ".join(stderr_tail) or f"FFmpeg terminó con código {ret}."
        raise RuntimeError(f"Error de FFmpeg: {err_msg}")

    if on_progress:
        on_progress(100.0, "Procesamiento multimedia completado.")
    return output_path


def compress_video(
    input_path: Path,
    output_path: Path,
    *,
    preset: VideoCompressPreset = "balanced",
    max_height: int | None = None,
    trim_start: str = "",
    trim_end: str = "",
    mute_audio: bool = False,
    on_progress: Callable[[float, str], None] | None = None,
    cancel_event: threading.Event | None = None,
) -> dict:
    ffmpeg_bin = _require_ffmpeg()
    trim_args, start_s, end_s = _build_trim_args(trim_start, trim_end)
    eff_dur = _compute_effective_duration(input_path, start_s, end_s)

    if preset == "whatsapp":
        crf, ff_preset, audio_br, default_cap = "28", "fast", "128k", 720
    elif preset == "compact":
        crf, ff_preset, audio_br, default_cap = "30", "fast", "96k", 480
    else:
        crf, ff_preset, audio_br, default_cap = "24", "medium", "128k", None

    cap_h = max_height if max_height is not None else default_cap
    # Asegura dimensiones pares para libx264 y nunca escala hacia arriba videos más pequeños
    vf_filter = (
        f"scale=-2:'min(ih,{int(cap_h)})':force_original_aspect_ratio=decrease,"
        "pad=ceil(iw/2)*2:ceil(ih/2)*2"
        if cap_h
        else "scale=trunc(iw/2)*2:trunc(ih/2)*2"
    )

    out_args = [
        "-threads", "0",
        "-vf", vf_filter,
        "-c:v", "libx264",
        "-preset", ff_preset,
        "-crf", crf,
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
    ]
    if mute_audio:
        out_args.append("-an")
    else:
        out_args.extend(["-c:a", "aac", "-b:a", audio_br])

    _run_ffmpeg_with_progress(
        ffmpeg_bin,
        [*trim_args, "-i", str(input_path)],
        out_args,
        output_path,
        duration_seconds=eff_dur,
        on_progress=on_progress,
        cancel_event=cancel_event,
    )

    orig_bytes = input_path.stat().st_size
    out_bytes = output_path.stat().st_size
    saved_pct = round(((orig_bytes - out_bytes) / orig_bytes) * 100.0, 1) if orig_bytes > 0 else 0.0
    return {
        "output_path": output_path,
        "original_bytes": orig_bytes,
        "output_bytes": out_bytes,
        "saved_percent": saved_pct,
    }


def convert_audio_file(
    input_path: Path,
    output_path: Path,
    *,
    audio_format: LocalAudioFormat = "mp3",
    bitrate_kbps: str = "192",
    trim_start: str = "",
    trim_end: str = "",
    on_progress: Callable[[float, str], None] | None = None,
    cancel_event: threading.Event | None = None,
) -> Path:
    ffmpeg_bin = _require_ffmpeg()
    trim_args, start_s, end_s = _build_trim_args(trim_start, trim_end)
    eff_dur = _compute_effective_duration(input_path, start_s, end_s)

    br = f"{bitrate_kbps}k"
    codec_map: dict[LocalAudioFormat, list[str]] = {
        "mp3": ["-c:a", "libmp3lame", "-b:a", br],
        "m4a": ["-c:a", "aac", "-b:a", br, "-movflags", "+faststart"],
        "opus": ["-c:a", "libopus", "-b:a", br],
        "wav": ["-c:a", "pcm_s16le"],
        "flac": ["-c:a", "flac"],
    }
    if audio_format not in codec_map:
        raise ValueError(f"Formato de audio no soportado: '{audio_format}'.")

    out_args = ["-threads", "0", "-vn", *codec_map[audio_format]]
    return _run_ffmpeg_with_progress(
        ffmpeg_bin,
        [*trim_args, "-i", str(input_path)],
        out_args,
        output_path,
        duration_seconds=eff_dur,
        on_progress=on_progress,
        cancel_event=cancel_event,
    )


def video_to_gif(
    input_path: Path,
    output_path: Path,
    *,
    fps: int = 15,
    width: int = 480,
    trim_start: str = "",
    trim_end: str = "",
    on_progress: Callable[[float, str], None] | None = None,
    cancel_event: threading.Event | None = None,
) -> Path:
    ffmpeg_bin = _require_ffmpeg()
    trim_args, start_s, end_s = _build_trim_args(trim_start, trim_end)
    eff_dur = _compute_effective_duration(input_path, start_s, end_s)

    safe_fps = max(5, min(30, int(fps)))
    safe_width = max(160, min(1280, int(width)))
    filter_complex = (
        f"[0:v] fps={safe_fps},scale={safe_width}:-2:flags=lanczos,split [a][b];"
        "[a] palettegen=stats_mode=diff [p];"
        "[b][p] paletteuse=dither=bayer:bayer_scale=5"
    )

    out_args = [
        "-threads", "0",
        "-filter_complex", filter_complex,
        "-loop", "0",
    ]
    return _run_ffmpeg_with_progress(
        ffmpeg_bin,
        [*trim_args, "-i", str(input_path)],
        out_args,
        output_path,
        duration_seconds=eff_dur,
        on_progress=on_progress,
        cancel_event=cancel_event,
    )


def convert_video_container(
    input_path: Path,
    output_path: Path,
    *,
    target_format: LocalVideoFormat = "mp4",
    trim_start: str = "",
    trim_end: str = "",
    mute_audio: bool = False,
    on_progress: Callable[[float, str], None] | None = None,
    cancel_event: threading.Event | None = None,
) -> Path:
    ffmpeg_bin = _require_ffmpeg()
    trim_args, start_s, end_s = _build_trim_args(trim_start, trim_end)
    eff_dur = _compute_effective_duration(input_path, start_s, end_s)

    if target_format == "webm":
        out_args = [
            "-threads", "0",
            "-c:v", "libvpx-vp9",
            "-crf", "32",
            "-b:v", "0",
            "-row-mt", "1",
        ]
        out_args.extend(["-an"] if mute_audio else ["-c:a", "libopus", "-b:a", "128k"])
    elif target_format in ("mp4", "mov", "mkv"):
        out_args = [
            "-threads", "0",
            "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2",
            "-c:v", "libx264",
            "-preset", "medium",
            "-crf", "21",
            "-pix_fmt", "yuv420p",
        ]
        if target_format in ("mp4", "mov"):
            out_args.extend(["-movflags", "+faststart"])
        out_args.extend(["-an"] if mute_audio else ["-c:a", "aac", "-b:a", "192k"])
    else:
        raise ValueError(f"Formato de video no soportado: '{target_format}'.")

    return _run_ffmpeg_with_progress(
        ffmpeg_bin,
        [*trim_args, "-i", str(input_path)],
        out_args,
        output_path,
        duration_seconds=eff_dur,
        on_progress=on_progress,
        cancel_event=cancel_event,
    )
