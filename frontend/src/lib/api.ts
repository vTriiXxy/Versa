import type {
  AuthStatus,
  CreateDownloadJobPayload,
  DownloaderCatalog,
  LocalMediaInspectInfo,
  MediaInfo,
  PdfInspectInfo,
  SystemCapabilities,
  VersaJob,
} from '../types/versa';

const TOKEN_STORAGE_KEY = 'versa_access_token';

export function getStoredToken(): string {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredToken(token: string): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function withTokenUrl(path: string): string {
  const token = getStoredToken();
  if (!token) return path;
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}token=${encodeURIComponent(token)}`;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('X-Versa-Token', token);
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: 'same-origin',
  });

  if (!res.ok) {
    let message = `Error HTTP ${res.status}`;
    try {
      const errBody = (await res.json()) as { detail?: string };
      if (errBody?.detail) {
        message = errBody.detail;
      }
    } catch {
      // fallback to status code
    }
    const err = new Error(message) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }

  return (await res.json()) as T;
}

export const versaApi = {
  getAuthStatus: () => apiRequest<AuthStatus>('/api/v1/auth/status'),

  unlockWithPin: async (pin: string) => {
    const data = await apiRequest<{ authenticated: boolean; token: string }>(
      '/api/v1/auth/unlock',
      {
        method: 'POST',
        body: JSON.stringify({ pin }),
      },
    );
    if (data.token) {
      setStoredToken(data.token);
    }
    return data;
  },

  logout: async () => {
    setStoredToken('');
    return apiRequest<{ authenticated: boolean }>('/api/v1/auth/logout', {
      method: 'POST',
    });
  },

  getCapabilities: () => apiRequest<SystemCapabilities>('/api/v1/system/capabilities'),

  openLocalFolder: (target: 'video' | 'audio' | 'downloads') =>
    apiRequest<{ opened: string }>('/api/v1/system/open-folder', {
      method: 'POST',
      body: JSON.stringify({ target }),
    }),

  listJobs: (toolId?: string) => {
    const query = toolId ? `?tool_id=${encodeURIComponent(toolId)}` : '';
    return apiRequest<{ jobs: VersaJob[] }>(`/api/v1/jobs${query}`);
  },

  cancelJob: (jobId: string) =>
    apiRequest<{ job: VersaJob }>(`/api/v1/jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: 'POST',
    }),

  clearFinishedJobs: (toolId?: string) => {
    const query = toolId ? `?tool_id=${encodeURIComponent(toolId)}` : '';
    return apiRequest<{ removed: number }>(`/api/v1/jobs/finished${query}`, {
      method: 'DELETE',
    });
  },

  getDownloaderCatalog: () => apiRequest<DownloaderCatalog>('/api/v1/downloader/catalog'),

  inspectMediaUrl: (url: string, cookies: string) =>
    apiRequest<MediaInfo>(
      `/api/v1/downloader/info?url=${encodeURIComponent(url)}&cookies=${encodeURIComponent(cookies)}`,
    ),

  submitDownloadJob: (payload: CreateDownloadJobPayload) =>
    apiRequest<{ job: VersaJob }>('/api/v1/downloader/jobs', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  inspectPdf: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiRequest<PdfInspectInfo>('/api/v1/pdf/inspect', {
      method: 'POST',
      body: fd,
    });
  },

  submitPdfToImages: (formData: FormData) =>
    apiRequest<{ job: VersaJob }>('/api/v1/pdf/to-images', {
      method: 'POST',
      body: formData,
    }),

  submitPdfMerge: (formData: FormData) =>
    apiRequest<{ job: VersaJob }>('/api/v1/pdf/merge', {
      method: 'POST',
      body: formData,
    }),

  submitPdfSplit: (formData: FormData) =>
    apiRequest<{ job: VersaJob }>('/api/v1/pdf/split', {
      method: 'POST',
      body: formData,
    }),

  submitImagesToPdf: (formData: FormData) =>
    apiRequest<{ job: VersaJob }>('/api/v1/pdf/from-images', {
      method: 'POST',
      body: formData,
    }),

  submitPdfCompress: (formData: FormData) =>
    apiRequest<{ job: VersaJob }>('/api/v1/pdf/compress', {
      method: 'POST',
      body: formData,
    }),

  submitOfficeToPdf: (formData: FormData) =>
    apiRequest<{ job: VersaJob }>('/api/v1/office/to-pdf', {
      method: 'POST',
      body: formData,
    }),

  inspectLocalMedia: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiRequest<LocalMediaInspectInfo>('/api/v1/media/inspect', {
      method: 'POST',
      body: fd,
    });
  },

  submitVideoCompress: (formData: FormData) =>
    apiRequest<{ job: VersaJob }>('/api/v1/media/compress-video', {
      method: 'POST',
      body: formData,
    }),

  submitAudioConvert: (formData: FormData) =>
    apiRequest<{ job: VersaJob }>('/api/v1/media/convert-audio', {
      method: 'POST',
      body: formData,
    }),

  submitVideoToGif: (formData: FormData) =>
    apiRequest<{ job: VersaJob }>('/api/v1/media/to-gif', {
      method: 'POST',
      body: formData,
    }),

  submitVideoConvert: (formData: FormData) =>
    apiRequest<{ job: VersaJob }>('/api/v1/media/convert-video', {
      method: 'POST',
      body: formData,
    }),
};
