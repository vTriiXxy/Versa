import { useState } from 'react';
import {
  Ban,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  FolderOpen,
  Loader2,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { useVersa } from '../context/VersaContext';
import { withTokenUrl } from '../lib/api';
import { formatBytes, formatEta, formatSpeed, statusLabel } from '../lib/format';
import type { VersaJob } from '../types/versa';

export function JobCard({ job }: { job: VersaJob }) {
  const { capabilities, cancelJob, openLocalFolder } = useVersa();
  const [showLogs, setShowLogs] = useState(false);

  const isRunning = job.status === 'running' || job.status === 'queued';
  const speedText = formatSpeed(job.speed);
  const etaText = formatEta(job.eta);
  const modeFolder =
    job.params?.mode === 'audio' ? ('audio' as const) : ('video' as const);

  return (
    <div className="rounded-2xl bg-[#0F152B] border border-slate-800/90 p-4 space-y-3 transition hover:border-slate-700/80">
      <div className="flex items-start gap-3">
        {job.thumbnail && (
          <img
            src={job.thumbnail}
            alt=""
            className="w-16 h-11 rounded-lg object-cover border border-slate-800 shrink-0"
          />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#15B8DF]">
              {job.tool_name}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                job.status === 'completed'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                  : job.status === 'running'
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : job.status === 'queued'
                      ? 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/25'
                      : job.status === 'failed'
                        ? 'bg-rose-500/15 text-rose-300 border border-rose-500/25'
                        : 'bg-slate-800 text-slate-400'
              }`}
            >
              {job.status === 'running' && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
              {job.status === 'queued' && <Clock className="w-2.5 h-2.5" />}
              {job.status === 'completed' && <CheckCircle2 className="w-2.5 h-2.5" />}
              {job.status === 'failed' && <XCircle className="w-2.5 h-2.5" />}
              {job.status === 'cancelled' && <Ban className="w-2.5 h-2.5" />}
              <span>{statusLabel(job.status)}</span>
            </span>
          </div>

          <h4 className="text-sm font-semibold text-white truncate mt-0.5">
            {job.title || job.filename || job.input_summary}
          </h4>
          <p className="text-xs text-slate-400 truncate">{job.status_message}</p>
        </div>
      </div>

      {/* Progress Bar */}
      {(isRunning || job.percent > 0) && (
        <div className="space-y-1.5">
          <div className="h-2 w-full rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                job.status === 'completed'
                  ? 'bg-[#22C883]'
                  : job.status === 'failed'
                    ? 'bg-rose-500'
                    : 'bg-gradient-to-r from-[#15B8DF] via-[#6F2FD8] to-[#22C883]'
              }`}
              style={{ width: `${Math.max(2, Math.min(100, job.percent))}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>
              {job.percent.toFixed(1)}%
              {job.downloaded_bytes
                ? ` • ${formatBytes(job.downloaded_bytes)}${
                    job.total_bytes ? ` / ${formatBytes(job.total_bytes)}` : ''
                  }`
                : ''}
            </span>
            <span>
              {speedText}
              {speedText && etaText ? ` • ETA ${etaText}` : ''}
            </span>
          </div>
        </div>
      )}

      {/* Error Detail */}
      {job.error_message && job.status !== 'completed' && (
        <p className="rounded-xl bg-rose-950/40 border border-rose-500/25 px-3 py-2 text-xs text-rose-200">
          {job.error_message}
        </p>
      )}

      {/* Actions Row */}
      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => setShowLogs((prev) => !prev)}
          className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          {showLogs ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          <span>Detalles ({job.logs.length})</span>
        </button>

        <div className="flex items-center gap-2">
          {isRunning && (
            <button
              type="button"
              onClick={() => void cancelJob(job.id)}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 px-2.5 py-1 text-xs font-medium text-rose-200 transition cursor-pointer"
            >
              <Ban className="w-3 h-3" />
              <span>Cancelar</span>
            </button>
          )}

          {job.status === 'completed' && job.download_url && (
            <a
              href={withTokenUrl(job.download_url)}
              download
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#22C883]/20 hover:bg-[#22C883]/30 border border-[#22C883]/40 px-2.5 py-1 text-xs font-semibold text-emerald-200 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Guardar archivo</span>
            </a>
          )}

          {job.status === 'completed' && capabilities?.allow_open_folder && job.tool_id === 'downloader' && (
            <button
              type="button"
              onClick={() => void openLocalFolder(modeFolder)}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-200 transition cursor-pointer"
              title="Abrir carpeta en el sistema"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#15B8DF]" />
              <span>Carpeta</span>
            </button>
          )}
        </div>
      </div>

      {showLogs && job.logs.length > 0 && (
        <div className="rounded-xl bg-[#080C18] border border-slate-800/80 p-2.5 max-h-32 overflow-y-auto font-mono text-[11px] text-slate-400 space-y-1">
          {job.logs.map((line, i) => (
            <div key={`${job.id}-log-${i}`} className="leading-relaxed">
              • {line}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function JobDrawer() {
  const { isDrawerOpen, setDrawerOpen, jobs, activeJobsCount, clearFinishedJobs } = useVersa();

  if (!isDrawerOpen) return null;

  const hasFinished = jobs.some(
    (j) => j.status === 'completed' || j.status === 'failed' || j.status === 'cancelled',
  );

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-slate-950/65 backdrop-blur-xs"
      onClick={() => setDrawerOpen(false)}
    >
      <div
        className="w-full max-w-md h-full bg-[#11172D] border-l border-slate-800 shadow-2xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800">
          <div>
            <h3 className="text-base font-bold text-white">Bandeja Global de Tareas</h3>
            <p className="text-xs text-slate-400">
              {activeJobsCount > 0
                ? `${activeJobsCount} tarea(s) ejecutándose en segundo plano`
                : 'Cola sincronizada en tiempo real vía SSE'}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {hasFinished && (
              <button
                type="button"
                onClick={() => void clearFinishedJobs()}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700/70 px-2.5 py-1.5 text-xs text-slate-300 hover:text-white transition cursor-pointer"
                title="Limpiar tareas finalizadas"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Limpiar</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setDrawerOpen(false)}
              className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {jobs.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6 py-12">
              <div className="w-12 h-12 rounded-2xl bg-slate-800/60 border border-slate-700/50 flex items-center justify-center mb-3 text-slate-400">
                <Clock className="w-5 h-5" />
              </div>
              <p className="text-sm font-medium text-slate-300">No hay tareas registradas</p>
              <p className="text-xs text-slate-500 mt-1">
                Cuando inicies descargas o conversiones pesadas, podrás monitorearlas desde aquí sin
                importar en qué herramienta estés trabajando.
              </p>
            </div>
          ) : (
            jobs.map((job) => <JobCard key={job.id} job={job} />)
          )}
        </div>
      </div>
    </div>
  );
}
