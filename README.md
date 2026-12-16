# 📥 YouTube Video Downloader (v4.0.0)

Servicio local modular y aplicación CLI en Python para descargar videos de YouTube en **MP4** con selección de resolución o extraer audio (**MP3 / M4A / OPUS / WAV**) con bitrate configurable, metadatos y carátula incrustada.

Diseñado con arquitectura **API-First (`FastAPI` + `SSE`)** para usarlo desde su **Interfaz Web Local**, por **consola/CLI**, o acoplado como microservicio a otros proyectos personales.

---

### 🏗️ Estructura del Proyecto

```text
Downloader/
├── downloader_app/               # Paquete principal importable y acoplable
│   ├── config.py                 # Configuración centralizada por variables de entorno
│   ├── core/                     # Dominio puro (sin HTTP ni consola)
│   │   ├── models.py             # DTOs (DownloadOptions, ProgressEvent, VideoInfo, JobStatus)
│   │   ├── validators.py         # Validadores de URLs, calidades, formatos y cookies
│   │   ├── system.py             # Detección de FFmpeg, JS runtimes y carpeta Descargas del SO
│   │   └── engine.py             # Motor yt-dlp con reintentos en cascada y cancelación por hilos
│   ├── services/
│   │   └── job_manager.py        # Cola asíncrona multi-tarea y pub/sub para eventos SSE
│   ├── web/
│   │   ├── schemas.py            # Contratos Pydantic (OpenAPI / Swagger)
│   │   ├── app.py                # Microservicio FastAPI (/api/v1/...)
│   │   └── static/               # Frontend Web Local (HTML + CSS + JS)
│   └── cli/
│       └── main.py               # Argumentos CLI y menú interactivo en consola
├── tests/                        # Suite de pruebas unitarias e integración por capas
│   ├── test_core.py
│   ├── test_job_manager.py
│   ├── test_cli.py
│   └── test_web_api.py
├── downloader.py                 # Punto de entrada rápido (`--web`, CLI o menú)
├── requirements.txt
├── README.md
└── LICENSE
```

---

### ✨ Características Principales

* 🌐 **Panel Web Local Moderno (`--web`):** Vista previa con miniatura y calidades del video, cola asíncrona con barras de progreso en vivo (Server-Sent Events), cancelación instantánea y acceso directo a tus carpetas MP4/MP3.
* 🔌 **API REST v1 Documentada (`/docs`):** Lista para integrar con otros servicios locales (dashboards propios, bots, automatizaciones), con CORS configurable y esquema OpenAPI interactivo.
* 🎬 **Selector de Calidad de Video (MP4):** `best` (máxima), `2160p (4K)`, `1440p (2K)`, `1080p`, `720p`, `480p` y `360p`.
* 🎵 **Perfiles de Audio + Carátula y Metadatos:** `mp3`, `m4a`, `opus` y `wav` en `320`, `256`, `192` o `128 kbps`, incrustando etiquetas, capítulos y portada cuando aplica.
* 🗂️ **Detección Real de Carpeta Descargas:** Lee `User Shell Folders` en Windows (ej. `D:\...` o `OneDrive`) y `XDG_DOWNLOAD_DIR` en Linux.
* ⚡ **Auto-detección de Runtime JS y FFmpeg:** Habilita automáticamente `Node.js`, `Deno`, `Bun` o `QuickJS` (`ejs:github`) y localiza `FFmpeg` incluso en instalaciones de `WinGet`.

---

### 🚀 Instalación y Puesta en Marcha

1. **Requisitos previos:** Python 3.10+ y **FFmpeg** (`winget install Gyan.FFmpeg` en Windows).
2. **Instalar dependencias Python:**
   ```bash
   pip install -r requirements.txt
   ```
3. **Iniciar la Interfaz Web Local (recomendado):**
   ```bash
   python downloader.py --web
   ```
   * **Panel Web:** http://127.0.0.1:8000
   * **Documentación API (Swagger):** http://127.0.0.1:8000/docs

   *(Opciones adicionales: `--host 0.0.0.0 --port 9000 --no-browser`)*

4. **Uso desde consola (Interactivo o CLI directo):**
   ```bash
   # Menú interactivo clásico
   python downloader.py

   # Consultar metadatos sin descargar
   python downloader.py "https://www.youtube.com/watch?v=VIDEO_ID" --info

   # Descargar MP4 hasta 1080p o MP3 a 320 kbps
   python downloader.py "https://www.youtube.com/watch?v=VIDEO_ID" -m video -q 1080p
   python downloader.py "https://www.youtube.com/watch?v=VIDEO_ID" -m audio -q 320
   ```

5. **Ejecutar toda la suite de pruebas:**
   ```bash
   python -m unittest discover -s tests -v
   ```

---

### 🔗 Integración con Otros Servicios (API REST v1 & Variables de Entorno)

#### Endpoints principales
* `GET  /api/v1/health` — Estado del servicio, FFmpeg, runtimes JS y rutas activas.
* `GET  /api/v1/catalog` — Catálogo de modos, resoluciones, formatos y valores por defecto.
* `GET  /api/v1/info?url=...` — Metadatos, miniatura y resoluciones disponibles de un enlace.
* `POST /api/v1/jobs` — Encola una nueva descarga en segundo plano (`201 Created`).
* `GET  /api/v1/jobs` / `GET /api/v1/jobs/{job_id}` — Estado y progreso de las tareas.
* `POST /api/v1/jobs/{job_id}/cancel` — Cancela una descarga en cola o activa.
* `DELETE /api/v1/jobs/finished` — Limpia el historial de tareas finalizadas.
* `GET  /api/v1/events` — Stream **SSE (`text/event-stream`)** con eventos `snapshot`, `job_created`, `job_updated` y `jobs_cleared`.

#### Variables de entorno soportadas (`downloader_app/config.py`)
| Variable | Valor por defecto | Descripción |
| :--- | :--- | :--- |
| `DOWNLOADER_HOST` | `127.0.0.1` | Host de escucha del servidor web |
| `DOWNLOADER_PORT` | `8000` | Puerto HTTP del servicio |
| `DOWNLOADER_OUTPUT_DIR` | *(Descargas del SO)* | Carpeta base personalizada para guardar archivos |
| `DOWNLOADER_MAX_WORKERS` | `2` | Descargas simultáneas máximas en el `JobManager` |
| `DOWNLOADER_COOKIES` | `auto` | Modo de cookies por defecto (`auto`, `chrome`, `firefox`, `none`, etc.) |
| `DOWNLOADER_CORS_ORIGINS` | `*` | Orígenes CORS permitidos separados por coma |

---

### ⚖️ Aviso Legal y Licencia

Software con fines educativos y de uso personal. Publicado bajo **Licencia MIT** (ver [LICENSE](LICENSE)).

© 2025 - 2026 Cristopher Macaya ([vTriiXxy](https://github.com/vTriiXxy)) • Diseñado & Creado con ❤️
