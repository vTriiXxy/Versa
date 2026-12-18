export type TargetImageFormat = 'webp' | 'jpeg' | 'png' | 'ico';

export type ResizeMode = 'original' | 'scale' | 'max_width';

export interface ImageConvertOptions {
  format: TargetImageFormat;
  quality: number; // 10 - 100
  backgroundColor: string;
  resizeMode: ResizeMode;
  scalePercent: number; // 10 - 100
  maxWidth: number;
  icoSize: 32 | 64 | 128 | 256;
}

export interface ConvertedImageResult {
  blob: Blob;
  outputUrl: string;
  outputFilename: string;
  originalWidth: number;
  originalHeight: number;
  outputWidth: number;
  outputHeight: number;
}

const MIME_MAP: Record<Exclude<TargetImageFormat, 'ico'>, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};

const EXT_MAP: Record<TargetImageFormat, string> = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
  ico: 'ico',
};

export function replaceFileExtension(filename: string, newExt: string): string {
  const dotIdx = filename.lastIndexOf('.');
  const base = dotIdx > 0 ? filename.slice(0, dotIdx) : filename;
  return `${base}.${newExt}`;
}

async function loadImageSource(file: File): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');

  if (!isSvg && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Fallback to HTMLImageElement below
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error(`No se pudo decodificar la imagen "${file.name}".`));
      el.src = objectUrl;
    });

    const width = img.naturalWidth || img.width || 512;
    const height = img.naturalHeight || img.height || 512;

    return {
      source: img,
      width,
      height,
      cleanup: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function computeTargetDimensions(
  srcW: number,
  srcH: number,
  opts: ImageConvertOptions,
): { width: number; height: number } {
  if (opts.format === 'ico') {
    return { width: opts.icoSize, height: opts.icoSize };
  }
  if (opts.resizeMode === 'scale') {
    const factor = Math.max(0.05, Math.min(1, opts.scalePercent / 100));
    return {
      width: Math.max(1, Math.round(srcW * factor)),
      height: Math.max(1, Math.round(srcH * factor)),
    };
  }
  if (opts.resizeMode === 'max_width') {
    const limit = Math.max(16, Math.round(opts.maxWidth));
    if (srcW > limit) {
      const ratio = limit / srcW;
      return {
        width: limit,
        height: Math.max(1, Math.round(srcH * ratio)),
      };
    }
  }
  return { width: srcW, height: srcH };
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error(`El navegador no pudo exportar en formato ${mimeType}.`));
        }
      },
      mimeType,
      quality,
    );
  });
}

/**
 * Envuelve un payload PNG válido en un contenedor estándar Windows `.ico` (PNG-in-ICO),
 * compatible con Windows, favicons web y editores gráficos.
 */
async function wrapPngAsIco(pngBlob: Blob, size: number): Promise<Blob> {
  const pngBytes = new Uint8Array(await pngBlob.arrayBuffer());
  const headerSize = 6 + 16; // ICONDIR (6) + 1 ICONDIRENTRY (16)
  const out = new Uint8Array(headerSize + pngBytes.length);
  const view = new DataView(out.buffer);

  // ICONDIR
  view.setUint16(0, 0, true); // Reserved
  view.setUint16(2, 1, true); // Type 1 = ICO
  view.setUint16(4, 1, true); // Image count = 1

  // ICONDIRENTRY (0 encodes 256px in ICO spec)
  const iconDim = size >= 256 ? 0 : size;
  out[6] = iconDim;
  out[7] = iconDim;
  out[8] = 0; // Color palette count
  out[9] = 0; // Reserved
  view.setUint16(10, 1, true); // Color planes
  view.setUint16(12, 32, true); // Bits per pixel
  view.setUint32(14, pngBytes.length, true); // Image data size
  view.setUint32(18, headerSize, true); // Offset to PNG bytes

  out.set(pngBytes, headerSize);
  return new Blob([out], { type: 'image/x-icon' });
}

export async function convertImageFile(
  file: File,
  opts: ImageConvertOptions,
): Promise<ConvertedImageResult> {
  const loaded = await loadImageSource(file);

  try {
    const { width: outW, height: outH } = computeTargetDimensions(
      loaded.width,
      loaded.height,
      opts,
    );

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('No se pudo inicializar el motor gráfico Canvas 2D.');
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (opts.format === 'jpeg') {
      ctx.fillStyle = opts.backgroundColor || '#FFFFFF';
      ctx.fillRect(0, 0, outW, outH);
    }

    if (opts.format === 'ico') {
      // Fit proportionally centered inside the square icon canvas
      const scale = Math.min(outW / loaded.width, outH / loaded.height);
      const drawW = Math.round(loaded.width * scale);
      const drawH = Math.round(loaded.height * scale);
      const dx = Math.round((outW - drawW) / 2);
      const dy = Math.round((outH - drawH) / 2);
      ctx.drawImage(loaded.source, dx, dy, drawW, drawH);
    } else {
      ctx.drawImage(loaded.source, 0, 0, outW, outH);
    }

    const q = Math.max(0.1, Math.min(1, opts.quality / 100));
    let outBlob: Blob;

    if (opts.format === 'ico') {
      const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
      outBlob = await wrapPngAsIco(pngBlob, outW);
    } else {
      outBlob = await canvasToBlob(canvas, MIME_MAP[opts.format], q);
    }

    const outputUrl = URL.createObjectURL(outBlob);
    const outputFilename = replaceFileExtension(file.name, EXT_MAP[opts.format]);

    return {
      blob: outBlob,
      outputUrl,
      outputFilename,
      originalWidth: loaded.width,
      originalHeight: loaded.height,
      outputWidth: outW,
      outputHeight: outH,
    };
  } finally {
    loaded.cleanup();
  }
}
