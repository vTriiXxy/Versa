import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Download,
  FilePlus2,
  Files,
  FileText,
  Loader2,
  Minimize2,
  Scissors,
  Server,
  UploadCloud,
  X,
} from 'lucide-react';
import { useVersa } from '../context/VersaContext';
import { versaApi, withTokenUrl } from '../lib/api';
import { formatBytes } from '../lib/format';
import type { PdfInspectInfo } from '../types/versa';

type OrganizerTab = 'merge' | 'split' | 'from_images' | 'compress';

interface QueuedInputFile {
  id: string;
  file: File;
}

export function PdfOrganizerTool() {
  const { jobs, upsertJobLocal, notify } = useVersa();
  const multiFileRef = useRef<HTMLInputElement | null>(null);
  const singleFileRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<OrganizerTab>('merge');
  const [multiFiles, setMultiFiles] = useState<QueuedInputFile[]>([]);
  const [singleFile, setSingleFile] = useState<File | null>(null);
  const [singlePdfInfo, setSinglePdfInfo] = useState<PdfInspectInfo | null>(null);

  const [outputName, setOutputName] = useState('documento_versa');
  const [splitMode, setSplitMode] = useState<'range' | 'split_all'>('range');
  const [pageRange, setPageRange] = useState('1-3');
  const [chunkSize, setChunkSize] = useState(1);
  const [pageSize, setPageSize] = useState<'fit' | 'a4' | 'letter'>('fit');
  const [compressLevel, setCompressLevel] = useState<'balanced' | 'maximum' | 'lossless'>('balanced');

  const [submitting, setSubmitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [lastJobId, setLastJobId] = useState<string | null>(null);

  const latestJob = lastJobId ? jobs.find((j) => j.id === lastJobId) : null;

  const switchTab = (next: OrganizerTab) => {
    setTab(next);
    setMultiFiles([]);
    setSingleFile(null);
    setSinglePdfInfo(null);
    setLastJobId(null);
  };

  const addMultiFiles = (list: FileList | File[]) => {
    const arr = Array.from(list);
    const valid = arr.filter((f) => {
      const low = f.name.toLowerCase();
      if (tab === 'merge') return low.endsWith('.pdf') || f.type === 'application/pdf';
      return /\.(png|jpe?g|webp|bmp|gif|tiff?)$/i.test(low) || f.type.startsWith('image/');
    });
    if (valid.length === 0) {
      notify(
        tab === 'merge' ? 'Selecciona archivos PDF válidos.' : 'Selecciona imágenes válidas.',
        'error',
      );
      return;
    }
    setMultiFiles((prev) => [
      ...prev,
      ...valid.map((file) => ({
        id: `${Date.now()}-${Math.random().toString(16).slice(2, 7)}`,
        file,
      })),
    ]);
  };

  const selectSinglePdf = async (chosen: File) => {
    if (!chosen.name.toLowerCase().endsWith('.pdf') && chosen.type !== 'application/pdf') {
      notify('Selecciona un archivo PDF válido.', 'error');
      return;
    }
    setSingleFile(chosen);
    setSinglePdfInfo(null);
    try {
      const info = await versaApi.inspectPdf(chosen);
      setSinglePdfInfo(info);
    } catch (err) {
      notify((err as Error).message || 'No se pudo inspeccionar el PDF.', 'error');
    }
  };

  const moveMultiItem = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= multiFiles.length) return;
    setMultiFiles((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(targetIdx, 0, moved);
      return copy;
    });
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (!files?.length) return;
    if (tab === 'merge' || tab === 'from_images') {
      addMultiFiles(files);
    } else {
      void selectSinglePdf(files[0]);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      let res: { job: import('../types/versa').VersaJob };

      if (tab === 'merge') {
        if (multiFiles.length < 2) {
          throw new Error('Agrega al menos 2 PDFs para unirlos.');
        }
        const fd = new FormData();
        multiFiles.forEach((it) => fd.append('files', it.file));
        fd.append('output_name', outputName.trim() || 'versa_unido');
        res = await versaApi.submitPdfMerge(fd);
      } else if (tab === 'from_images') {
        if (multiFiles.length === 0) {
          throw new Error('Agrega al menos una imagen.');
        }
        const fd = new FormData();
        multiFiles.forEach((it) => fd.append('files', it.file));
        fd.append('page_size', pageSize);
        fd.append('output_name', outputName.trim() || 'versa_imagenes');
        res = await versaApi.submitImagesToPdf(fd);
      } else if (tab === 'split') {
        if (!singleFile) throw new Error('Selecciona un PDF primero.');
        const fd = new FormData();
        fd.append('file', singleFile);
        fd.append('mode', splitMode);
        fd.append('page_range', pageRange.trim());
        fd.append('chunk_size', String(chunkSize));
        res = await versaApi.submitPdfSplit(fd);
      } else {
        if (!singleFile) throw new Error('Selecciona un PDF primero.');
        const fd = new FormData();
        fd.append('file', singleFile);
        fd.append('level', compressLevel);
        res = await versaApi.submitPdfCompress(fd);
      }

      upsertJobLocal(res.job);
      setLastJobId(res.job.id);
      notify('Tarea PDF enviada a la Cola en Vivo.', 'success');
    } catch (err) {
      notify((err as Error).message || 'No se pudo procesar la operación PDF.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <section className="rounded-2xl bg-[#121722]/95 border border-slate-800/90 p-5 sm:p-7 shadow-2xl space-y-5">
        <div className="pb-4 border-b border-slate-800/80">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300 mb-1">
            <Server className="w-3.5 h-3.5" />
            <span>Motor PyMuPDF + Pillow</span>
          </div>
          <h1 className="text-xl font-extrabold text-white">Organizador PDF</h1>
          <p className="text-xs text-slate-400">
            Une documentos, extrae páginas, arma PDFs desde imágenes o reduce su peso sin límites
          </p>
        </div>

        {/* Sub-tool Selector */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-xl bg-[#0B0E14] border border-slate-800">
          {(
            [
              { id: 'merge', label: 'Unir PDFs', icon: Files },
              { id: 'split', label: 'Dividir / Extraer', icon: Scissors },
              { id: 'from_images', label: 'Imágenes → PDF', icon: FilePlus2 },
              { id: 'compress', label: 'Comprimir PDF', icon: Minimize2 },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => switchTab(item.id)}
                className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#19202F] text-white border border-violet-500/35'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-violet-300' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Multi-file Dropzone (Merge / Images->PDF) */}
          {(tab === 'merge' || tab === 'from_images') && (
            <>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => multiFileRef.current?.click()}
                className={`rounded-2xl border-2 border-dashed p-7 text-center transition cursor-pointer ${
                  isDragging
                    ? 'border-violet-400 bg-violet-500/10'
                    : 'border-slate-700/80 bg-[#0B0E14]/70 hover:border-violet-400/60'
                }`}
              >
                <input
                  ref={multiFileRef}
                  type="file"
                  multiple
                  accept={tab === 'merge' ? '.pdf,application/pdf' : 'image/*'}
                  onChange={(e) => {
                    if (e.target.files?.length) addMultiFiles(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <UploadCloud className="w-7 h-7 text-violet-300 mx-auto mb-2" />
                <p className="text-sm font-bold text-white">
                  {tab === 'merge'
                    ? 'Arrastra o selecciona 2 o más PDFs para combinar'
                    : 'Arrastra o selecciona imágenes (PNG, JPG, WebP)'}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  Puedes reordenar la lista abajo antes de generar el documento final
                </p>
              </div>

              {multiFiles.length > 0 && (
                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {multiFiles.map((item, idx) => (
                    <div
                      key={item.id}
                      className="rounded-xl bg-[#0B0E14] border border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-6 h-6 rounded-md bg-violet-500/15 text-violet-300 font-mono text-xs font-bold flex items-center justify-center shrink-0">
                          {idx + 1}
                        </span>
                        <span className="text-xs font-medium text-white truncate">
                          {item.file.name}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 shrink-0">
                          {formatBytes(item.file.size)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveMultiItem(idx, -1)}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 disabled:opacity-30 cursor-pointer"
                          title="Subir"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === multiFiles.length - 1}
                          onClick={() => moveMultiItem(idx, 1)}
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 disabled:opacity-30 cursor-pointer"
                          title="Bajar"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setMultiFiles((prev) => prev.filter((x) => x.id !== item.id))
                          }
                          className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-rose-300 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-[#0B0E14] border border-slate-800 p-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-300">
                    Nombre del PDF resultante
                  </label>
                  <input
                    type="text"
                    value={outputName}
                    onChange={(e) => setOutputName(e.target.value)}
                    placeholder="documento_versa"
                    className="w-full rounded-lg bg-[#121722] border border-slate-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                  />
                </div>
                {tab === 'from_images' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-300">
                      Tamaño de página
                    </label>
                    <select
                      value={pageSize}
                      onChange={(e) => setPageSize(e.target.value as 'fit' | 'a4' | 'letter')}
                      className="w-full rounded-lg bg-[#121722] border border-slate-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                    >
                      <option value="fit">Ajustar a cada imagen</option>
                      <option value="a4">A4 Vertical</option>
                      <option value="letter">Carta (Letter)</option>
                    </select>
                  </div>
                )}
              </div>
            </>
          )}

          {/* Single-file Dropzone (Split / Compress) */}
          {(tab === 'split' || tab === 'compress') && (
            <>
              {!singleFile ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => singleFileRef.current?.click()}
                  className={`rounded-2xl border-2 border-dashed p-7 text-center transition cursor-pointer ${
                    isDragging
                      ? 'border-violet-400 bg-violet-500/10'
                      : 'border-slate-700/80 bg-[#0B0E14]/70 hover:border-violet-400/60'
                  }`}
                >
                  <input
                    ref={singleFileRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void selectSinglePdf(f);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <UploadCloud className="w-7 h-7 text-violet-300 mx-auto mb-2" />
                  <p className="text-sm font-bold text-white">
                    Arrastra o selecciona un PDF para {tab === 'split' ? 'dividir' : 'comprimir'}
                  </p>
                </div>
              ) : (
                <div className="rounded-xl bg-[#0B0E14] border border-violet-500/35 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <FileText className="w-5 h-5 text-violet-300 shrink-0" />
                    <div className="min-w-0">
                      <h3 className="text-sm font-bold text-white truncate">{singleFile.name}</h3>
                      <p className="text-xs font-mono text-slate-400">
                        {formatBytes(singleFile.size)}
                        {singlePdfInfo && ` • ${singlePdfInfo.page_count} página(s)`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSingleFile(null);
                      setSinglePdfInfo(null);
                    }}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              {tab === 'split' ? (
                <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setSplitMode('range')}
                      className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                        splitMode === 'range'
                          ? 'bg-violet-500 text-white border-violet-400'
                          : 'bg-[#121722] border-slate-800 text-slate-300'
                      }`}
                    >
                      Extraer rango específico
                    </button>
                    <button
                      type="button"
                      onClick={() => setSplitMode('split_all')}
                      className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                        splitMode === 'split_all'
                          ? 'bg-violet-500 text-white border-violet-400'
                          : 'bg-[#121722] border-slate-800 text-slate-300'
                      }`}
                    >
                      Separar todo en lotes (.ZIP)
                    </button>
                  </div>

                  {splitMode === 'range' ? (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-300">
                        Páginas a extraer (ej. 1-3, 5, 8)
                      </label>
                      <input
                        type="text"
                        value={pageRange}
                        onChange={(e) => setPageRange(e.target.value)}
                        placeholder={singlePdfInfo ? `1-${singlePdfInfo.page_count}` : '1-3, 5'}
                        className="w-full rounded-lg bg-[#121722] border border-slate-800 px-3 py-2 text-xs text-white focus:outline-none focus:border-violet-400"
                      />
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-semibold text-slate-300">
                        Páginas por cada archivo PDF generado
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={chunkSize}
                        onChange={(e) => setChunkSize(Math.max(1, Number(e.target.value) || 1))}
                        className="w-32 rounded-lg bg-[#121722] border border-slate-800 px-3 py-2 text-xs font-mono text-white"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="rounded-xl bg-[#0B0E14] border border-slate-800 p-4 space-y-2">
                  <span className="block text-xs font-semibold text-slate-300">
                    Nivel de compresión
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'balanced', title: 'Equilibrado', desc: '150 DPI • Óptima calidad' },
                        { id: 'maximum', title: 'Máximo ahorro', desc: '96 DPI • Peso mínimo' },
                        { id: 'lossless', title: 'Sin pérdida', desc: 'Solo limpieza estructural' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setCompressLevel(opt.id)}
                        className={`text-left rounded-xl p-3 border transition cursor-pointer ${
                          compressLevel === opt.id
                            ? 'bg-violet-500/15 border-violet-400 text-white'
                            : 'bg-[#121722] border-slate-800 text-slate-300'
                        }`}
                      >
                        <span className="block text-xs font-bold">{opt.title}</span>
                        <span className="block text-[11px] text-slate-400 mt-0.5">{opt.desc}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}

          <button
            type="submit"
            disabled={
              submitting ||
              ((tab === 'merge' && multiFiles.length < 2) ||
                (tab === 'from_images' && multiFiles.length === 0) ||
                ((tab === 'split' || tab === 'compress') && !singleFile))
            }
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-violet-500 hover:bg-violet-400 disabled:opacity-45 px-5 py-3 text-sm font-bold text-white transition cursor-pointer"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Files className="w-4 h-4" />}
            <span>
              {submitting
                ? 'Procesando...'
                : tab === 'merge'
                  ? 'Unir PDFs ahora'
                  : tab === 'split'
                    ? 'Dividir / Extraer PDF'
                    : tab === 'from_images'
                      ? 'Crear PDF desde imágenes'
                      : 'Comprimir PDF'}
            </span>
          </button>
        </form>

        {latestJob && latestJob.status === 'completed' && latestJob.download_url && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-5 h-5 text-[#22C883]" />
              <div>
                <p className="text-xs font-bold text-white">{latestJob.filename}</p>
                <p className="text-[11px] text-emerald-200">{latestJob.status_message}</p>
              </div>
            </div>
            <a
              href={withTokenUrl(latestJob.download_url)}
              download
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#22C883] hover:bg-emerald-400 px-3.5 py-2 text-xs font-bold text-slate-950 transition"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Descargar PDF</span>
            </a>
          </div>
        )}
      </section>
    </div>
  );
}
