import { useRef, useState, type DragEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Server,
  UploadCloud,
  X,
} from 'lucide-react';
import { useVersa } from '../context/VersaContext';
import { versaApi, withTokenUrl } from '../lib/api';
import { formatBytes } from '../lib/format';

const ACCEPTED_OFFICE_REGEX = /\.(docx?|xlsx?|pptx?|odt|ods|odp|rtf|csv)$/i;

export function OfficeToPdfTool() {
  const { capabilities, jobs, upsertJobLocal, notify } = useVersa();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [lastJobId, setLastJobId] = useState<string | null>(null);

  const officeCaps = capabilities?.engines.office_to_pdf;
  const latestJob = lastJobId ? jobs.find((j) => j.id === lastJobId) : null;

  const addFiles = (incoming: FileList | File[]) => {
    const valid = Array.from(incoming).filter((f) => ACCEPTED_OFFICE_REGEX.test(f.name));
    if (valid.length === 0) {
      notify(
        'Formatos soportados: Word (.docx/.doc/.rtf/.odt), Excel (.xlsx/.xls/.csv/.ods) y PowerPoint (.pptx/.ppt/.odp).',
        'error',
      );
      return;
    }
    setFiles((prev) => [...prev, ...valid]);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files?.length) addFiles(e.dataTransfer.files);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (files.length === 0) return;

    setSubmitting(true);
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append('files', f));
      const res = await versaApi.submitOfficeToPdf(fd);
      upsertJobLocal(res.job);
      setLastJobId(res.job.id);
      notify('Conversión Office → PDF enviada a la Cola en Vivo.', 'success');
    } catch (err) {
      notify((err as Error).message || 'Error al convertir los documentos.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const providerLabel =
    officeCaps?.provider === 'ms_office' || officeCaps?.provider === 'ms_word'
      ? 'Microsoft Office Nativo'
      : officeCaps?.provider === 'libreoffice'
        ? 'LibreOffice Headless'
        : 'No detectado en este equipo';

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <section className="rounded-2xl bg-[#121722]/95 border border-slate-800/90 p-5 sm:p-7 shadow-2xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-violet-300 mb-1">
              <Server className="w-3.5 h-3.5" />
              <span>Motor: {providerLabel}</span>
            </div>
            <h1 className="text-xl font-extrabold text-white">Office a PDF</h1>
            <p className="text-xs text-slate-400">
              Convierte Word, Excel y PowerPoint a PDF respetando fuentes, tablas y diseño original
            </p>
          </div>
        </div>

        {officeCaps && !officeCaps.available && (
          <div className="flex items-start gap-2.5 rounded-xl bg-amber-500/12 border border-amber-500/30 p-4 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Motor Office no detectado en este equipo</p>
              <p className="text-amber-200/80 mt-0.5">
                Para convertir documentos en esta máquina instala Microsoft Office o LibreOffice (
                <code className="font-mono">winget install TheDocumentFoundation.LibreOffice</code>).
              </p>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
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
              multiple
              accept=".doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,.odp,.rtf,.csv"
              onChange={(e) => {
                if (e.target.files?.length) addFiles(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            <div className="w-12 h-12 rounded-2xl bg-[#121722] border border-slate-800 flex items-center justify-center mx-auto mb-3 text-violet-300">
              <UploadCloud className="w-6 h-6" />
            </div>
            <p className="text-sm font-bold text-white">
              Arrastra archivos Word, Excel o PowerPoint aquí
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Soporta .docx, .doc, .xlsx, .xls, .pptx, .ppt, .odt, .rtf y .csv (1 archivo → PDF,
              lote → .ZIP)
            </p>
          </div>

          {files.length > 0 && (
            <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
              {files.map((f, idx) => {
                const ext = f.name.split('.').pop()?.toUpperCase() || 'DOC';
                return (
                  <div
                    key={`${f.name}-${idx}`}
                    className="rounded-xl bg-[#0B0E14] border border-slate-800 px-3.5 py-2.5 flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="px-2 py-0.5 rounded bg-violet-500/15 border border-violet-500/30 text-[10px] font-bold text-violet-300 shrink-0">
                        {ext}
                      </span>
                      <span className="text-xs font-medium text-white truncate">{f.name}</span>
                      <span className="text-[11px] font-mono text-slate-500 shrink-0">
                        {formatBytes(f.size)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-rose-300 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <button
            type="submit"
            disabled={files.length === 0 || submitting || (officeCaps ? !officeCaps.available : false)}
            className="w-full flex items-center justify-center gap-2 rounded-xl bg-violet-500 hover:bg-violet-400 disabled:opacity-45 px-5 py-3 text-sm font-bold text-white transition cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <FileText className="w-4 h-4" />
            )}
            <span>
              {submitting
                ? 'Enviando a cola...'
                : files.length > 1
                  ? `Convertir ${files.length} documentos a PDF (.ZIP)`
                  : 'Convertir a PDF'}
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
