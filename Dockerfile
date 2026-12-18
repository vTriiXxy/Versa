# ==============================================================================
# Versa — Daily Utility Suite (Multi-stage Docker Build)
# Stage 1: Compila el frontend React + Vite + Tailwind
# Stage 2: Imagen final ligera con Python + FastAPI + FFmpeg + LibreOffice + Node
# ==============================================================================

FROM node:22-bookworm-slim AS frontend-builder
WORKDIR /build/frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci

COPY frontend/ ./
RUN npm run build


FROM python:3.12-slim-bookworm AS runtime
WORKDIR /app

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    VERSA_MODE=server \
    VERSA_HOST=0.0.0.0 \
    VERSA_PORT=8000 \
    VERSA_TEMP_DIR=/data/versa_workspace

# Dependencias nativas para procesamiento multimedia (FFmpeg), Office -> PDF (LibreOffice) y JS runtime (Node)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ffmpeg \
    libreoffice-nogui \
    libreoffice-writer \
    libreoffice-calc \
    libreoffice-impress \
    fonts-liberation \
    fonts-dejavu-core \
    && rm -rf /var/lib/apt/lists/*

# Reutilizar binario oficial de Node 22 LTS desde Stage 1 como runtime JS para yt-dlp
COPY --from=frontend-builder /usr/local/bin/node /usr/local/bin/node

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY versa/ ./versa/
COPY downloader_app/ ./downloader_app/
COPY assets/ ./assets/
COPY start.py downloader.py LICENSE README.md ./
COPY --from=frontend-builder /build/frontend/dist ./frontend/dist

RUN mkdir -p /data/versa_workspace

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/v1/system/health', timeout=3)" || exit 1

CMD ["python", "start.py", "--mode", "server", "--no-browser"]
