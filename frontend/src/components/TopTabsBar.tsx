import {
  Activity,
  FolderOpen,
  LayoutGrid,
  PanelRight,
  PanelRightClose,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useVersa } from '../context/VersaContext';
import { getToolById } from '../registry/tools';
import { ToolIcon } from './ToolIcon';
import { VersaLogo } from './VersaLogo';

export function TopTabsBar() {
  const {
    capabilities,
    activeToolId,
    openTabs,
    jobs,
    activeJobsCount,
    sseState,
    isQueueDocked,
    navigateHome,
    openTool,
    closeTab,
    toggleQueueDocked,
    setDrawerOpen,
    setCommandOpen,
    openLocalFolder,
  } = useVersa();

  const runningToolIds = new Set(
    jobs.filter((j) => j.status === 'running' || j.status === 'queued').map((j) => j.tool_id),
  );

  return (
    <header className="sticky top-0 z-30 h-12 border-b border-slate-800/80 bg-[#0D111A]/95 backdrop-blur-xl px-3 sm:px-4 flex items-center justify-between gap-2">
      {/* Left: Mobile Logo + Open Tool Tabs Strip */}
      <div className="flex items-center gap-1.5 min-w-0 flex-1 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => navigateHome()}
          className="md:hidden flex items-center gap-1.5 px-2 py-1 rounded-lg shrink-0 cursor-pointer"
        >
          <VersaLogo size={22} />
        </button>

        {/* Pinned Home Tab */}
        <button
          type="button"
          onClick={() => navigateHome()}
          className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-semibold border transition shrink-0 cursor-pointer ${
            activeToolId === null
              ? 'bg-[#19202F] border-slate-700/90 text-white shadow-sm'
              : 'bg-transparent border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5 text-[#15B8DF]" />
          <span>Inicio Suite</span>
        </button>

        {/* Dynamic Open Tool Tabs */}
        {openTabs.map((toolId) => {
          const tool = getToolById(toolId);
          if (!tool) return null;
          const isActive = activeToolId === tool.id;
          const hasRunningJob = runningToolIds.has(tool.id);

          return (
            <div
              key={tool.id}
              onClick={() => openTool(tool.id)}
              className={`group inline-flex items-center gap-2 pl-3 pr-2 py-1.5 rounded-lg text-xs font-semibold border transition shrink-0 cursor-pointer ${
                isActive
                  ? 'bg-[#19202F] border-cyan-500/35 text-white shadow-sm'
                  : 'bg-[#121722]/60 border-slate-800/60 text-slate-400 hover:text-slate-200 hover:border-slate-700'
              }`}
            >
              <ToolIcon
                name={tool.iconName}
                className={`w-3.5 h-3.5 ${isActive ? 'text-[#15B8DF]' : 'text-slate-400'}`}
              />
              <span className="whitespace-nowrap">{tool.name}</span>
              {hasRunningJob && (
                <span className="w-1.5 h-1.5 rounded-full bg-[#15B8DF] animate-pulse" />
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  closeTab(tool.id);
                }}
                title="Cerrar pestaña"
                className="rounded p-0.5 text-slate-500 hover:text-white hover:bg-slate-700/70 transition cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}

        {/* Quick Open New Tab / Command Palette */}
        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          title="Abrir herramienta o buscar (Ctrl + K)"
          className="inline-flex items-center justify-center w-7 h-7 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {/* Right: Search Trigger + Local Quick Folders + Queue Dock Toggle */}
      <div className="flex items-center gap-2 shrink-0">
        {capabilities?.allow_open_folder && (
          <div className="hidden lg:flex items-center gap-1">
            <button
              type="button"
              onClick={() => void openLocalFolder('video')}
              title="Abrir carpeta Downloads MP4"
              className="inline-flex items-center gap-1 rounded-lg bg-[#121722] hover:bg-[#19202F] border border-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#15B8DF]" />
              <span>MP4</span>
            </button>
            <button
              type="button"
              onClick={() => void openLocalFolder('audio')}
              title="Abrir carpeta Downloads MP3"
              className="inline-flex items-center gap-1 rounded-lg bg-[#121722] hover:bg-[#19202F] border border-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:text-white transition cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5 text-[#22C883]" />
              <span>MP3</span>
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setCommandOpen(true)}
          className="flex items-center gap-2 rounded-lg bg-[#121722] hover:bg-[#19202F] border border-slate-800 px-2.5 py-1.5 text-xs text-slate-300 transition cursor-pointer"
          title="Paleta de comandos rápida (Ctrl + K)"
        >
          <Search className="w-3.5 h-3.5 text-[#15B8DF]" />
          <span className="hidden sm:inline text-slate-400">Buscar</span>
          <kbd className="hidden sm:inline-block rounded bg-slate-800 px-1.5 py-0.5 text-[10px] font-mono text-slate-300">
            Ctrl K
          </kbd>
        </button>

        {/* Desktop (>= xl): Toggle Docked Queue Panel */}
        <button
          type="button"
          onClick={toggleQueueDocked}
          title={isQueueDocked ? 'Ocultar monitor lateral de cola' : 'Acoplar monitor de cola'}
          className={`hidden xl:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
            isQueueDocked
              ? 'bg-[#19202F] border-cyan-500/35 text-cyan-100'
              : 'bg-[#121722] border-slate-800 text-slate-300 hover:text-white'
          }`}
        >
          {isQueueDocked ? (
            <PanelRightClose className="w-3.5 h-3.5 text-[#15B8DF]" />
          ) : (
            <PanelRight className="w-3.5 h-3.5 text-slate-400" />
          )}
          <span>Cola</span>
          <span
            className={`px-1.5 rounded-full text-[11px] font-bold ${
              activeJobsCount > 0
                ? 'bg-[#15B8DF] text-slate-950'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            {activeJobsCount > 0 ? activeJobsCount : jobs.length}
          </span>
        </button>

        {/* Mobile / Tablet (< xl): Open Slide-Over Queue Drawer */}
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="xl:hidden inline-flex items-center gap-1.5 rounded-lg bg-[#121722] border border-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 cursor-pointer"
        >
          <Activity
            className={`w-3.5 h-3.5 ${
              activeJobsCount > 0
                ? 'text-[#15B8DF] animate-pulse'
                : sseState === 'connected'
                  ? 'text-[#22C883]'
                  : 'text-amber-400'
            }`}
          />
          <span>{activeJobsCount > 0 ? activeJobsCount : jobs.length}</span>
        </button>
      </div>
    </header>
  );
}
