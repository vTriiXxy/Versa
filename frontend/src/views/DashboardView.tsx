import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Cpu,
  Search,
  Server,
  Star,
  Zap,
} from 'lucide-react';
import { ToolIcon } from '../components/ToolIcon';
import { useVersa } from '../context/VersaContext';
import { TOOL_CATEGORIES, TOOLS_REGISTRY } from '../registry/tools';
import type { ToolDefinition } from '../types/versa';

function ToolCard({ tool }: { tool: ToolDefinition }) {
  const { favorites, toggleFavorite, openTool, openTabs } = useVersa();
  const isFav = favorites.includes(tool.id);
  const isActive = tool.availability === 'active';
  const isOpenInTab = openTabs.includes(tool.id);

  const accentBorder =
    tool.accent === 'cyan'
      ? 'hover:border-[#15B8DF]/55'
      : tool.accent === 'emerald'
        ? 'hover:border-[#22C883]/55'
        : 'hover:border-violet-500/55';

  const iconBg =
    tool.accent === 'cyan'
      ? 'bg-cyan-500/12 text-[#15B8DF] border-cyan-500/25'
      : tool.accent === 'emerald'
        ? 'bg-emerald-500/12 text-[#22C883] border-emerald-500/25'
        : 'bg-violet-500/15 text-violet-300 border-violet-500/30';

  const categoryColor =
    tool.accent === 'cyan'
      ? 'text-[#15B8DF]'
      : tool.accent === 'emerald'
        ? 'text-[#22C883]'
        : 'text-violet-300';

  return (
    <div
      onClick={() => openTool(tool.id)}
      className={`group relative rounded-2xl bg-[#121722] border border-slate-800/90 p-4 sm:p-5 flex flex-col justify-between transition duration-200 cursor-pointer ${
        isActive
          ? `${accentBorder} hover:bg-[#151C2A] shadow-lg shadow-black/20`
          : 'opacity-75 hover:opacity-100 hover:border-slate-700/80'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-3 mb-3.5">
          <div className={`w-10 h-10 rounded-xl border flex items-center justify-center ${iconBg}`}>
            <ToolIcon name={tool.iconName} className="w-5 h-5" />
          </div>

          <div className="flex items-center gap-1.5">
            {isActive ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 border border-emerald-500/25 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-[#22C883]" />
                {isOpenInTab ? 'Abierta' : 'Activa'}
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-slate-800/90 border border-slate-700/80 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
                {tool.phaseLabel}
              </span>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleFavorite(tool.id);
              }}
              className="rounded-lg p-1 text-slate-500 hover:text-amber-400 hover:bg-slate-800/70 transition cursor-pointer"
              title={isFav ? 'Quitar de favoritos' : 'Fijar en favoritos'}
            >
              <Star className={`w-3.5 h-3.5 ${isFav ? 'text-amber-400 fill-amber-400' : ''}`} />
            </button>
          </div>
        </div>

        <span className={`text-[10px] font-bold uppercase tracking-wider ${categoryColor}`}>
          {TOOL_CATEGORIES.find((c) => c.id === tool.category)?.label}
        </span>
        <h3 className="text-sm sm:text-base font-bold text-white mt-0.5 group-hover:text-cyan-100 transition">
          {tool.name}
        </h3>
        <p className="text-xs text-slate-400 leading-relaxed mt-1">{tool.description}</p>
      </div>

      <div className="flex items-center justify-between pt-3.5 mt-4 border-t border-slate-800/80 text-[11px]">
        <span className="inline-flex items-center gap-1 text-slate-400">
          {tool.executionMode === 'client' ? (
            <>
              <Zap className="w-3.5 h-3.5 text-[#22C883]" />
              <span>0 ms (Navegador)</span>
            </>
          ) : (
            <>
              <Server className="w-3.5 h-3.5 text-[#15B8DF]" />
              <span>Motor Python</span>
            </>
          )}
        </span>

        <span
          className={`inline-flex items-center gap-0.5 font-semibold ${
            isActive ? 'text-[#15B8DF] group-hover:translate-x-0.5 transition' : 'text-slate-500'
          }`}
        >
          <span>{isActive ? 'Abrir pestaña' : 'Próximamente'}</span>
          {isActive && <ArrowUpRight className="w-3.5 h-3.5" />}
        </span>
      </div>
    </div>
  );
}

export function DashboardView() {
  const { selectedCategory, navigateHome, capabilities, favorites } = useVersa();
  const [filterText, setFilterText] = useState('');

  const filteredTools = useMemo(() => {
    const clean = filterText.trim().toLowerCase();
    return TOOLS_REGISTRY.filter((tool) => {
      if (selectedCategory !== 'all' && tool.category !== selectedCategory) {
        return false;
      }
      if (!clean) return true;
      const haystack = `${tool.name} ${tool.shortName} ${tool.description} ${tool.keywords.join(' ')}`.toLowerCase();
      return clean.split(/\s+/).every((word) => haystack.includes(word));
    });
  }, [filterText, selectedCategory]);

  const favoriteTools = useMemo(
    () => filteredTools.filter((t) => favorites.includes(t.id)),
    [favorites, filteredTools],
  );
  const activeTools = filteredTools.filter((t) => t.availability === 'active');
  const upcomingTools = filteredTools.filter((t) => t.availability !== 'active');

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Compact Workspace Header + Inline Filter + Diagnostics */}
      <section className="rounded-2xl bg-[#121722]/90 border border-slate-800/90 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg sm:text-xl font-extrabold tracking-tight text-white">
                Estación de Utilidades Versa
              </h1>
              {capabilities && (
                <span className="px-2 py-0.5 rounded-md bg-cyan-500/12 border border-cyan-500/25 text-[10px] font-bold uppercase text-[#15B8DF]">
                  {capabilities.mode}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Abre herramientas en pestañas independientes mientras la cola SSE sigue visible en tu estación
            </p>
          </div>

          <div className="w-full md:w-76">
            <div className="relative">
              <Search className="w-4 h-4 text-[#15B8DF] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filtrar (mp4, pdf, word, qr)..."
                className="w-full rounded-xl bg-[#0B0E14] border border-slate-800 pl-9 pr-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-[#15B8DF]"
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800/80">
          {/* Category Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => navigateHome('all')}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                selectedCategory === 'all'
                  ? 'bg-[#15B8DF] text-slate-950'
                  : 'bg-[#0B0E14] text-slate-300 hover:text-white border border-slate-800'
              }`}
            >
              Todas ({TOOLS_REGISTRY.length})
            </button>

            {TOOL_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => navigateHome(cat.id)}
                className={`px-3 py-1 rounded-lg text-xs font-medium transition cursor-pointer ${
                  selectedCategory === cat.id
                    ? 'bg-[#15B8DF] text-slate-950 font-semibold'
                    : 'bg-[#0B0E14] text-slate-400 hover:text-slate-200 border border-slate-800'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          {/* Inline System Diagnostics */}
          {capabilities && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
              <Cpu className="w-3.5 h-3.5 text-[#15B8DF]" />
              <span className="px-2 py-0.5 rounded bg-[#0B0E14] border border-slate-800">
                FFmpeg:{' '}
                <strong className={capabilities.engines.ffmpeg.available ? 'text-[#22C883]' : 'text-amber-400'}>
                  {capabilities.engines.ffmpeg.available ? 'OK' : 'N/A'}
                </strong>
              </span>
              <span className="px-2 py-0.5 rounded bg-[#0B0E14] border border-slate-800">
                yt-dlp:{' '}
                <strong className={capabilities.engines.yt_dlp ? 'text-[#22C883]' : 'text-amber-400'}>
                  {capabilities.engines.yt_dlp ? 'OK' : 'N/A'}
                </strong>
              </span>
              <span className="px-2 py-0.5 rounded bg-[#0B0E14] border border-slate-800">
                PyMuPDF:{' '}
                <strong className={capabilities.engines.pymupdf ? 'text-[#22C883]' : 'text-amber-400'}>
                  {capabilities.engines.pymupdf ? 'OK' : 'N/A'}
                </strong>
              </span>
              <span className="px-2 py-0.5 rounded bg-[#0B0E14] border border-slate-800">
                Office:{' '}
                <strong className={capabilities.engines.office_to_pdf.available ? 'text-[#22C883]' : 'text-slate-400'}>
                  {capabilities.engines.office_to_pdf.provider === 'ms_office' ||
                  capabilities.engines.office_to_pdf.provider === 'ms_word'
                    ? 'MS Office'
                    : capabilities.engines.office_to_pdf.provider === 'libreoffice'
                      ? 'LibreOffice'
                      : 'N/A'}
                </strong>
              </span>
            </div>
          )}
        </div>
      </section>

      {/* Pinned Favorites Strip if distinct */}
      {favoriteTools.length > 0 && selectedCategory === 'all' && !filterText.trim() && (
        <section className="space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
            <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
            <span>Fijadas en favoritos</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {favoriteTools.map((tool) => (
              <ToolCard key={`fav-${tool.id}`} tool={tool} />
            ))}
          </div>
        </section>
      )}

      {/* Active Utilities */}
      {activeTools.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
              Herramientas Listas
            </h2>
            <span className="text-xs text-slate-500">
              Clic para abrir en pestaña persistente
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {activeTools.map((tool) => (
              <ToolCard key={tool.id} tool={tool} />
            ))}
          </div>
        </section>
      )}

      {/* Roadmap Modules */}
      {upcomingTools.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            Módulos en Hoja de Ruta (Fases 2 – 4)
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {upcomingTools.map((tool) => (
              <ToolCard key={tool.id} tool={tool} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
