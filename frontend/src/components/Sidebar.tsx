import {
  Cpu,
  LayoutGrid,
  Monitor,
  Server,
  Star,
} from 'lucide-react';
import { useVersa } from '../context/VersaContext';
import { TOOL_CATEGORIES, TOOLS_REGISTRY } from '../registry/tools';
import { ToolIcon } from './ToolIcon';
import { VersaLogo } from './VersaLogo';

export function Sidebar() {
  const {
    activeToolId,
    selectedCategory,
    favorites,
    capabilities,
    navigateHome,
    openTool,
  } = useVersa();

  const favoriteTools = TOOLS_REGISTRY.filter((t) => favorites.includes(t.id));
  const activeTools = TOOLS_REGISTRY.filter((t) => t.availability === 'active');

  return (
    <aside className="hidden lg:flex lg:flex-col lg:w-68 shrink-0 border-r border-slate-800/80 bg-[#0D1326]/85 backdrop-blur-xl">
      {/* Brand Header */}
      <button
        type="button"
        onClick={() => navigateHome('all')}
        className="flex items-center gap-3.5 px-6 py-5 border-b border-slate-800/70 text-left hover:bg-slate-800/20 transition cursor-pointer"
      >
        <div className="w-10 h-10 rounded-xl bg-[#141B34] border border-indigo-500/30 flex items-center justify-center shadow-md shadow-indigo-950/60 shrink-0">
          <VersaLogo size={26} />
        </div>
        <div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-extrabold tracking-tight text-white">Versa</span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-cyan-500/15 text-[#15B8DF] border border-cyan-500/25">
              v{capabilities?.version || '1.0'}
            </span>
          </div>
          <p className="text-[10px] font-semibold tracking-[0.18em] text-slate-400 uppercase">
            Daily Utility Suite
          </p>
        </div>
      </button>

      {/* Main Nav */}
      <nav className="flex-1 overflow-y-auto px-3.5 py-4 space-y-6">
        {/* Explore / Categories */}
        <div>
          <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Explorador
          </p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => navigateHome('all')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
                activeToolId === null && selectedCategory === 'all'
                  ? 'bg-gradient-to-r from-[#15B8DF]/15 to-[#6F2FD8]/15 text-white border border-cyan-500/25'
                  : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <LayoutGrid className="w-4 h-4 text-[#15B8DF]" />
                <span>Todas las utilidades</span>
              </span>
              <span className="text-xs text-slate-500">{TOOLS_REGISTRY.length}</span>
            </button>

            {TOOL_CATEGORIES.map((cat) => {
              const isSelected = activeToolId === null && selectedCategory === cat.id;
              const count = TOOLS_REGISTRY.filter((t) => t.category === cat.id).length;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => navigateHome(cat.id)}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition cursor-pointer ${
                    isSelected
                      ? 'bg-slate-800/80 text-white border border-slate-700/70 font-medium'
                      : 'text-slate-400 hover:bg-slate-800/40 hover:text-slate-200'
                  }`}
                >
                  <span>{cat.label}</span>
                  <span className="text-xs text-slate-500">{count}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Favorites */}
        {favoriteTools.length > 0 && (
          <div>
            <p className="px-3 mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
              <span>Favoritos</span>
            </p>
            <div className="space-y-1">
              {favoriteTools.map((tool) => {
                const isActive = activeToolId === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => openTool(tool.id)}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-sm transition cursor-pointer ${
                      isActive
                        ? 'bg-[#15B8DF]/15 text-cyan-200 border border-[#15B8DF]/35 font-medium'
                        : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <ToolIcon name={tool.iconName} className="w-4 h-4 text-[#15B8DF] shrink-0" />
                      <span className="truncate">{tool.name}</span>
                    </span>
                    {tool.availability !== 'active' && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                        {tool.phaseLabel}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Active Utilities Direct Jump */}
        <div>
          <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Herramientas Activas
          </p>
          <div className="space-y-1">
            {activeTools.map((tool) => {
              const isActive = activeToolId === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => openTool(tool.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition cursor-pointer ${
                    isActive
                      ? 'bg-gradient-to-r from-[#15B8DF]/20 to-[#22C883]/10 text-white border border-[#15B8DF]/40 font-medium'
                      : 'text-slate-300 hover:bg-slate-800/50 hover:text-white'
                  }`}
                >
                  <ToolIcon name={tool.iconName} className="w-4 h-4 text-[#22C883] shrink-0" />
                  <span className="truncate">{tool.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Footer Environment Card */}
      <div className="p-4 border-t border-slate-800/70">
        <div className="rounded-2xl bg-[#131A33]/90 border border-slate-800 p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-slate-200">
              {capabilities?.mode === 'server' ? (
                <Server className="w-3.5 h-3.5 text-[#6F2FD8]" />
              ) : (
                <Monitor className="w-3.5 h-3.5 text-[#22C883]" />
              )}
              <span>{capabilities?.mode === 'server' ? 'Modo Servidor' : 'Modo PC Local'}</span>
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                capabilities?.engines.ffmpeg.available
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25'
                  : 'bg-amber-500/15 text-amber-300 border border-amber-500/25'
              }`}
            >
              {capabilities?.engines.ffmpeg.available ? 'FFmpeg OK' : 'Sin FFmpeg'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Cpu className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="truncate">
              JS:{' '}
              {capabilities?.engines.js_runtimes.length
                ? capabilities.engines.js_runtimes.join(', ')
                : 'estándar'}
            </span>
          </div>
        </div>
      </div>
    </aside>
  );
}
