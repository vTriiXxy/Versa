export type AppMode = 'local' | 'server';

export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface AuthStatus {
  auth_required: boolean;
  authenticated: boolean;
  mode: AppMode;
}

export interface SystemCapabilities {
  app: string;
  version: string;
  mode: AppMode;
  auth_required: boolean;
  allow_open_folder: boolean;
  temp_ttl_minutes: number;
  platform: string;
  engines: {
    ffmpeg: {
      available: boolean;
      path: string | null;
    };
    js_runtimes: string[];
    office_to_pdf: {
      available: boolean;
      provider: 'ms_office' | 'ms_word' | 'libreoffice' | null;
      libreoffice?: boolean;
      ms_office?: {
        word: boolean;
        excel: boolean;
        powerpoint: boolean;
      };
    };
    pymupdf: boolean;
    pillow: boolean;
    yt_dlp: boolean;
  };
  directories: {
    downloads_dir: string | null;
    video_dir: string | null;
    audio_dir: string | null;
  };
}

export interface VersaJob {
  id: string;
  tool_id: string;
  tool_name: string;
  input_summary: string;
  params: Record<string, unknown>;
  status: JobStatus;
  title: string | null;
  thumbnail: string | null;
  filename: string | null;
  percent: number;
  downloaded_bytes: number | null;
  total_bytes: number | null;
  speed: number | null;
  eta: number | null;
  status_message: string;
  logs: string[];
  output_dir: string | null;
  file_id: string | null;
  download_url: string | null;
  error_message: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

export interface DownloaderCatalog {
  modes: string[];
  video_qualities: string[];
  audio_qualities: string[];
  audio_formats: string[];
  cookie_browsers: string[];
  defaults: {
    mode: 'video' | 'audio';
    video_quality: string;
    audio_quality: string;
    audio_format: string;
    cookie_browser: string;
    embed_metadata: boolean;
    embed_thumbnail: boolean;
    allow_playlist: boolean;
  };
}

export interface MediaInfo {
  title: string;
  uploader: string;
  duration: number | null;
  duration_formatted: string;
  webpage_url: string;
  thumbnail: string | null;
  is_playlist: boolean;
  playlist_count: number | null;
  available_heights: number[];
}

export interface PdfInspectInfo {
  filename: string;
  page_count: number;
  size_bytes: number;
  title: string | null;
  author: string | null;
  first_page_width_pt: number;
  first_page_height_pt: number;
}

export interface LocalMediaInspectInfo {
  filename: string;
  size_bytes: number;
  duration_seconds: number | null;
  duration_formatted: string;
  has_video: boolean;
  has_audio: boolean;
  width: number | null;
  height: number | null;
  video_codec: string | null;
  audio_codec: string | null;
}

export interface CreateDownloadJobPayload {
  url: string;
  mode: 'video' | 'audio';
  video_quality: string;
  audio_quality: string;
  audio_format: string;
  embed_metadata: boolean;
  embed_thumbnail: boolean;
  cookie_browser: string;
  allow_playlist: boolean;
  output_dir?: string | null;
  title?: string | null;
  thumbnail?: string | null;
}

export type ToolCategoryId = 'multimedia' | 'documents' | 'images' | 'generators';

export type ExecutionMode = 'client' | 'server';

export type ToolAvailability = 'active' | 'phase_2' | 'phase_3' | 'phase_4';

export interface ToolDefinition {
  id: string;
  name: string;
  shortName: string;
  description: string;
  category: ToolCategoryId;
  executionMode: ExecutionMode;
  availability: ToolAvailability;
  phaseLabel?: string;
  accent: 'cyan' | 'violet' | 'emerald';
  iconName:
    | 'download'
    | 'qr-code'
    | 'image'
    | 'file-image'
    | 'files'
    | 'file-text'
    | 'film';
  keywords: string[];
}
