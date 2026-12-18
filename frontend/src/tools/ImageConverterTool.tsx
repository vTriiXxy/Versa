import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
} from 'react';
import JSZip from 'jszip';
import {
  Archive,
  CheckCircle2,
  Download,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import { useVersa } from '../context/VersaContext';
import { formatBytes } from '../lib/format';
import {
  convertImageFile,
  type ImageConvertOptions,
  type ResizeMode,
  type TargetImageFormat,
} from '../lib/imageEngine';

interface ImageQueueItem {
  id: string;
  file: File;
  sourcePreviewUrl: string;
  status: 'converting' | 'done' | 'error';
  outputBlob: Blob | null;
  outputUrl: string | null;
  outputFilename: string;
  originalWidth?: number;
  originalHeight?: number;
  outputWidth?: number;
  outputHeight?: number;
  errorMessage?: string;
}

export function ImageConverterTool() {
  const { activeToolId, notify } = useVersa();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [format, setFormat] = useState<TargetImageFormat>('webp');
  const [quality, setQuality] = useState(88);
  const [backgroundColor, setBackgroundColor] = useState('#FFFFFF');
  const [resizeMode, setResizeMode] = useState<ResizeMode>('original');
  const [scalePercent, setScalePercent] = useState(75);
  const [maxWidth, setMaxWidth] = useState(1920);
  const [icoSize, setIcoSize] = useState<32 | 64 | 128 | 256>(256);

  const [items, setItems] = useState<ImageQueueItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [needsReconvert, setNeedsReconvert] = useState(false);

  const itemsRef = useRef<ImageQueueItem[]>([]);
  itemsRef.current = items;

  // Cleanup all object URLs on unmount
  useEffect(() => {
    return () => {
      itemsRef.current.forEach((item) => {
        URL.revokeObjectURL(item.sourcePreviewUrl);
        if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
      });
    };
  }, []);

  const currentOptions = useMemo<ImageConvertOptions>(
    () => ({
      format,
      quality,
      backgroundColor,
      resizeMode,
      scalePercent,
      maxWidth,
      icoSize,
    }),
    [backgroundColor, format, icoSize, maxWidth, quality, resizeMode, scalePercent],
  );

  const runConversionForIds = useCallback(
    async (targetItems: ImageQueueItem[], opts: ImageConvertOptions) => {
      for (const entry of targetItems) {
        try {
          const result = await convertImageFile(entry.file, opts);
          setItems((prev) =>
            prev.map((item) => {
              if (item.id !== entry.id) return item;
              if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
              return {
                ...item,
                status: 'done',
                outputBlob: result.blob,
                outputUrl: result.outputUrl,
                outputFilename: result.outputFilename,
                originalWidth: result.originalWidth,
                originalHeight: result.originalHeight,
                outputWidth: result.outputWidth,
                outputHeight: result.outputHeight,
                errorMessage: undefined,
              };
            }),
          );
        } catch (err) {
          setItems((prev) =>
            prev.map((item) =>
              item.id === entry.id
                ? {
                    ...item,
                    status: 'error',
                    errorMessage: (err as Error).message || 'Error al convertir imagen.',
                  }
                : item,
            ),
          );
        }
      }
    },
    [],
  );

  const addFiles = useCallback(
    (fileList: FileList | File[]) => {
      const incoming = Array.from(fileList).filter(
        (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|svg)$/i.test(f.name),
      );
      if (incoming.length === 0) {
        notify('Selecciona archivos de imagen válidos (PNG, JPG, WebP, SVG, AVIF, GIF).', 'error');
        return;
      }

      const newEntries: ImageQueueItem[] = incoming.map((file) => ({
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
        file,
        sourcePreviewUrl: URL.createObjectURL(file),
        status: 'converting',
        outputBlob: null,
        outputUrl: null,
        outputFilename: file.name,
      }));

      setItems((prev) => [...newEntries, ...prev]);
      setNeedsReconvert(false);
      void runConversionForIds(newEntries, currentOptions);
    },
    [currentOptions, notify, runConversionForIds],
  );

  // Support pasting screenshots with Ctrl+V while this tool tab is active
  useEffect(() => {
    if (activeToolId !== 'image-converter') return;
    const onPaste = (e: ClipboardEvent) => {
      const pastedFiles = e.clipboardData?.files;
      if (pastedFiles && pastedFiles.length > 0) {
        const imgs = Array.from(pastedFiles).filter((f) => f.type.startsWith('image/'));
        if (imgs.length > 0) {
          e.preventDefault();
          addFiles(imgs);
          notify(`${imgs.length} imagen(es) pegada(s) desde el portapapeles.`, 'info');
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [activeToolId, addFiles, notify]);

  const handleReconvertAll = async () => {
    if (items.length === 0) return;
    setNeedsReconvert(false);
    setItems((prev) => prev.map((it) => ({ ...it, status: 'converting' })));
    await runConversionForIds(items, currentOptions);
    notify('Lote reconvertido con los nuevos ajustes.', 'success');
  };

  const handleRemoveItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target) {
        URL.revokeObjectURL(target.sourcePreviewUrl);
        if (target.outputUrl) URL.revokeObjectURL(target.outputUrl);
      }
      return prev.filter((it) => it.id !== id);
    });
  };

  const handleClearAll = () => {
    items.forEach((item) => {
      URL.revokeObjectURL(item.sourcePreviewUrl);
      if (item.outputUrl) URL.revokeObjectURL(item.outputUrl);
    });
    setItems([]);
    setNeedsReconvert(false);
  };

  const handleDownloadZip = async () => {
    const ready = items.filter((i) => i.status === 'done' && i.outputBlob);
    if (ready.length === 0) return;
    setZipping(true);
    try {
      const zip = new JSZip();
      const usedNames = new Map<string, number>();

      for (const item of ready) {
        let name = item.outputFilename;
        const count = usedNames.get(name) || 0;
        usedNames.set(name, count + 1);
        if (count > 0) {
          const dot = name.lastIndexOf('.');
          name = dot > 0 ? `${name.slice(0, dot)}_${count}${name.slice(dot)}` : `${name}_${count}`;
        }
        zip.file(name, item.outputBlob!);
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `versa-imagenes-${format}.zip`;
      a.click();
      URL.revokeObjectURL(url);
      notify(`ZIP con ${ready.length} imágenes descargado.`, 'success');
    } catch {
      notify('No se pudo empaquetar el archivo ZIP.', 'error');
    } finally {
      setZipping(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) {
      addFiles(e.dataTransfer.files);
    }
  };

  const markDirty = () => {
    if (items.length > 0) setNeedsReconvert(true);
  };

  const totals = useMemo(() => {
    const done = items.filter((i) => i.status === 'done' && i.outputBlob);
    const origBytes = done.reduce((acc, i) => acc + i.file.size, 0);
    const newBytes = done.reduce((acc, i) => acc + (i.outputBlob?.size || 0), 0);
    const savedPct = origBytes > 0 ? Math.round(((origBytes - newBytes) / origBytes) * 100) : 0;
    return { doneCount: done.length, origBytes, newBytes, savedPct };
  }, [items]);

  return (
    <div className="max-w-5xl mx-auto space-y-5">
      {/* Header & Global Output Settings */}
      <section className="rounded-2xl bg-[#121722]/95 border border-slate-800/90 p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22C883] mb-1">
              <Zap className="w-3.5 h-3.5" />
              <span>0 ms en Navegador • Conversión en Lote</span>
            </div>
            <h1 className="text-xl font-extrabold text-white">Conversor de Imágenes</h1>
            <p className="text-xs text-slate-400">
              Convierte, redimensiona y comprime PNG, JPG, WebP o iconos .ICO al instante sin subir
              archivos
            </p>
          </div>

          {items.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {needsReconvert && (
                <button
                  type="button"
                  onClick={() => void handleReconvertAll()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#15B8DF] hover:bg-cyan-300 px-3.5 py-2 text-xs font-bold text-slate-950 transition cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Aplicar nuevos ajustes</span>
                </button>
              )}

              {totals.doneCount > 1 && (
                <button
                  type="button"
                  disabled={zipping}
                  onClick={() => void handleDownloadZip()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#22C883] hover:bg-emerald-400 disabled:opacity-50 px-3.5 py-2 text-xs font-bold text-slate-950 transition cursor-pointer"
                >
                  {zipping ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Archive className="w-3.5 h-3.5" />
                  )}
                  <span>Descargar ZIP ({totals.doneCount})</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex items-center gap-1 rounded-xl bg-[#0B0E14] hover:bg-slate-800 border border-slate-800 px-3 py-2 text-xs text-slate-300 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Vaciar</span>
              </button>
            </div>
          )}
        </div>

        {/* Settings Strip */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 rounded-xl bg-[#0B0E14] border border-slate-800/90 p-4">
          {/* Format */}
          <div className="md:col-span-4 space-y-2">
            <span className="block text-xs font-semibold text-slate-300">Formato destino</span>
            <div className="grid grid-cols-4 gap-1.5">
              {(
                [
                  { id: 'webp', label: 'WebP' },
                  { id: 'jpeg', label: 'JPG' },
                  { id: 'png', label: 'PNG' },
                  { id: 'ico', label: 'ICO' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  type="button"
                  onClick={() => {
                    setFormat(fmt.id);
                    markDirty();
                  }}
                  className={`py-2 rounded-lg text-xs font-bold border transition cursor-pointer ${
                    format === fmt.id
                      ? 'bg-[#22C883] text-slate-950 border-[#22C883]'
                      : 'bg-[#121722] border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Quality or Background */}
          <div className="md:col-span-4 space-y-2">
            {format === 'png' || format === 'ico' ? (
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-300">Compresión</span>
                <div className="rounded-lg bg-[#121722] border border-slate-800 px-3 py-2 text-xs text-slate-400">
                  {format === 'ico'
                    ? 'PNG encapsulado en .ICO con transparencia'
                    : 'Sin pérdida (conserva canal alfa transparente)'}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">Calidad</span>
                  <span className="font-mono text-[#22C883] font-bold">{quality}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={quality}
                  onChange={(e) => {
                    setQuality(Number(e.target.value));
                    markDirty();
                  }}
                  className="w-full accent-[#22C883] mt-1.5"
                />
                {format === 'jpeg' && (
                  <label className="flex items-center justify-between text-[11px] text-slate-400 pt-1 cursor-pointer">
                    <span>Fondo para transparencia:</span>
                    <input
                      type="color"
                      value={backgroundColor}
                      onChange={(e) => {
                        setBackgroundColor(e.target.value);
                        markDirty();
                      }}
                      className="w-5 h-5 rounded bg-transparent border-0 cursor-pointer"
                    />
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Resize Options */}
          <div className="md:col-span-4 space-y-2">
            {format === 'ico' ? (
              <>
                <span className="block text-xs font-semibold text-slate-300">Tamaño del icono</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {([32, 64, 128, 256] as const).map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => {
                        setIcoSize(sz);
                        markDirty();
                      }}
                      className={`py-2 rounded-lg text-xs font-mono font-semibold border cursor-pointer ${
                        icoSize === sz
                          ? 'bg-[#15B8DF] text-slate-950 border-[#15B8DF]'
                          : 'bg-[#121722] border-slate-800 text-slate-300'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <span className="block text-xs font-semibold text-slate-300">Dimensiones</span>
                <div className="flex gap-1.5">
                  <select
                    value={resizeMode}
                    onChange={(e) => {
                      setResizeMode(e.target.value as ResizeMode);
                      markDirty();
                    }}
                    className="flex-1 rounded-lg bg-[#121722] border border-slate-800 px-2.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-[#22C883]"
                  >
                    <option value="original">Original (1:1)</option>
                    <option value="scale">Escalar (%)</option>
                    <option value="max_width">Ancho máx. (px)</option>
                  </select>

                  {resizeMode === 'scale' && (
                    <input
                      type="number"
                      min={10}
                      max={100}
                      value={scalePercent}
                      onChange={(e) => {
                        setScalePercent(Math.max(10, Math.min(100, Number(e.target.value) || 50)));
                        markDirty();
                      }}
                      className="w-20 rounded-lg bg-[#121722] border border-slate-800 px-2.5 py-2 text-xs font-mono text-white"
                    />
                  )}
                  {resizeMode === 'max_width' && (
                    <input
                      type="number"
                      min={64}
                      max={8000}
                      value={maxWidth}
                      onChange={(e) => {
                        setMaxWidth(Math.max(64, Number(e.target.value) || 1280));
                        markDirty();
                      }}
                      className="w-24 rounded-lg bg-[#121722] border border-slate-800 px-2.5 py-2 text-xs font-mono text-white"
                    />
                  )}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`rounded-2xl border-2 border-dashed p-7 sm:p-9 text-center transition cursor-pointer ${
            isDragging
              ? 'border-[#22C883] bg-[#22C883]/10'
              : 'border-slate-700/80 bg-[#0B0E14]/70 hover:border-[#15B8DF]/60 hover:bg-[#0B0E14]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,.svg"
            onChange={(e) => {
              if (e.target.files?.length) addFiles(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
          <div className="w-12 h-12 rounded-2xl bg-[#121722] border border-slate-800 flex items-center justify-center mx-auto mb-3 text-[#22C883]">
            <UploadCloud className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-white">
            Arrastra tus imágenes aquí, haz clic para elegir o pega con Ctrl + V
          </p>
          <p className="text-xs text-slate-400 mt-1">
            Soporta lotes múltiples de PNG, JPG, WebP, SVG, AVIF y GIF sin límite de tamaño
          </p>
        </div>
      </section>

      {/* Batch Summary + Converted File Cards */}
      {items.length > 0 && (
        <section className="rounded-2xl bg-[#121722]/95 border border-slate-800/90 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/80 text-xs">
            <div className="flex items-center gap-2 text-slate-200 font-bold">
              <ImageIcon className="w-4 h-4 text-[#22C883]" />
              <span>Lote procesado ({items.length})</span>
            </div>

            {totals.doneCount > 0 && (
              <div className="flex items-center gap-3 font-mono text-slate-300">
                <span>
                  {formatBytes(totals.origBytes)} → {formatBytes(totals.newBytes)}
                </span>
                {totals.savedPct > 0 && (
                  <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-[#22C883] font-bold">
                    -{totals.savedPct}% peso
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {items.map((item) => {
              const deltaPct =
                item.outputBlob && item.file.size > 0
                  ? Math.round(((item.file.size - item.outputBlob.size) / item.file.size) * 100)
                  : 0;

              return (
                <div
                  key={item.id}
                  className="rounded-xl bg-[#0B0E14] border border-slate-800 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={item.outputUrl || item.sourcePreviewUrl}
                      alt={item.outputFilename}
                      className="w-12 h-12 rounded-lg object-cover border border-slate-800 shrink-0 bg-[#121722]"
                    />
                    <div className="min-w-0 space-y-0.5">
                      <h4 className="text-xs font-bold text-white truncate">
                        {item.outputFilename}
                      </h4>
                      {item.status === 'converting' && (
                        <p className="inline-flex items-center gap-1 text-[11px] text-[#15B8DF]">
                          <Loader2 className="w-3 h-3 animate-spin" />
                          <span>Convirtiendo...</span>
                        </p>
                      )}
                      {item.status === 'error' && (
                        <p className="inline-flex items-center gap-1 text-[11px] text-rose-400">
                          <XCircle className="w-3 h-3" />
                          <span>{item.errorMessage}</span>
                        </p>
                      )}
                      {item.status === 'done' && item.outputBlob && (
                        <p className="text-[11px] font-mono text-slate-400">
                          {item.outputWidth}×{item.outputHeight} • {formatBytes(item.file.size)} →{' '}
                          <span className="text-slate-200">{formatBytes(item.outputBlob.size)}</span>
                          {deltaPct > 0 && (
                            <span className="text-[#22C883] font-bold"> (-{deltaPct}%)</span>
                          )}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.status === 'done' && item.outputUrl && (
                      <a
                        href={item.outputUrl}
                        download={item.outputFilename}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#22C883]/15 hover:bg-[#22C883]/25 border border-[#22C883]/35 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 transition"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Guardar</span>
                      </a>
                    )}
                    {item.status === 'done' && !item.outputUrl && (
                      <CheckCircle2 className="w-4 h-4 text-[#22C883]" />
                    )}
                    <button
                      type="button"
                      onClick={() => handleRemoveItem(item.id)}
                      className="rounded-lg p-1.5 text-slate-500 hover:text-rose-300 hover:bg-slate-800 transition cursor-pointer"
                      title="Quitar de la lista"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
