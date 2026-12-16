import {
  Activity,
  ChevronLeft,
  ExternalLink,
  FolderOpen,
  Lock,
  Search,
} from 'lucide-react';
import { useVersa } from '../context/VersaContext';
import { getToolById } from '../registry/tools';
import { VersaLogo } from './VersaLogo';

export function Topbar() {
  const {
    auth,
    capabilities,
    activeToolId,
    activeJobsCount,
    jobs,
    sseState,
    navigateHome,
    setCommandOpen,
    setDrawerOpen,
    openLocalFolder,
    lockSession,
  } = useVersa();

  const currentTool = activeToolId ? getToolById(activeToolId) : null;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#0B1020]/80 backdrop-blur-xl px-4 sm:px-7 py-3.5">
      <div className="flex items-center justify-between gap-3">
        {/* Left Breadcrumb / Mobile Brand */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => navigateHome('all')}
            className="lg:hidden flex items-center gap-2 shrink-0 cursor-pointer"
          >
            <VersaLogo size={28} />
            <span className="font-extrabold text-white">Versa</span>
          </button>

          {currentTool ? (
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => navigateHome('all')}
                className="inline-flex items-center gap-1 rounded-lg bg-slate-800/70 hover:bg-slate-800 border border-slate-700/60 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Suite</span>
              </button>
              <span className="text-slate-600">/</span>
              <span className="text-sm font-semibold text-white truncate">{currentTool.name}</span>
            </div>
          ) : (
            <div className="hidden lg:flex items-center gap-2 text-xs text-slate-400">
              <span
                className={`inline-block w-2 h-2 rounded-full ${
                  sseState === 'connected'
                    ? 'bg-[#22C883] shadow-[0_0_8px_#22C883]'
                    : 'bg-amber-400 animate-pulse'
                }`}
              />
              <span>
                {sseState === 'connected'
                  ? 'Motor de eventos SSE en tiempo real conectado'
                  : 'Sincronizando eventos SSE...'}
              </span>
            </div>
          )}
        </div>

        {/* Center / Right Quick Actions */}
        <div className="flex items-center gap-2.5">
          {/* Command Palette Trigger */}
          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="flex items-center gap-3 rounded-xl bg-[#131930] hover:bg-[#18203D] border border-slate-700/70 px-3.5 py-2 text-xs text-slate-300 transition cursor-pointer"
            title="Buscar herramienta o acción rápida (Ctrl + K)"
          >
            <Search className="w-3.5 h-3.5 text-[#15B8DF]" />
            <span className="hidden sm:inline text-slate-400">Buscar herramienta...</span>
            <kbd className="hidden sm:inline-block rounded bg-slate-800/90 border border-slate-700 px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
              Ctrl K
            </kbd>
          </button>

          {/* Local Mode Quick Folders */}
          {capabilities?.allow_open_folder && (
            <div className="hidden md:flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => openLocalFolder('video')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#131930]/80 hover:bg-slate-800 border border-slate-800 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
                title="Abrir carpeta local Downloads MP4"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#15B8DF]" />
                <span>MP4</span>
              </button>
              <button
                type="button"
                onClick={() => openLocalFolder('audio')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#131930]/80 hover:bg-slate-800 border border-slate-800 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
                title="Abrir carpeta local Downloads MP3"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#22C883]" />
                <span>MP3</span>
              </button>
            </div>
          )}

          {/* OpenAPI Docs */}
          <a
            href="/docs"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-[#131930]/80 hover:bg-slate-800 border border-slate-800 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white transition"
            title="Documentación interactiva OpenAPI / Swagger"
          >
            <span>API</span>
            <ExternalLink className="w-3 h-3 text-slate-400" />
          </a>

          {/* Global Job Queue Drawer Button */}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className={`relative inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold border transition cursor-pointer ${
              activeJobsCount > 0
                ? 'bg-gradient-to-r from-[#15B8DF]/20 to-[#6F2FD8]/25 border-[#15B8DF]/50 text-cyan-100 shadow-lg shadow-cyan-950/30'
                : 'bg-[#131930] hover:bg-[#18203D] border-slate-700/70 text-slate-200'
            }`}
            title="Abrir bandeja global de tareas en segundo plano"
          >
            <Activity
              className={`w-3.5 h-3.5 ${
                activeJobsCount > 0 ? 'text-[#15B8DF] animate-pulse' : 'text-slate-400'
              }`}
            />
            <span className="hidden sm:inline">Tareas</span>
            <span
              className={`px-1.5 py-0.2 rounded-full text-[11px] ${
                activeJobsCount > 0
                  ? 'bg-[#15B8DF] text-slate-950 font-bold'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              {activeJobsCount > 0 ? activeJobsCount : jobs.length}
            </span>
          </button>

          {/* Lock button if PIN security is active */}
          {auth?.auth_required && (
            <button
              type="button"
              onClick={() => void lockSession()}
              className="inline-flex items-center justify-center rounded-xl bg-[#131930] hover:bg-rose-950/50 border border-slate-700/70 hover:border-rose-500/40 p-2 text-slate-400 hover:text-rose-300 transition cursor-pointer"
              title="Bloquear sesión por PIN"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
