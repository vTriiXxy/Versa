import type { ToolCategoryId, ToolDefinition } from '../types/versa';

export interface ToolCategoryMeta {
  id: ToolCategoryId;
  label: string;
  description: string;
}

export const TOOL_CATEGORIES: ToolCategoryMeta[] = [
  {
    id: 'multimedia',
    label: 'Multimedia & Video',
    description: 'Descarga, extracción de audio y procesamiento con FFmpeg.',
  },
  {
    id: 'documents',
    label: 'Documentos & PDF',
    description: 'Conversión de Word/Office a PDF, renderizado a imagen y organización.',
  },
  {
    id: 'images',
    label: 'Imágenes & Formato',
    description: 'Conversión rápida entre PNG, JPG y WebP, ajuste de tamaño y optimización.',
  },
  {
    id: 'generators',
    label: 'Generadores & Útiles',
    description: 'Códigos QR personalizables y micro-herramientas instantáneas.',
  },
];

export const TOOLS_REGISTRY: ToolDefinition[] = [
  {
    id: 'downloader',
    name: 'Media Downloader',
    shortName: 'Descargador A/V',
    description:
      'Descarga videos en MP4 hasta 4K o extrae audio MP3, M4A, OPUS y WAV hasta 320 kbps con carátula y metadatos.',
    category: 'multimedia',
    executionMode: 'server',
    availability: 'active',
    accent: 'cyan',
    iconName: 'download',
    keywords: [
      'youtube',
      'video',
      'audio',
      'mp4',
      'mp3',
      'm4a',
      'wav',
      'opus',
      '4k',
      'descargar',
      'musica',
      'playlist',
    ],
  },
  {
    id: 'qr-studio',
    name: 'QR Studio Pro',
    shortName: 'Generador QR',
    description:
      'Genera códigos QR para enlaces, Wi-Fi, WhatsApp o texto con colores, logo central y descarga en SVG/PNG.',
    category: 'generators',
    executionMode: 'client',
    availability: 'active',
    accent: 'emerald',
    iconName: 'qr-code',
    keywords: ['qr', 'codigo', 'wifi', 'enlace', 'url', 'svg', 'png', 'whatsapp', 'correo', 'generador'],
  },
  {
    id: 'image-converter',
    name: 'Conversor de Imágenes',
    shortName: 'PNG ↔ JPG ↔ WebP',
    description:
      'Convierte imágenes entre PNG, JPG, WebP e iconos .ICO en lote, redimensiona y comprime al instante en tu navegador.',
    category: 'images',
    executionMode: 'client',
    availability: 'active',
    accent: 'emerald',
    iconName: 'image',
    keywords: ['imagen', 'png', 'jpg', 'jpeg', 'webp', 'ico', 'favicon', 'svg', 'comprimir', 'redimensionar', 'foto', 'zip'],
  },
  {
    id: 'pdf-to-image',
    name: 'PDF a Imágenes HD',
    shortName: 'PDF → PNG / JPG',
    description:
      'Exporta todas las páginas de un PDF a imágenes PNG o JPG de alta nitidez listas para descargar sueltas o en .ZIP.',
    category: 'documents',
    executionMode: 'server',
    availability: 'phase_3',
    phaseLabel: 'Fase 3',
    accent: 'violet',
    iconName: 'file-image',
    keywords: ['pdf', 'png', 'jpg', 'paginas', 'extraer', 'zip', 'documento'],
  },
  {
    id: 'pdf-organizer',
    name: 'Organizador PDF',
    shortName: 'Unir & Dividir PDF',
    description:
      'Une múltiples PDFs, extrae rangos específicos de páginas, convierte imágenes a PDF o reduce su peso.',
    category: 'documents',
    executionMode: 'server',
    availability: 'phase_3',
    phaseLabel: 'Fase 3',
    accent: 'violet',
    iconName: 'files',
    keywords: ['pdf', 'unir', 'combinar', 'dividir', 'separar', 'comprimir', 'imagenes a pdf'],
  },
  {
    id: 'office-to-pdf',
    name: 'Office a PDF',
    shortName: 'Word / Excel → PDF',
    description:
      'Convierte archivos Word (.docx), Excel (.xlsx) y PowerPoint (.pptx) a PDF con fidelidad nativa.',
    category: 'documents',
    executionMode: 'server',
    availability: 'phase_3',
    phaseLabel: 'Fase 3',
    accent: 'violet',
    iconName: 'file-text',
    keywords: ['word', 'docx', 'excel', 'xlsx', 'ppt', 'powerpoint', 'pdf', 'office', 'convertir'],
  },
  {
    id: 'local-media-studio',
    name: 'Estudio FFmpeg Local',
    shortName: 'Conversor Video/Audio',
    description:
      'Comprime videos pesados para compartir, extrae pistas de audio de archivos locales o convierte clips a GIF.',
    category: 'multimedia',
    executionMode: 'server',
    availability: 'phase_4',
    phaseLabel: 'Fase 4',
    accent: 'cyan',
    iconName: 'film',
    keywords: ['ffmpeg', 'video', 'comprimir', 'mp4', 'mkv', 'gif', 'audio', 'local'],
  },
];

export function getToolById(id: string): ToolDefinition | undefined {
  return TOOLS_REGISTRY.find((tool) => tool.id === id);
}
