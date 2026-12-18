import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Film,
  Image as GifIcon,
  Loader2,
  Minimize2,
  Music,
  RefreshCw,
  Scissors,
  Server,
  UploadCloud,
  X,
} from 'lucide-react';
import { useVersa } from '../context/VersaContext';
import { versaApi, withTokenUrl } from '../lib/api';
import { formatBytes } from '../lib/format';
import type { LocalMediaInspectInfo, VersaJob } from '../types/versa';

type StudioTab = 'compress' | 'audio' | 'gif' | 'convert';

const ACCEPTED_MEDIA_REGEX =
  /\.(mp4|mkv|mov|avi|webm|m4v|flv|wmv|mp3|m4a|wav|opus|ogg|flac|aac|wma)$/i;

export function LocalMediaStudioTool() {
  const { capabilities, jobs, upsertJobLocal, notify } = useVersa();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<StudioTab>('compress');
  const [file, setFile] = useState<File | null>(null);
  const [mediaInfo, setMediaInfo] = useState<LocalMediaInspectInfo | null>(null);
  const [inspecting, setInspecting] = useState(false);

  // Compress Video options
  const [compressPreset, setCompressPreset] = useState<'balanced' | 'whatsapp' | 'compact'>('balanced');
  const [maxHeight, setMaxHeight] = useState<string>('');

  // Extract / Convert Audio options
  const [audioFormat, setAudioFormat] = useState<'mp3' | 'm4a' | 'wav' | 'opus' | 'flac'>('mp3');
  const [bitrate, setBitrate] = useState<'320' | '256' | '192' | '128'>('192');

  // GIF options
  const [gifFps, setGifFps] = useState<10 | 15 | 24>(15);
  const [gifWidth, setGifWidth] = useState<320 | 480 | 640 | 720>(480);

  // Convert Video container options
  const [videoFormat, setVideoFormat] = useState<'mp4' | 'mkv' | 'mov' | 'webm'>('mp4');

  // Shared Trim & Audio Strip options
  const [trimStart, setTrimStart] = useState('');
  const [trimEnd, setTrimEnd] = useState('');
  const [muteAudio, setMuteAudio] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [lastJobId, setLastJobId] = useState<string | null>(null);

  const ffmpegAvailable = capabilities?.engines.ffmpeg.available ?? true;
  const latestJob = lastJobId ? jobs.find((j) => j.id === lastJobId) : null;

  const handleSelectFile = async (chosen: File) => {
    if (
      !ACCEPTED_MEDIA_REGEX.test(chosen.name) &&
      !chosen.type.startsWith('video/') &&
      !chosen.type.startsWith('audio/')
    ) {
      notify('Selecciona un archivo de video o audio válido.', 'error');
      return;
    }
    setFile(chosen);
    setMediaInfo(null);
    setInspecting(true);
    try {
      const info = await versaApi.inspectLocalMedia(chosen);
      setMediaInfo(info);
      if (!info.has_video && tab !== 'audio') {
        setTab('audio');
      }
    } catch (err) {
      notify((err as Error).message || 'No se pudieron leer las pistas multimedia.', 'error');
    } finally {
      setInspecting(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) void handleSelectFile(dropped);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (trimStart.trim()) fd.append('trim_start', trimStart.trim());
      if (trimEnd.trim()) fd.append('trim_end', trimEnd.trim());

      let res: { job: VersaJob };
      if (tab === 'compress') {
        fd.append('preset', compressPreset);
        if (maxHeight) fd.append('max_height', maxHeight);
        fd.append('mute_audio', String(muteAudio));
        res = await versaApi.submitVideoCompress(fd);
      } else if (tab === 'audio') {
        fd.append('audio_format', audioFormat);
        fd.append('bitrate_kbps', bitrate);
        res = await versaApi.submitAudioConvert(fd);
      } else if (tab === 'gif') {
        fd.append('fps', String(gifFps));
        fd.append('width', String(gifWidth));
        res = await versaApi.submitVideoToGif(fd);
      } else {
        fd.append('target_format', videoFormat);
        fd.append('mute_audio', String(muteAudio));
        res = await versaApi.submitVideoConvert(fd);
      }

      upsertJobLocal(res.job);
      setLastJobId(res.job.id);
      notify('Procesamiento multimedia enviado a la Cola en Vivo.', 'success');
    } catch (err) {
      notify((err as Error).message || 'Error al enviar la tarea multimedia.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <section className="rounded-2xl bg-[#121722]/95 border border-slate-800/90 p-5 sm:p-7 shadow-2xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15B8DF] mb-1">
              <Server className="w-3.5 h-3.5" />
              <span>Motor FFmpeg + FFprobe Nativo</span>
            </div>
            <h1 className="text-xl font-extrabold text-white">Estudio FFmpeg Local</h1>
            <p className="text-xs text-slate-400">
              Comprime videos pesados, extrae o convierte pistas de audio, genera GIFs nítidos y
              recorta clips sin límites
            </p>
          </div>
        </div>

        {!ffmpegAvailable && (
          <div className="flex items-start gap-2.5 rounded-xl bg-amber-500/12 border border-amber-500/30 p-4 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">FFmpeg no detectado en el sistema</p>
              <p className="text-amber-200/80 mt-0.5">
                Instala FFmpeg (<code className="font-mono">winget install Gyan.FFmpeg</code>) para
                habilitar el procesamiento local.
              </p>
            </div>
          </div>
        )}

        {/* Operation Tabs */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#0B0E14] border border-slate-800">
          {(
            [
              { id: 'compress', label: 'Comprimir MP4', icon: Minimize2 },
              { id: 'audio', label: 'Extraer / Audio', icon: Music },
              { id: 'gif', label: 'Video → GIF', icon: GifIcon },
              { id: 'convert', label: 'Formato Video', icon: RefreshCw },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#19202F] text-white border border-cyan-500/35'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#15B8DF]' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* File Dropzone / Info Banner */}
          {!file ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => inputRef.current?.click()}
              className={`rounded-2xl border-2 border-dashed p-8 text-center transition cursor-pointer ${
                isDragging
                  ? 'border-[#15B8DF] bg-[#15B8DF]/10'
                  : 'border-slate-700/80 bg-[#0B0E14]/70 hover:border-[#15B8DF]/60'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept="video/*,audio/*,.mkv,.flv,.opus,.m4a"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) void handleSelectFile(chosen);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-2xl bg-[#121722] border border-slate-800 flex items-center justify-center mx-auto mb-3 text-[#15B8DF]">
                <UploadCloud className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-white">
                Arrastra tu video o audio local aquí
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Soporta MP4, MKV, MOV, WebM, AVI, MP3, WAV, M4A, FLAC y OPUS
              </p>
            </div>
          ) : (
            <div className="rounded-xl bg-[#0B0E14] border border-cyan-500/35 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-[#15B8DF] shrink-0">
                  <Film className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white truncate">{file.name}</h3>
                  <p className="text-xs font-mono text-slate-400">
                    {formatBytes(file.size)}
                    {inspecting && ' • Analizando pistas...'}
                    {mediaInfo && ` • ${mediaInfo.duration_formatted}`}
                    {mediaInfo?.width && mediaInfo?.height
                      ? ` • ${mediaInfo.width}×${mediaInfo.height}`
                      : ''}
                    {mediaInfo?.video_codec ? ` (${mediaInfo.video_codec})` : ''}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setMediaInfo(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                title="Cambiar archivo"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Mode-Specific Parameters */}
          {tab === 'compress' && (
            <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 space-y-4">
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-300">
                  Perfil de compresión
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        id: 'balanced',
                        title: 'Equilibrado (CRF 24)',
                        desc: 'Mantiene nitidez con gran ahorro',
                      },
                      {
                        id: 'whatsapp',
                        title: 'WhatsApp / Discord',
                        desc: 'Máx. 720p • Listo para compartir',
                      },
                      {
                        id: 'compact',
                        title: 'Ultra Compacto',
                        desc: 'Máx. 480p • Peso mínimo',
                      },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setCompressPreset(p.id)}
                      className={`text-left rounded-xl p-3 border transition cursor-pointer ${
                        compressPreset === p.id
                          ? 'bg-cyan-500/15 border-[#15B8DF] text-white'
                          : 'bg-[#121722] border-slate-800 text-slate-300'
                      }`}
                    >
                      <span className="block text-xs font-bold">{p.title}</span>
                      <span className="block text-[11px] text-slate-400 mt-0.5">{p.desc}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="flex items-center gap-2 text-xs text-slate-300">
                  <span>Resolución límite opcional:</span>
                  <select
                    value={maxHeight}
                    onChange={(e) => setMaxHeight(e.target.value)}
                    className="rounded-lg bg-[#121722] border border-slate-700 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="">Según perfil</option>
                    <option value="1080">1080p</option>
                    <option value="720">720p</option>
                    <option value="480">480p</option>
                  </select>
                </label>

                <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={muteAudio}
                    onChange={(e) => setMuteAudio(e.target.checked)}
                    className="rounded accent-[#15B8DF]"
                  />
                  <span>Quitar pista de audio</span>
                </label>
              </div>
            </div>
          )}

          {tab === 'audio' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-[#0B0E14] border border-slate-800 p-4">
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-300">Formato de salida</span>
                <div className="grid grid-cols-5 gap-1.5">
                  {(['mp3', 'm4a', 'opus', 'wav', 'flac'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setAudioFormat(fmt)}
                      className={`py-2 rounded-lg text-xs font-bold uppercase border cursor-pointer ${
                        audioFormat === fmt
                          ? 'bg-[#22C883] text-slate-950 border-[#22C883]'
                          : 'bg-[#121722] border-slate-800 text-slate-300'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-300">
                  Bitrate {audioFormat === 'wav' || audioFormat === 'flac' ? '(Sin pérdida)' : ''}
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['320', '256', '192', '128'] as const).map((kbps) => (
                    <button
                      key={kbps}
                      type="button"
                      disabled={audioFormat === 'wav' || audioFormat === 'flac'}
                      onClick={() => setBitrate(kbps)}
                      className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer disabled:opacity-35 ${
                        bitrate === kbps
                          ? 'bg-[#15B8DF] text-slate-950 border-[#15B8DF]'
                          : 'bg-[#121722] border-slate-800 text-slate-300'
                      }`}
                    >
                      {kbps}k
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'gif' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-[#0B0E14] border border-slate-800 p-4">
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-300">Fluidez (FPS)</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {([10, 15, 24] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setGifFps(f)}
                      className={`py-2 rounded-lg text-xs font-mono font-semibold border cursor-pointer ${
                        gifFps === f
                          ? 'bg-[#15B8DF] text-slate-950 border-[#15B8DF]'
                          : 'bg-[#121722] border-slate-800 text-slate-300'
                      }`}
                    >
                      {f} FPS
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-300">Ancho del GIF</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {([320, 480, 640, 720] as const).map((w) => (
                    <button
                      key={w}
                      type="button"
                      onClick={() => setGifWidth(w)}
                      className={`py-2 rounded-lg text-xs font-mono font-semibold border cursor-pointer ${
                        gifWidth === w
                          ? 'bg-[#15B8DF] text-slate-950 border-[#15B8DF]'
                          : 'bg-[#121722] border-slate-800 text-slate-300'
                      }`}
                    >
                      {w}px
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'convert' && (
            <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 space-y-3">
              <span className="block text-xs font-semibold text-slate-300">Contenedor destino</span>
              <div className="grid grid-cols-4 gap-2">
                {(['mp4', 'mkv', 'mov', 'webm'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setVideoFormat(fmt)}
                    className={`py-2 rounded-lg text-xs font-bold uppercase border cursor-pointer ${
                      videoFormat === fmt
                        ? 'bg-[#15B8DF] text-slate-950 border-[#15B8DF]'
                        : 'bg-[#121722] border-slate-800 text-slate-300'
                    }`}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={muteAudio}
                  onChange={(e) => setMuteAudio(e.target.checked)}
                  className="rounded accent-[#15B8DF]"
                />
                <span>Eliminar pista de audio (video mudo)</span>
              </label>
            </div>
          )}

          {/* Optional Trim Strip */}
          <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
              <Scissors className="w-3.5 h-3.5 text-[#15B8DF]" />
              <span>Recorte temporal opcional (ej. 00:05 o 1:30)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={trimStart}
                onChange={(e) => setTrimStart(e.target.value)}
                placeholder="Inicio (opcional, ej. 0:10)"
                className="rounded-lg bg-[#121722] border border-slate-800 px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-[#15B8DF]"
              />
              <input
                type="text"
                value={trimEnd}
                onChange={(e) => setTrimEnd(e.target.value)}
                placeholder="Fin (opcional, ej. 0:45)"
                className="rounded-lg bg-[#121722] border border-slate-800 px-3 py-2 text-xs font-mono text-white placeholder-slate-500 focus:outline-none focus:border-[#15B8DF]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!file || submitting || !ffmpegAvailable}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-[#15B8DF] hover:bg-cyan-300 disabled:opacity-45 px-5 py-3 text-sm font-bold text-slate-950 transition cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Film className="w-4 h-4" />
            )}
            <span>
              {submitting
                ? 'Enviando a cola...'
                : tab === 'compress'
                  ? 'Comprimir Video MP4'
                  : tab === 'audio'
                    ? `Exportar Audio ${audioFormat.toUpperCase()}`
                    : tab === 'gif'
                      ? 'Generar GIF Animado'
                      : `Convertir a ${videoFormat.toUpperCase()}`}
            </span>
          </button>
        </form>

        {latestJob && latestJob.status === 'completed' && latestJob.download_url && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-[#22C883]" />
              <div>
                <p className="text-xs font-bold text-white">{latestJob.filename}</p>
                <p className="text-[11px] text-emerald-200">{latestJob.status_message}</p>
              </div>
            </div>
            <a
              href={withTokenUrl(latestJob.download_url)}
              download
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#22C883] hover:bg-emerald-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar resultado</span>
            </a>
          </div>
        )}
      </section>
    </div>
  );
}
