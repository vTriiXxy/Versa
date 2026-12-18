import { useMemo, useState } from 'react';
import {
  Activity,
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
    <div className="rounded-xl bg-[#121722] border border-slate-800/90 p-3.5 space-y-2.5 transition hover:border-slate-700/80">
      <div className="flex items-start gap-2.5">
        {job.thumbnail && (
          <img
            src={job.thumbnail}
            alt=""
            className="w-14 h-10 rounded-lg object-cover border border-slate-800 shrink-0"
          />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#15B8DF] truncate">
              {job.tool_name}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold shrink-0 ${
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

          <h4 className="text-xs font-semibold text-white truncate mt-0.5">
            {job.title || job.filename || job.input_summary}
          </h4>
          <p className="text-[11px] text-slate-400 truncate">{job.status_message}</p>
        </div>
      </div>

      {/* Progress Bar */}
      {(isRunning || job.percent > 0) && (
        <div className="space-y-1">
          <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                job.status === 'completed'
                  ? 'bg-[#22C883]'
                  : job.status === 'failed'
                    ? 'bg-rose-500'
                    : 'bg-[#15B8DF]'
              }`}
              style={{ width: `${Math.max(2, Math.min(100, job.percent))}%` }}
            />
          </div>

          <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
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
              {speedText && etaText ? ` • ${etaText}` : ''}
            </span>
          </div>
        </div>
      )}

      {/* Error Detail */}
      {job.error_message && job.status !== 'completed' && (
        <p className="rounded-lg bg-rose-950/40 border border-rose-500/25 px-2.5 py-1.5 text-[11px] text-rose-200">
          {job.error_message}
        </p>
      )}

      {/* Actions Row */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <button
          type="button"
          onClick={() => setShowLogs((prev) => !prev)}
          className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          {showLogs ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          <span>Logs ({job.logs.length})</span>
        </button>

        <div className="flex items-center gap-1.5">
          {isRunning && (
            <button
              type="button"
              onClick={() => void cancelJob(job.id)}
              className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 px-2 py-1 text-[11px] font-medium text-rose-200 transition cursor-pointer"
            >
              <Ban className="w-3 h-3" />
              <span>Cancelar</span>
            </button>
          )}

          {job.status === 'completed' && job.download_url && (
            <a
              href={withTokenUrl(job.download_url)}
              download
              className="inline-flex items-center gap-1 rounded-lg bg-[#22C883]/15 hover:bg-[#22C883]/25 border border-[#22C883]/35 px-2 py-1 text-[11px] font-semibold text-emerald-200 transition"
            >
              <Download className="w-3 h-3" />
              <span>Guardar</span>
            </a>
          )}

          {job.status === 'completed' && capabilities?.allow_open_folder && job.tool_id === 'downloader' && (
            <button
              type="button"
              onClick={() => void openLocalFolder(modeFolder)}
              className="inline-flex items-center gap-1 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 px-2 py-1 text-[11px] font-medium text-slate-200 transition cursor-pointer"
              title="Abrir carpeta en el sistema"
            >
              <FolderOpen className="w-3 h-3 text-[#15B8DF]" />
              <span>Carpeta</span>
            </button>
          )}
        </div>
      </div>

      {showLogs && job.logs.length > 0 && (
        <div className="rounded-lg bg-[#080B10] border border-slate-800/90 p-2 max-h-28 overflow-y-auto font-mono text-[11px] text-slate-400 space-y-1">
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

type QueueFilter = 'all' | 'active' | 'current_tool';

export function QueueMonitorContent({ onClose }: { onClose?: () => void }) {
  const { jobs, activeJobsCount, activeToolId, sseState, clearFinishedJobs } = useVersa();
  const [filter, setFilter] = useState<QueueFilter>('all');

  const filteredJobs = useMemo(() => {
    if (filter === 'active') {
      return jobs.filter((j) => j.status === 'queued' || j.status === 'running');
    }
    if (filter === 'current_tool' && activeToolId) {
      return jobs.filter((j) => j.tool_id === activeToolId);
    }
    return jobs;
  }, [activeToolId, filter, jobs]);

  const hasFinished = jobs.some(
    (j) => j.status === 'completed' || j.status === 'failed' || j.status === 'cancelled',
  );

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="px-4 py-3.5 border-b border-slate-800/80 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                sseState === 'connected'
                  ? 'bg-[#22C883] shadow-[0_0_8px_#22C883]'
                  : 'bg-amber-400 animate-pulse'
              }`}
            />
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-200 truncate">
              Cola en Vivo (SSE)
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            {hasFinished && (
              <button
                type="button"
                onClick={() => void clearFinishedJobs()}
                title="Limpiar tareas finalizadas"
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700/70 px-2 py-1 text-[11px] text-slate-300 hover:text-white transition cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Limpiar</span>
              </button>
            )}
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
              filter === 'all'
                ? 'bg-[#19202F] text-white border border-slate-700/80'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Todas ({jobs.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('active')}
            className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
              filter === 'active'
                ? 'bg-[#19202F] text-[#15B8DF] border border-cyan-500/30'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Activas ({activeJobsCount})
          </button>
          {activeToolId && (
            <button
              type="button"
              onClick={() => setFilter('current_tool')}
              className={`px-2.5 py-1 rounded-lg font-medium transition cursor-pointer ${
                filter === 'current_tool'
                  ? 'bg-[#19202F] text-white border border-slate-700/80'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Pestaña
            </button>
          )}
        </div>
      </div>

      {/* Job Feed */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
        {filteredJobs.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center px-4 py-12">
            <div className="w-11 h-11 rounded-2xl bg-[#121722] border border-slate-800 flex items-center justify-center mb-3 text-slate-500">
              <Activity className="w-5 h-5" />
            </div>
            <p className="text-xs font-semibold text-slate-300">Cola despejada</p>
            <p className="text-[11px] text-slate-500 mt-1 max-w-[220px] leading-relaxed">
              Las descargas y conversiones en paralelo aparecerán aquí en tiempo real mientras
              trabajas en otras pestañas.
            </p>
          </div>
        ) : (
          filteredJobs.map((job) => <JobCard key={job.id} job={job} />)
        )}
      </div>
    </div>
  );
}

export function DockedQueuePanel() {
  const { isQueueDocked } = useVersa();
  if (!isQueueDocked) return null;

  return (
    <aside className="hidden xl:flex xl:flex-col xl:w-88 shrink-0 border-l border-slate-800/80 bg-[#0D111A]/85 backdrop-blur-xl min-h-0">
      <QueueMonitorContent />
    </aside>
  );
}
