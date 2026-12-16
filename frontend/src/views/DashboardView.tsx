import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Cpu,
  Search,
  Server,
  Sparkles,
  Star,
  Zap,
} from 'lucide-react';
import { ToolIcon } from '../components/ToolIcon';
import { VersaLogo } from '../components/VersaLogo';
import { useVersa } from '../context/VersaContext';
import { TOOL_CATEGORIES, TOOLS_REGISTRY } from '../registry/tools';
import type { ToolDefinition } from '../types/versa';

function ToolCard({ tool }: { tool: ToolDefinition }) {
  const { favorites, toggleFavorite, openTool } = useVersa();
  const isFav = favorites.includes(tool.id);
  const isActive = tool.availability === 'active';

  const accentBorder =
    tool.accent === 'cyan'
      ? 'hover:border-[#15B8DF]/55'
      : tool.accent === 'emerald'
        ? 'hover:border-[#22C883]/55'
        : 'hover:border-[#6F2FD8]/55';

  const iconBg =
    tool.accent === 'cyan'
      ? 'bg-cyan-500/12 text-[#15B8DF] border-cyan-500/25'
      : tool.accent === 'emerald'
        ? 'bg-emerald-500/12 text-[#22C883] border-emerald-500/25'
        : 'bg-violet-500/15 text-violet-300 border-violet-500/30';

  return (
    <div
      onClick={() => openTool(tool.id)}
      className={`group relative rounded-2xl bg-[#121931]/90 border border-slate-800/90 p-5 flex flex-col justify-between transition duration-200 cursor-pointer ${
        isActive ? `${accentBorder} hover:-translate-y-0.5 shadow-lg shadow-slate-950/40` : 'opacity-80 hover:opacity-100'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-3 mb-4">
          <div className={`w-11 h-11 rounded-xl border flex items-center justify-center ${iconBg}`}>
            <ToolIcon name={tool.iconName} className="w-5 h-5" />
          </div>

          <div className="flex items-center gap-1.5">
            {isActive ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-[#22C883]" />
                Disponible
              </span>
            ) : (
              <span className="inline-flex items-center rounded-full bg-slate-800/90 border border-slate-700/80 px-2.5 py-0.5 text-[10px] font-semibold text-slate-400">
                {tool.phaseLabel}
              </span>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                toggleFavorite(tool.id);
              }}
              className="rounded-lg p-1.5 text-slate-500 hover:text-amber-400 hover:bg-slate-800/70 transition cursor-pointer"
              title={isFav ? 'Quitar de favoritos' : 'Fijar en favoritos'}
            >
              <Star className={`w-4 h-4 ${isFav ? 'text-amber-400 fill-amber-400' : ''}`} />
            </button>
          </div>
        </div>

        <h3 className="text-base font-bold text-white group-hover:text-cyan-100 transition">
          {tool.name}
        </h3>
        <p className="text-xs text-slate-400 leading-relaxed mt-1.5">{tool.description}</p>
      </div>

      <div className="flex items-center justify-between pt-4 mt-4 border-t border-slate-800/80 text-[11px]">
        <span className="inline-flex items-center gap-1 text-slate-400">
          {tool.executionMode === 'client' ? (
            <>
              <Zap className="w-3.5 h-3.5 text-[#22C883]" />
              <span>Instantáneo (Navegador)</span>
            </>
          ) : (
            <>
              <Server className="w-3.5 h-3.5 text-[#15B8DF]" />
              <span>Motor Local / FastAPI</span>
            </>
          )}
        </span>

        <span
          className={`inline-flex items-center gap-0.5 font-semibold ${
            isActive ? 'text-[#15B8DF] group-hover:translate-x-0.5 transition' : 'text-slate-500'
          }`}
        >
          <span>{isActive ? 'Abrir' : 'Próximamente'}</span>
          {isActive && <ArrowUpRight className="w-3.5 h-3.5" />}
        </span>
      </div>
    </div>
  );
}

export function DashboardView() {
  const { selectedCategory, navigateHome, capabilities } = useVersa();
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

  const activeTools = filteredTools.filter((t) => t.availability === 'active');
  const upcomingTools = filteredTools.filter((t) => t.availability !== 'active');

  return (
    <div className="max-w-6xl mx-auto space-y-8">
      {/* Hero Suite Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#131B36] via-[#10172D] to-[#0D1326] border border-slate-800/90 p-6 sm:p-8 shadow-2xl">
        <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-[#15B8DF]/10 blur-3xl pointer-events-none" />
        <div className="absolute right-24 -bottom-20 w-64 h-64 rounded-full bg-[#6F2FD8]/12 blur-3xl pointer-events-none" />

        <div className="relative flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-3 max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full bg-slate-900/80 border border-slate-700/70 px-3 py-1 text-xs text-cyan-200">
              <Sparkles className="w-3.5 h-3.5 text-[#15B8DF]" />
              <span>Sin límites • Sin cuentas • Procesamiento híbrido privado</span>
            </div>

            <div className="flex items-center gap-3.5">
              <div className="hidden sm:flex w-12 h-12 rounded-2xl bg-[#0B1020] border border-indigo-500/30 items-center justify-center shrink-0">
                <VersaLogo size={32} />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                  Versa Utility Suite
                </h1>
                <p className="text-sm text-slate-400 mt-0.5">
                  Descarga multimedia, gestión de PDF y conversión de formatos desde un único panel.
                </p>
              </div>
            </div>
          </div>

          {/* Inline Instant Filter */}
          <div className="w-full md:w-80">
            <div className="relative">
              <Search className="w-4 h-4 text-[#15B8DF] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filtrar por formato (mp4, pdf, qr, png)..."
                className="w-full rounded-2xl bg-[#0B1020]/90 border border-slate-700/80 pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#15B8DF]"
              />
            </div>
          </div>
        </div>

        {/* Category Pills */}
        <div className="relative flex flex-wrap items-center gap-2 mt-6 pt-5 border-t border-slate-800/80">
          <button
            type="button"
            onClick={() => navigateHome('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-[#15B8DF] text-slate-950'
                : 'bg-slate-900/70 text-slate-300 hover:bg-slate-800 border border-slate-800'
            }`}
          >
            Todas ({TOOLS_REGISTRY.length})
          </button>

          {TOOL_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => navigateHome(cat.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition cursor-pointer ${
                selectedCategory === cat.id
                  ? 'bg-[#15B8DF] text-slate-950 font-semibold'
                  : 'bg-slate-900/70 text-slate-300 hover:bg-slate-800 border border-slate-800'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>
      </section>

      {/* Active Tools Section */}
      {activeTools.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-bold text-white">Herramientas Activas</h2>
              <p className="text-xs text-slate-400">
                Listas para usar inmediatamente en tu entorno actual
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {activeTools.map((tool) => (
              <ToolCard key={tool.id} tool={tool} />
            ))}
          </div>
        </section>
      )}

      {/* Roadmap Modules Section */}
      {upcomingTools.length > 0 && (
        <section className="space-y-4">
          <div>
            <h2 className="text-base font-bold text-slate-200">
              Módulos Preparados en Arquitectura (Fases 2 – 4)
            </h2>
            <p className="text-xs text-slate-400">
              Conectados al registro modular de Versa para activarse progresivamente por fase
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {upcomingTools.map((tool) => (
              <ToolCard key={tool.id} tool={tool} />
            ))}
          </div>
        </section>
      )}

      {/* System Diagnostics Strip */}
      {capabilities && (
        <section className="rounded-2xl bg-[#10162B]/80 border border-slate-800/80 px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-400">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-[#15B8DF]" />
            <span className="font-medium text-slate-300">Capacidades detectadas en este equipo:</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800">
              FFmpeg:{' '}
              <strong className={capabilities.engines.ffmpeg.available ? 'text-[#22C883]' : 'text-amber-400'}>
                {capabilities.engines.ffmpeg.available ? 'Activo' : 'No detectado'}
              </strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800">
              yt-dlp:{' '}
              <strong className={capabilities.engines.yt_dlp ? 'text-[#22C883]' : 'text-amber-400'}>
                {capabilities.engines.yt_dlp ? 'Activo' : 'Pendiente'}
              </strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800">
              Office→PDF:{' '}
              <strong className="text-slate-200">
                {capabilities.engines.office_to_pdf.provider || 'Pendiente Fase 3'}
              </strong>
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800">
              Modo:{' '}
              <strong className="text-[#15B8DF] uppercase">{capabilities.mode}</strong>
            </span>
          </div>
        </section>
      )}
    </div>
  );
}
