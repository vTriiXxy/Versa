import { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, ArrowRight, FolderOpen, Home, Search, X } from 'lucide-react';
import { useVersa } from '../context/VersaContext';
import { TOOLS_REGISTRY } from '../registry/tools';
import { ToolIcon } from './ToolIcon';

interface CommandItem {
  id: string;
  title: string;
  subtitle: string;
  badge?: string;
  isAvailable: boolean;
  onSelect: () => void;
  icon: React.ReactNode;
}

export function CommandPalette() {
  const {
    isCommandOpen,
    capabilities,
    setCommandOpen,
    openTool,
    navigateHome,
    setDrawerOpen,
    openLocalFolder,
  } = useVersa();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isCommandOpen) {
      setQuery('');
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isCommandOpen]);

  const items = useMemo<CommandItem[]>(() => {
    const toolItems: CommandItem[] = TOOLS_REGISTRY.map((tool) => ({
      id: `tool-${tool.id}`,
      title: tool.name,
      subtitle: tool.description,
      badge:
        tool.availability === 'active'
          ? tool.executionMode === 'client'
            ? 'Instantáneo'
            : 'Activa'
          : tool.phaseLabel,
      isAvailable: tool.availability === 'active',
      onSelect: () => {
        setCommandOpen(false);
        openTool(tool.id);
      },
      icon: (
        <ToolIcon
          name={tool.iconName}
          className={`w-4 h-4 ${
            tool.availability === 'active' ? 'text-[#15B8DF]' : 'text-slate-400'
          }`}
        />
      ),
    }));

    const quickActions: CommandItem[] = [
      {
        id: 'act-home',
        title: 'Ir al Panel Principal',
        subtitle: 'Explorar todas las categorías y herramientas de Versa',
        badge: 'Navegación',
        isAvailable: true,
        onSelect: () => {
          setCommandOpen(false);
          navigateHome('all');
        },
        icon: <Home className="w-4 h-4 text-[#22C883]" />,
      },
      {
        id: 'act-drawer',
        title: 'Abrir Bandeja Global de Tareas',
        subtitle: 'Consultar progreso en vivo SSE, descargas y logs',
        badge: 'Acción',
        isAvailable: true,
        onSelect: () => {
          setCommandOpen(false);
          setDrawerOpen(true);
        },
        icon: <Activity className="w-4 h-4 text-[#6F2FD8]" />,
      },
    ];

    if (capabilities?.allow_open_folder) {
      quickActions.push(
        {
          id: 'act-folder-mp4',
          title: 'Abrir carpeta local Downloads MP4',
          subtitle: capabilities.directories.video_dir || 'Carpeta de videos del sistema',
          badge: 'Local',
          isAvailable: true,
          onSelect: () => {
            setCommandOpen(false);
            void openLocalFolder('video');
          },
          icon: <FolderOpen className="w-4 h-4 text-[#15B8DF]" />,
        },
        {
          id: 'act-folder-mp3',
          title: 'Abrir carpeta local Downloads MP3',
          subtitle: capabilities.directories.audio_dir || 'Carpeta de audios del sistema',
          badge: 'Local',
          isAvailable: true,
          onSelect: () => {
            setCommandOpen(false);
            void openLocalFolder('audio');
          },
          icon: <FolderOpen className="w-4 h-4 text-[#22C883]" />,
        },
      );
    }

    const all = [...toolItems, ...quickActions];
    const clean = query.trim().toLowerCase();
    if (!clean) return all;

    return all.filter((item) => {
      const tool = TOOLS_REGISTRY.find((t) => `tool-${t.id}` === item.id);
      const kw = tool ? tool.keywords.join(' ') : '';
      const haystack = `${item.title} ${item.subtitle} ${kw}`.toLowerCase();
      return clean.split(/\s+/).every((word) => haystack.includes(word));
    });
  }, [capabilities, navigateHome, openLocalFolder, openTool, query, setCommandOpen, setDrawerOpen]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!isCommandOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setCommandOpen(false);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          items.length ? (prev - 1 + items.length) % items.length : 0,
        );
      } else if (e.key === 'Enter' && items[selectedIndex]) {
        e.preventDefault();
        items[selectedIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCommandOpen, items, selectedIndex, setCommandOpen]);

  if (!isCommandOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-950/75 backdrop-blur-sm"
      onClick={() => setCommandOpen(false)}
    >
      <div
        className="w-full max-w-xl rounded-2xl bg-[#121931] border border-slate-700/80 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-slate-800">
          <Search className="w-4 h-4 text-[#15B8DF] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Escribe una utilidad o formato (ej. mp4, mp3, pdf, word, qr)..."
            className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setCommandOpen(false)}
            className="rounded-lg p-1 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2 space-y-1">
          {items.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No se encontraron utilidades para "{query}".
            </div>
          ) : (
            items.map((item, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={item.onSelect}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-left transition cursor-pointer ${
                    active ? 'bg-[#1A2444] border border-cyan-500/30' : 'border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-[#0D1326] border border-slate-800 flex items-center justify-center shrink-0">
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-medium truncate ${
                            item.isAvailable ? 'text-white' : 'text-slate-400'
                          }`}
                        >
                          {item.title}
                        </span>
                        {item.badge && (
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                              item.isAvailable
                                ? 'bg-cyan-500/15 text-[#15B8DF]'
                                : 'bg-slate-800 text-slate-400'
                            }`}
                          >
                            {item.badge}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 truncate">{item.subtitle}</p>
                    </div>
                  </div>
                  <ArrowRight
                    className={`w-4 h-4 shrink-0 transition ${
                      active ? 'text-[#15B8DF] translate-x-0.5' : 'text-slate-600'
                    }`}
                  />
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between px-4 py-2.5 bg-[#0D1326] border-t border-slate-800/80 text-[11px] text-slate-500">
          <span>↑↓ para navegar • Enter para abrir</span>
          <span>Esc para cerrar</span>
        </div>
      </div>
    </div>
  );
}
