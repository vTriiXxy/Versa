import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  Download,
  FileImage,
  FileText,
  Loader2,
  Server,
  UploadCloud,
  X,
} from 'lucide-react';
import { useVersa } from '../context/VersaContext';
import { versaApi, withTokenUrl } from '../lib/api';
import { formatBytes } from '../lib/format';
import type { PdfInspectInfo } from '../types/versa';

export function PdfToImagesTool() {
  const { jobs, upsertJobLocal, notify } = useVersa();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [pdfInfo, setPdfInfo] = useState<PdfInspectInfo | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [imageFormat, setImageFormat] = useState<'png' | 'jpeg'>('png');
  const [dpi, setDpi] = useState<72 | 150 | 200 | 300>(150);
  const [quality, setQuality] = useState(90);
  const [pageRange, setPageRange] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [lastJobId, setLastJobId] = useState<string | null>(null);

  const latestJob = lastJobId ? jobs.find((j) => j.id === lastJobId) : null;

  const handleSelectFile = async (selected: File) => {
    if (!selected.name.toLowerCase().endsWith('.pdf') && selected.type !== 'application/pdf') {
      notify('Selecciona un archivo PDF válido.', 'error');
      return;
    }
    setFile(selected);
    setPdfInfo(null);
    setInspecting(true);
    try {
      const info = await versaApi.inspectPdf(selected);
      setPdfInfo(info);
    } catch (err) {
      notify((err as Error).message || 'No se pudo leer el PDF.', 'error');
    } finally {
      setInspecting(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) void handleSelectFile(dropped);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!file) return;

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      fd.append('image_format', imageFormat);
      fd.append('dpi', String(dpi));
      fd.append('quality', String(quality));
      fd.append('page_range', pageRange.trim());

      const res = await versaApi.submitPdfToImages(fd);
      upsertJobLocal(res.job);
      setLastJobId(res.job.id);
      notify('Renderizado PDF → Imágenes enviado a la cola.', 'success');
    } catch (err) {
      notify((err as Error).message || 'Error al procesar el PDF.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <section className="rounded-2xl bg-[#121722]/95 border border-slate-800/90 p-5 sm:p-7 shadow-2xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300 mb-1">
              <Server className="w-3.5 h-3.5" />
              <span>Motor PyMuPDF Nativo</span>
            </div>
            <h1 className="text-xl font-extrabold text-white">PDF a Imágenes HD</h1>
            <p className="text-xs text-slate-400">
              Convierte todas las páginas o un rango específico a PNG/JPG de alta nitidez (1 archivo
              o .ZIP automático)
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Dropzone / Selected File */}
          {!file ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => inputRef.current?.click()}
              className={`rounded-2xl border-2 border-dashed p-8 text-center transition cursor-pointer ${
                isDragging
                  ? 'border-violet-400 bg-violet-500/10'
                  : 'border-slate-700/80 bg-[#0B0E14]/70 hover:border-violet-400/60'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,application/pdf"
                onChange={(e) => {
                  const chosen = e.target.files?.[0];
                  if (chosen) void handleSelectFile(chosen);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-2xl bg-[#121722] border border-slate-800 flex items-center justify-center mx-auto mb-3 text-violet-300">
                <UploadCloud className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-white">
                Arrastra tu PDF aquí o haz clic para seleccionarlo
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Sin límite artificial de páginas ni marcas de agua
              </p>
            </div>
          ) : (
            <div className="rounded-xl bg-[#0B0E14] border border-violet-500/35 p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-violet-500/15 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-white truncate">{file.name}</h3>
                  <p className="text-xs text-slate-400 font-mono">
                    {formatBytes(file.size)}
                    {inspecting && ' • Analizando páginas...'}
                    {pdfInfo && ` • ${pdfInfo.page_count} página(s)`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setPdfInfo(null);
                }}
                className="rounded-lg p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
                title="Cambiar PDF"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Output Controls */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-xl bg-[#0B0E14] border border-slate-800/90 p-4">
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-300">Formato de imagen</span>
              <div className="grid grid-cols-2 gap-2">
                {(['png', 'jpeg'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setImageFormat(fmt)}
                    className={`py-2 rounded-lg text-xs font-bold uppercase border transition cursor-pointer ${
                      imageFormat === fmt
                        ? 'bg-violet-500 text-white border-violet-400'
                        : 'bg-[#121722] border-slate-800 text-slate-300'
                    }`}
                  >
                    {fmt === 'jpeg' ? 'JPG' : 'PNG'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-slate-300">Resolución (DPI)</span>
              <div className="grid grid-cols-4 gap-1.5">
                {([72, 150, 200, 300] as const).map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setDpi(val)}
                    className={`py-2 rounded-lg text-xs font-mono font-semibold border transition cursor-pointer ${
                      dpi === val
                        ? 'bg-[#15B8DF] text-slate-950 border-[#15B8DF]'
                        : 'bg-[#121722] border-slate-800 text-slate-300'
                    }`}
                  >
                    {val}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">
                Páginas (opcional)
              </label>
              <input
                type="text"
                value={pageRange}
                onChange={(e) => setPageRange(e.target.value)}
                placeholder={
                  pdfInfo ? `Todas (1-${pdfInfo.page_count}) o ej. 1-3, 5` : 'Todas o ej. 1-3, 5'
                }
                className="w-full rounded-lg bg-[#121722] border border-slate-800 px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-400"
              />
            </div>

            {imageFormat === 'jpeg' && (
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-slate-300">Calidad JPG</span>
                  <span className="font-mono text-violet-300">{quality}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={100}
                  value={quality}
                  onChange={(e) => setQuality(Number(e.target.value))}
                  className="w-full accent-violet-400 mt-2"
                />
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={!file || submitting}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-violet-500 hover:bg-violet-400 disabled:opacity-45 px-5 py-3 text-sm font-bold text-white transition cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileImage className="w-4 h-4" />
            )}
            <span>
              {submitting
                ? 'Enviando a cola...'
                : `Exportar a ${imageFormat === 'jpeg' ? 'JPG' : 'PNG'} (${dpi} DPI)`}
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
              <span>Descargar resultado</span>
            </a>
          </div>
        )}
      </section>
    </div>
  );
}
