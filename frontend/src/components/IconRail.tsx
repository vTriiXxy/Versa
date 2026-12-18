import {
  Activity,
  ExternalLink,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  LayoutGrid,
  Lock,
  QrCode,
} from 'lucide-react';
import { useVersa } from '../context/VersaContext';
import { TOOLS_REGISTRY } from '../registry/tools';
import type { ToolCategoryId } from '../types/versa';
import { ToolIcon } from './ToolIcon';
import { VersaLogo } from './VersaLogo';

const CATEGORY_RAIL_ITEMS: {
  id: ToolCategoryId;
  label: string;
  icon: typeof Film;
  colorClass: string;
}[] = [
  { id: 'multimedia', label: 'Multimedia & Video', icon: Film, colorClass: 'text-[#15B8DF]' },
  { id: 'documents', label: 'Documentos & PDF', icon: FileText, colorClass: 'text-violet-400' },
  { id: 'images', label: 'Imágenes & Formato', icon: ImageIcon, colorClass: 'text-[#22C883]' },
  { id: 'generators', label: 'Generadores & Útiles', icon: QrCode, colorClass: 'text-emerald-300' },
];

export function IconRail() {
  const {
    auth,
    capabilities,
    activeToolId,
    selectedCategory,
    activeJobsCount,
    jobs,
    sseState,
    navigateHome,
    openTool,
    openLocalFolder,
    lockSession,
    setDrawerOpen,
  } = useVersa();

  const activeTools = TOOLS_REGISTRY.filter((t) => t.availability === 'active');

  return (
    <>
      {/* Desktop Slim 64px Icon Rail */}
      <aside className="hidden md:flex md:flex-col md:w-16 shrink-0 border-r border-slate-800/80 bg-[#080B10] items-center justify-between py-3.5 select-none z-30 overflow-y-auto">
        {/* Top Section: Brand + Categories + Active Tools */}
        <div className="flex flex-col items-center gap-3 w-full">
          <button
            type="button"
            onClick={() => navigateHome('all')}
            title="Versa — Inicio Suite"
            className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
              activeToolId === null && selectedCategory === 'all'
                ? 'bg-[#141B2D] border border-cyan-500/40 shadow-md shadow-cyan-950/40'
                : 'bg-[#101520] border border-slate-800/90 hover:border-slate-700'
            }`}
          >
            <VersaLogo size={24} />
          </button>

          <div className="w-7 h-px bg-slate-800/90" />

          {/* Explore All */}
          <button
            type="button"
            onClick={() => navigateHome('all')}
            title="Todas las herramientas"
            className={`group relative w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
              activeToolId === null && selectedCategory === 'all'
                ? 'bg-[#19202F] text-white border border-slate-700/80'
                : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
            }`}
          >
            {activeToolId === null && selectedCategory === 'all' && (
              <span className="absolute -left-3 w-1 h-5 rounded-r bg-[#15B8DF]" />
            )}
            <LayoutGrid className="w-4.5 h-4.5" />
          </button>

          {/* Category Quick Filters */}
          <div className="flex flex-col items-center gap-1.5">
            {CATEGORY_RAIL_ITEMS.map((cat) => {
              const Icon = cat.icon;
              const isSelected = activeToolId === null && selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => navigateHome(cat.id)}
                  title={cat.label}
                  className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
                    isSelected
                      ? 'bg-[#19202F] border border-slate-700 text-white'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  {isSelected && (
                    <span className="absolute -left-3 w-1 h-5 rounded-r bg-[#15B8DF]" />
                  )}
                  <Icon className={`w-4.5 h-4.5 ${isSelected ? cat.colorClass : ''}`} />
                </button>
              );
            })}
          </div>

          <div className="w-7 h-px bg-slate-800/90" />

          {/* Active Tools Direct Rail Jumps */}
          <div className="flex flex-col items-center gap-1.5">
            {activeTools.map((tool) => {
              const isOpen = activeToolId === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => openTool(tool.id)}
                  title={`Abrir ${tool.name}`}
                  className={`relative w-10 h-10 rounded-xl flex items-center justify-center transition cursor-pointer ${
                    isOpen
                      ? 'bg-cyan-500/15 border border-cyan-500/45 text-[#15B8DF]'
                      : 'text-slate-300 bg-[#121722]/70 border border-slate-800/70 hover:border-cyan-500/40 hover:text-white'
                  }`}
                >
                  {isOpen && (
                    <span className="absolute -left-3 w-1 h-5 rounded-r bg-[#15B8DF]" />
                  )}
                  <ToolIcon name={tool.iconName} className="w-4.5 h-4.5" />
                </button>
              );
            })}
          </div>
        </div>

        {/* Bottom Section: Local Folders, Docs, Lock & Queue Indicator */}
        <div className="flex flex-col items-center gap-2 w-full">
          {capabilities?.allow_open_folder && (
            <>
              <button
                type="button"
                onClick={() => void openLocalFolder('video')}
                title="Abrir carpeta Downloads MP4"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-[#15B8DF] hover:bg-slate-800/60 transition cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => void openLocalFolder('audio')}
                title="Abrir carpeta Downloads MP3"
                className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-[#22C883] hover:bg-slate-800/60 transition cursor-pointer"
              >
                <FolderOpen className="w-4 h-4" />
              </button>
            </>
          )}

          <a
            href="/docs"
            target="_blank"
            rel="noopener noreferrer"
            title="Documentación API OpenAPI (/docs)"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800/60 transition"
          >
            <ExternalLink className="w-4 h-4" />
          </a>

          {auth?.auth_required && (
            <button
              type="button"
              onClick={() => void lockSession()}
              title="Bloquear sesión por PIN"
              className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-rose-300 hover:bg-rose-950/40 transition cursor-pointer"
            >
              <Lock className="w-4 h-4" />
            </button>
          )}

          <div className="w-7 h-px bg-slate-800/90 my-0.5" />

          {/* SSE Status & Queue Count Pill */}
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            title={
              sseState === 'connected'
                ? 'Cola en vivo SSE conectada'
                : 'Reconectando eventos SSE...'
            }
            className={`relative w-10 h-10 rounded-xl flex items-center justify-center border transition cursor-pointer xl:cursor-default ${
              activeJobsCount > 0
                ? 'bg-cyan-500/15 border-cyan-500/40 text-cyan-200'
                : 'bg-[#121722] border-slate-800 text-slate-300'
            }`}
          >
            <Activity className={`w-4 h-4 ${activeJobsCount > 0 ? 'animate-pulse text-[#15B8DF]' : ''}`} />
            <span
              className={`absolute -top-1 -right-1 min-w-4.5 h-4.5 px-1 rounded-full text-[10px] font-bold flex items-center justify-center ${
                activeJobsCount > 0
                  ? 'bg-[#15B8DF] text-slate-950'
                  : sseState === 'connected'
                    ? 'bg-[#22C883] text-slate-950'
                    : 'bg-amber-400 text-slate-950'
              }`}
            >
              {activeJobsCount > 0 ? activeJobsCount : jobs.length}
            </span>
          </button>
        </div>
      </aside>
    </>
  );
}
