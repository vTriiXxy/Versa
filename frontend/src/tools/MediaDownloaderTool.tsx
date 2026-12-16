import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ClipboardPaste,
  Download,
  Film,
  FolderOpen,
  ListVideo,
  Loader2,
  Music,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { JobCard } from '../components/JobDrawer';
import { useVersa } from '../context/VersaContext';
import { versaApi } from '../lib/api';
import type { DownloaderCatalog, MediaInfo } from '../types/versa';

const VIDEO_QUALITY_LABELS: Record<string, string> = {
  best: 'Máxima (Best)',
  '2160p': '2160p (4K)',
  '1440p': '1440p (2K)',
  '1080p': '1080p (Full HD)',
  '720p': '720p (HD)',
  '480p': '480p',
  '360p': '360p',
};

export function MediaDownloaderTool() {
  const {
    capabilities,
    jobs,
    upsertJobLocal,
    clearFinishedJobs,
    openLocalFolder,
    notify,
  } = useVersa();

  const [catalog, setCatalog] = useState<DownloaderCatalog | null>(null);
  const [url, setUrl] = useState('');
  const [mode, setMode] = useState<'video' | 'audio'>('video');
  const [videoQuality, setVideoQuality] = useState('best');
  const [audioFormat, setAudioFormat] = useState('mp3');
  const [audioQuality, setAudioQuality] = useState('192');
  const [embedMetadata, setEmbedMetadata] = useState(true);
  const [embedThumbnail, setEmbedThumbnail] = useState(true);
  const [allowPlaylist, setAllowPlaylist] = useState(false);
  const [cookieBrowser, setCookieBrowser] = useState('auto');

  const [inspecting, setInspecting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [mediaInfo, setMediaInfo] = useState<MediaInfo | null>(null);

  useEffect(() => {
    let active = true;
    versaApi
      .getDownloaderCatalog()
      .then((cat) => {
        if (!active) return;
        setCatalog(cat);
        setMode(cat.defaults.mode);
        setVideoQuality(cat.defaults.video_quality);
        setAudioFormat(cat.defaults.audio_format);
        setAudioQuality(cat.defaults.audio_quality);
        setCookieBrowser(cat.defaults.cookie_browser);
        setEmbedMetadata(cat.defaults.embed_metadata);
        setEmbedThumbnail(cat.defaults.embed_thumbnail);
        setAllowPlaylist(cat.defaults.allow_playlist);
      })
      .catch((err: Error) => {
        if (active) notify(err.message || 'No se pudo cargar el catálogo.', 'error');
      });
    return () => {
      active = false;
    };
  }, [notify]);

  const downloaderJobs = useMemo(
    () => jobs.filter((j) => j.tool_id === 'downloader'),
    [jobs],
  );

  const hasFinishedDownloaderJobs = useMemo(
    () =>
      downloaderJobs.some(
        (j) => j.status === 'completed' || j.status === 'failed' || j.status === 'cancelled',
      ),
    [downloaderJobs],
  );

  const handlePaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        setUrl(text.trim());
        setMediaInfo(null);
      }
    } catch {
      notify('Permite acceso al portapapeles o pega con Ctrl + V.', 'info');
    }
  };

  const handleInspect = async () => {
    const clean = url.trim();
    if (!clean) {
      notify('Introduce primero una URL válida.', 'error');
      return;
    }
    setInspecting(true);
    try {
      const info = await versaApi.inspectMediaUrl(clean, cookieBrowser);
      setMediaInfo(info);
      if (info.is_playlist && !allowPlaylist) {
        setAllowPlaylist(true);
      }
    } catch (err) {
      notify((err as Error).message || 'No se pudo obtener vista previa del enlace.', 'error');
    } finally {
      setInspecting(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = url.trim();
    if (!clean) {
      notify('Ingresa un enlace multimedia para descargar.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await versaApi.submitDownloadJob({
        url: clean,
        mode,
        video_quality: videoQuality,
        audio_quality: audioQuality,
        audio_format: audioFormat,
        embed_metadata: embedMetadata,
        embed_thumbnail: embedThumbnail,
        cookie_browser: cookieBrowser,
        allow_playlist: allowPlaylist,
        title: mediaInfo?.webpage_url === clean ? mediaInfo.title : undefined,
        thumbnail: mediaInfo?.webpage_url === clean ? mediaInfo.thumbnail : undefined,
      });
      upsertJobLocal(res.job);
      notify('Descarga agregada a la cola de Versa.', 'success');
    } catch (err) {
      notify((err as Error).message || 'Error al encolar la descarga.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const videoQualities = catalog?.video_qualities || [
    'best',
    '2160p',
    '1440p',
    '1080p',
    '720p',
    '480p',
    '360p',
  ];
  const audioFormats = catalog?.audio_formats || ['mp3', 'm4a', 'opus', 'wav'];
  const audioQualities = catalog?.audio_qualities || ['320', '256', '192', '128'];
  const browsers = catalog?.cookie_browsers || [
    'auto',
    'chrome',
    'edge',
    'firefox',
    'brave',
    'none',
  ];

  return (
    <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Left Column: Downloader Form */}
      <section className="lg:col-span-7 rounded-3xl bg-[#121931]/95 border border-slate-800/90 p-6 sm:p-7 shadow-2xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#15B8DF] mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Motor yt-dlp + FFmpeg</span>
            </div>
            <h1 className="text-xl font-extrabold text-white">Media Downloader</h1>
            <p className="text-xs text-slate-400">
              Video MP4 hasta 4K o audio de alta fidelidad con metadatos y portada incrustada
            </p>
          </div>

          {capabilities?.allow_open_folder && (
            <button
              type="button"
              onClick={() => void openLocalFolder(mode === 'audio' ? 'audio' : 'video')}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#0C1122] hover:bg-slate-800 border border-slate-700/70 px-3 py-2 text-xs font-medium text-slate-200 transition cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#15B8DF]" />
              <span>Abrir carpeta {mode === 'audio' ? 'MP3' : 'MP4'}</span>
            </button>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* URL Input + Paste + Inspect */}
          <div className="space-y-2">
            <label htmlFor="media-url" className="block text-xs font-semibold text-slate-300">
              Enlace del video o lista de reproducción
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <input
                  id="media-url"
                  type="url"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value);
                    if (mediaInfo) setMediaInfo(null);
                  }}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="w-full rounded-xl bg-[#0B1020] border border-slate-700/80 pl-3.5 pr-10 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#15B8DF]"
                />
                <button
                  type="button"
                  onClick={() => void handlePaste()}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
                  title="Pegar desde el portapapeles"
                >
                  <ClipboardPaste className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => void handleInspect()}
                disabled={inspecting || !url.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 border border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-100 transition cursor-pointer shrink-0"
              >
                {inspecting ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#15B8DF]" />
                ) : (
                  <Search className="w-4 h-4 text-[#15B8DF]" />
                )}
                <span>{inspecting ? 'Analizando...' : 'Analizar enlace'}</span>
              </button>
            </div>
          </div>

          {/* Live Media Info Preview Card */}
          {mediaInfo && (
            <div className="rounded-2xl bg-[#0C1224] border border-cyan-500/30 p-3.5 flex flex-col sm:flex-row gap-3.5 items-start">
              {mediaInfo.thumbnail && (
                <img
                  src={mediaInfo.thumbnail}
                  alt={mediaInfo.title}
                  className="w-full sm:w-36 h-22 object-cover rounded-xl border border-slate-800 shrink-0"
                />
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-cyan-500/15 text-[#15B8DF]">
                    {mediaInfo.duration_formatted}
                  </span>
                  {mediaInfo.is_playlist && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md bg-violet-500/20 text-violet-300">
                      <ListVideo className="w-3 h-3" />
                      Playlist ({mediaInfo.playlist_count || '?'} ítems)
                    </span>
                  )}
                </div>
                <h3 className="text-sm font-bold text-white line-clamp-2">{mediaInfo.title}</h3>
                <p className="text-xs text-slate-400 truncate">{mediaInfo.uploader}</p>
                {mediaInfo.available_heights.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {mediaInfo.available_heights.slice(0, 6).map((h) => (
                      <span
                        key={h}
                        className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800/90 text-slate-300"
                      >
                        {h}p
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Mode Selector: Video vs Audio */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-slate-300">Modo de salida</span>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMode('video')}
                className={`flex items-center justify-center gap-2.5 rounded-2xl p-3.5 border text-sm font-semibold transition cursor-pointer ${
                  mode === 'video'
                    ? 'bg-gradient-to-r from-[#15B8DF]/20 to-[#6F2FD8]/15 border-[#15B8DF] text-white shadow-lg shadow-cyan-950/30'
                    : 'bg-[#0C1224] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Film className="w-4 h-4 text-[#15B8DF]" />
                <span>Video (MP4)</span>
              </button>

              <button
                type="button"
                onClick={() => setMode('audio')}
                className={`flex items-center justify-center gap-2.5 rounded-2xl p-3.5 border text-sm font-semibold transition cursor-pointer ${
                  mode === 'audio'
                    ? 'bg-gradient-to-r from-[#22C883]/20 to-[#15B8DF]/15 border-[#22C883] text-white shadow-lg shadow-emerald-950/30'
                    : 'bg-[#0C1224] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                <Music className="w-4 h-4 text-[#22C883]" />
                <span>Solo Audio</span>
              </button>
            </div>
          </div>

          {/* Mode-Specific Options */}
          {mode === 'video' ? (
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-300">
                Resolución máxima de video
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {videoQualities.map((q) => {
                  const heightNum = Number.parseInt(q, 10);
                  const unavailableInPreview =
                    mediaInfo &&
                    !mediaInfo.is_playlist &&
                    mediaInfo.available_heights.length > 0 &&
                    !Number.isNaN(heightNum) &&
                    !mediaInfo.available_heights.some((h) => h >= heightNum);

                  return (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setVideoQuality(q)}
                      className={`rounded-xl px-3 py-2 text-xs font-semibold border transition cursor-pointer ${
                        videoQuality === q
                          ? 'bg-[#15B8DF] text-slate-950 border-[#15B8DF]'
                          : unavailableInPreview
                            ? 'bg-[#0B1020]/60 border-slate-800/70 text-slate-500 hover:text-slate-300'
                            : 'bg-[#0B1020] border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {VIDEO_QUALITY_LABELS[q] || q}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-300">Formato de audio</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {audioFormats.map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setAudioFormat(fmt)}
                      className={`rounded-xl py-2 text-xs font-bold uppercase border transition cursor-pointer ${
                        audioFormat === fmt
                          ? 'bg-[#22C883] text-slate-950 border-[#22C883]'
                          : 'bg-[#0B1020] border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-semibold text-slate-300">
                  Calidad / Bitrate
                </span>
                <div className="grid grid-cols-4 gap-1.5">
                  {audioQualities.map((kbps) => (
                    <button
                      key={kbps}
                      type="button"
                      onClick={() => setAudioQuality(kbps)}
                      className={`rounded-xl py-2 text-xs font-semibold border transition cursor-pointer ${
                        audioQuality === kbps
                          ? 'bg-[#15B8DF] text-slate-950 border-[#15B8DF]'
                          : 'bg-[#0B1020] border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {kbps}k
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Postprocessing & Advanced Options */}
          <div className="rounded-2xl bg-[#0C1224] border border-slate-800/90 p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={embedMetadata}
                  onChange={(e) => setEmbedMetadata(e.target.checked)}
                  className="rounded accent-[#15B8DF]"
                />
                <span>Metadatos y capítulos</span>
              </label>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={embedThumbnail}
                  onChange={(e) => setEmbedThumbnail(e.target.checked)}
                  className="rounded accent-[#15B8DF]"
                />
                <span>Incrustar portada</span>
              </label>

              <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowPlaylist}
                  onChange={(e) => setAllowPlaylist(e.target.checked)}
                  className="rounded accent-[#15B8DF]"
                />
                <span>Permitir playlists</span>
              </label>
            </div>

            {capabilities?.mode !== 'server' && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-slate-800/80 text-xs">
                <span className="text-slate-400">Cookies de navegador (videos con restricción):</span>
                <select
                  value={cookieBrowser}
                  onChange={(e) => setCookieBrowser(e.target.value)}
                  className="rounded-lg bg-[#131930] border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-[#15B8DF]"
                >
                  {browsers.map((b) => (
                    <option key={b} value={b}>
                      {b === 'auto'
                        ? 'Automático (recomendado)'
                        : b === 'none'
                          ? 'Sin cookies'
                          : b.charAt(0).toUpperCase() + b.slice(1)}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* Submit Action */}
          <button
            type="submit"
            disabled={submitting || !url.trim()}
            className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-gradient-to-r from-[#15B8DF] via-[#5B48CE] to-[#22C883] px-5 py-3.5 text-sm font-bold text-white shadow-xl shadow-cyan-950/40 hover:opacity-95 disabled:opacity-45 transition cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Download className="w-4 h-4" />
            )}
            <span>
              {submitting
                ? 'Agregando a la cola...'
                : mode === 'video'
                  ? `Descargar Video MP4 (${VIDEO_QUALITY_LABELS[videoQuality] || videoQuality})`
                  : `Extraer Audio ${audioFormat.toUpperCase()} (${audioQuality} kbps)`}
            </span>
          </button>

          {capabilities?.mode === 'local' && capabilities.directories.downloads_dir && (
            <p className="text-[11px] text-center text-slate-500 truncate">
              Guardado directo en:{' '}
              <span className="text-slate-400">
                {mode === 'audio'
                  ? capabilities.directories.audio_dir
                  : capabilities.directories.video_dir}
              </span>
            </p>
          )}
        </form>
      </section>

      {/* Right Column: Live Downloader Queue */}
      <section className="lg:col-span-5 rounded-3xl bg-[#121931]/90 border border-slate-800/90 p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
          <div>
            <h2 className="text-base font-bold text-white">Cola Multimedia</h2>
            <p className="text-xs text-slate-400">
              Sigue avanzando en segundo plano aunque cambies de herramienta
            </p>
          </div>

          {hasFinishedDownloaderJobs && (
            <button
              type="button"
              onClick={() => void clearFinishedJobs('downloader')}
              className="inline-flex items-center gap-1 rounded-xl bg-slate-800/80 hover:bg-slate-800 border border-slate-700/70 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Limpiar</span>
            </button>
          )}
        </div>

        {downloaderJobs.length === 0 ? (
          <div className="py-14 text-center space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[#0B1020] border border-slate-800 flex items-center justify-center mx-auto text-slate-500">
              <Download className="w-5 h-5" />
            </div>
            <p className="text-sm font-medium text-slate-300">Sin descargas recientes</p>
            <p className="text-xs text-slate-500 max-w-xs mx-auto">
              Pega un enlace a la izquierda para encolar videos en paralelo con progreso SSE en
              tiempo real.
            </p>
          </div>
        ) : (
          <div className="space-y-3 max-h-[620px] overflow-y-auto pr-1">
            {downloaderJobs.map((job) => (
              <JobCard key={job.id} job={job} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
