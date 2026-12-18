import QRCode from 'qrcode';

export type QrErrorLevel = 'L' | 'M' | 'Q' | 'H';
export type QrModuleShape = 'square' | 'rounded' | 'dots';

export interface QrRenderConfig {
  text: string;
  errorLevel: QrErrorLevel;
  fgColor: string;
  bgColor: string;
  transparentBg: boolean;
  marginModules: number;
  shape: QrModuleShape;
  logoDataUrl: string | null;
  logoScalePercent: number; // 14 - 30
}

export interface QrMatrixData {
  size: number;
  data: Uint8Array;
}

export function buildQrMatrix(text: string, errorLevel: QrErrorLevel): QrMatrixData | null {
  const clean = text.trim();
  if (!clean) return null;
  try {
    const qr = QRCode.create(clean, { errorCorrectionLevel: errorLevel });
    return {
      size: qr.modules.size,
      data: qr.modules.data,
    };
  } catch {
    return null;
  }
}

/**
 * Calcula la relación de contraste WCAG entre color de módulo y fondo para avisar
 * si un lector de cámara podría tener problemas al escanear el código QR.
 */
export function computeContrastRatio(hexA: string, hexB: string): number {
  const parseHex = (hex: string): [number, number, number] => {
    const clean = hex.replace('#', '').trim();
    const full =
      clean.length === 3
        ? clean
            .split('')
            .map((c) => c + c)
            .join('')
        : clean;
    const num = Number.parseInt(full, 16);
    if (Number.isNaN(num)) return [0, 0, 0];
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  };

  const relLuminance = ([r, g, b]: [number, number, number]): number => {
    const channel = (c: number) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  };

  const lumA = relLuminance(parseHex(hexA));
  const lumB = relLuminance(parseHex(hexB));
  const brighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (brighter + 0.05) / (darker + 0.05);
}

function isModuleInLogoCutout(
  row: number,
  col: number,
  size: number,
  logoScalePercent: number,
): boolean {
  const cutoutFraction = (logoScalePercent + 5) / 100; // padding extra alrededor del logo
  const cutoutModules = size * cutoutFraction;
  const start = (size - cutoutModules) / 2;
  const end = start + cutoutModules;
  return col + 0.5 >= start && col + 0.5 <= end && row + 0.5 >= start && row + 0.5 <= end;
}

function isFinderPattern(row: number, col: number, size: number): boolean {
  const inTopLeft = row < 7 && col < 7;
  const inTopRight = row < 7 && col >= size - 7;
  const inBottomLeft = row >= size - 7 && col < 7;
  return inTopLeft || inTopRight || inBottomLeft;
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function buildQrSvgString(matrix: QrMatrixData, cfg: QrRenderConfig, pxSize = 512): string {
  const totalModules = matrix.size + cfg.marginModules * 2;
  const unit = pxSize / totalModules;
  const offset = cfg.marginModules;
  const hasLogo = Boolean(cfg.logoDataUrl);

  const rects: string[] = [];

  for (let r = 0; r < matrix.size; r++) {
    for (let c = 0; c < matrix.size; c++) {
      const idx = r * matrix.size + c;
      if (!matrix.data[idx]) continue;
      if (hasLogo && isModuleInLogoCutout(r, c, matrix.size, cfg.logoScalePercent)) {
        continue;
      }

      const x = ((c + offset) * unit).toFixed(2);
      const y = ((r + offset) * unit).toFixed(2);
      const w = unit.toFixed(2);
      const isFinder = isFinderPattern(r, c, matrix.size);

      if (cfg.shape === 'dots' && !isFinder) {
        const cx = ((c + offset + 0.5) * unit).toFixed(2);
        const cy = ((r + offset + 0.5) * unit).toFixed(2);
        const rad = (unit * 0.42).toFixed(2);
        rects.push(`<circle cx="${cx}" cy="${cy}" r="${rad}" fill="${escapeXmlAttr(cfg.fgColor)}" />`);
      } else if (cfg.shape === 'rounded' && !isFinder) {
        const rad = (unit * 0.28).toFixed(2);
        rects.push(
          `<rect x="${x}" y="${y}" width="${w}" height="${w}" rx="${rad}" fill="${escapeXmlAttr(cfg.fgColor)}" />`,
        );
      } else {
        rects.push(
          `<rect x="${x}" y="${y}" width="${(unit + 0.04).toFixed(2)}" height="${(unit + 0.04).toFixed(2)}" fill="${escapeXmlAttr(cfg.fgColor)}" />`,
        );
      }
    }
  }

  let logoLayer = '';
  if (cfg.logoDataUrl) {
    const qrAreaPx = matrix.size * unit;
    const badgeSide = qrAreaPx * ((cfg.logoScalePercent + 4) / 100);
    const logoSide = qrAreaPx * (cfg.logoScalePercent / 100);
    const badgeX = ((pxSize - badgeSide) / 2).toFixed(2);
    const badgeY = ((pxSize - badgeSide) / 2).toFixed(2);
    const logoX = ((pxSize - logoSide) / 2).toFixed(2);
    const logoY = ((pxSize - logoSide) / 2).toFixed(2);
    const badgeFill = cfg.transparentBg ? '#FFFFFF' : cfg.bgColor;
    const badgeRx = (badgeSide * 0.18).toFixed(2);

    logoLayer = `
  <rect x="${badgeX}" y="${badgeY}" width="${badgeSide.toFixed(2)}" height="${badgeSide.toFixed(2)}" rx="${badgeRx}" fill="${escapeXmlAttr(badgeFill)}" />
  <image href="${escapeXmlAttr(cfg.logoDataUrl)}" x="${logoX}" y="${logoY}" width="${logoSide.toFixed(2)}" height="${logoSide.toFixed(2)}" preserveAspectRatio="xMidYMid meet" />`;
  }

  const bgRect = cfg.transparentBg
    ? ''
    : `<rect width="${pxSize}" height="${pxSize}" fill="${escapeXmlAttr(cfg.bgColor)}" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pxSize} ${pxSize}" width="${pxSize}" height="${pxSize}" shape-rendering="geometricPrecision">
  ${bgRect}
  ${rects.join('\n  ')}${logoLayer}
</svg>`;
}

export async function renderQrToCanvas(
  canvas: HTMLCanvasElement,
  matrix: QrMatrixData,
  cfg: QrRenderConfig,
  pxSize: number,
): Promise<void> {
  canvas.width = pxSize;
  canvas.height = pxSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, pxSize, pxSize);
  if (!cfg.transparentBg) {
    ctx.fillStyle = cfg.bgColor;
    ctx.fillRect(0, 0, pxSize, pxSize);
  }

  const totalModules = matrix.size + cfg.marginModules * 2;
  const unit = pxSize / totalModules;
  const offset = cfg.marginModules;
  const hasLogo = Boolean(cfg.logoDataUrl);

  ctx.fillStyle = cfg.fgColor;

  for (let r = 0; r < matrix.size; r++) {
    for (let c = 0; c < matrix.size; c++) {
      const idx = r * matrix.size + c;
      if (!matrix.data[idx]) continue;
      if (hasLogo && isModuleInLogoCutout(r, c, matrix.size, cfg.logoScalePercent)) {
        continue;
      }

      const x = (c + offset) * unit;
      const y = (r + offset) * unit;
      const isFinder = isFinderPattern(r, c, matrix.size);

      if (cfg.shape === 'dots' && !isFinder) {
        ctx.beginPath();
        ctx.arc(x + unit / 2, y + unit / 2, unit * 0.42, 0, Math.PI * 2);
        ctx.fill();
      } else if (cfg.shape === 'rounded' && !isFinder) {
        const rad = unit * 0.28;
        ctx.beginPath();
        if (typeof ctx.roundRect === 'function') {
          ctx.roundRect(x, y, unit, unit, rad);
        } else {
          ctx.rect(x, y, unit, unit);
        }
        ctx.fill();
      } else {
        ctx.fillRect(x, y, unit + 0.35, unit + 0.35);
      }
    }
  }

  if (cfg.logoDataUrl) {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('No se pudo cargar el logo central.'));
      el.src = cfg.logoDataUrl!;
    });

    const qrAreaPx = matrix.size * unit;
    const badgeSide = qrAreaPx * ((cfg.logoScalePercent + 4) / 100);
    const logoSide = qrAreaPx * (cfg.logoScalePercent / 100);
    const badgeX = (pxSize - badgeSide) / 2;
    const badgeY = (pxSize - badgeSide) / 2;
    const logoX = (pxSize - logoSide) / 2;
    const logoY = (pxSize - logoSide) / 2;

    ctx.fillStyle = cfg.transparentBg ? '#FFFFFF' : cfg.bgColor;
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(badgeX, badgeY, badgeSide, badgeSide, badgeSide * 0.18);
    } else {
      ctx.rect(badgeX, badgeY, badgeSide, badgeSide);
    }
    ctx.fill();

    // Preservar proporción del logo centrado
    const ratio = Math.min(logoSide / (img.naturalWidth || logoSide), logoSide / (img.naturalHeight || logoSide));
    const drawW = (img.naturalWidth || logoSide) * ratio;
    const drawH = (img.naturalHeight || logoSide) * ratio;
    ctx.drawImage(img, logoX + (logoSide - drawW) / 2, logoY + (logoSide - drawH) / 2, drawW, drawH);
  }
}

export function escapeWifiValue(value: string): string {
  return value.replace(/([\\;,:"])/g, '\\$1');
}

export function buildWifiQrPayload(opts: {
  ssid: string;
  password: string;
  encryption: 'WPA' | 'WEP' | 'nopass';
  hidden: boolean;
}): string {
  const ssid = escapeWifiValue(opts.ssid.trim());
  if (!ssid) return '';
  const pass = opts.encryption === 'nopass' ? '' : escapeWifiValue(opts.password);
  return `WIFI:T:${opts.encryption};S:${ssid};P:${pass};H:${opts.hidden ? 'true' : 'false'};;`;
}
