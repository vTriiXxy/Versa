<p align="center">
  <img src="assets/brand/versa-banner.svg" alt="Versa — Daily Utility Suite" width="100%" />
</p>

<h1 align="center">Versa — Daily Utility Suite</h1>

<p align="center">
  <strong>Suite de utilidades diarias todo en uno para descarga multimedia, gestión de PDF y conversión de formatos.</strong><br/>
  Sin límites artificiales • Sin cuentas • Diseñada para correr en tu PC local hoy y en tu servidor o VPS mañana.
</p>

---

## ✨ Filosofía y Arquitectura

**Versa** nace para reunir en una sola aplicación rápida y privada todas esas herramientas cotidianas que en internet suelen estar bloqueadas tras límites de tamaño, registros obligatorios o anuncios invasivos.

Combina una **interfaz SPA moderna en React + TypeScript + Tailwind CSS** con un **Monolito Modular en Python (`FastAPI` + `SSE`)**:

* ⚡ **Ejecución Híbrida (*Client-First + Backend Native*):** Las herramientas ligeras corren a `0 ms` directo en el navegador, mientras que los trabajos pesados aprovechan motores nativos como `yt-dlp`, `FFmpeg`, `PyMuPDF` y `Office/LibreOffice`.
* 🖥️ **Modo Dual (`VERSA_MODE=local | server`):**
  * **`local` (PC Personal):** Guarda tus descargas directo en tu carpeta `Descargas` del sistema operativo, habilita botones para abrir carpetas nativas y arranca sin pantallas de login.
  * **`server` (Servidor Casero / NAS / VPS):** Aísla cada trabajo en contenedores temporales con **auto-limpieza `TTL`**, entrega todos los archivos vía navegador y permite proteger la suite con un **`PIN` privado (`VERSA_PIN`)**.
* 🔄 **Bandeja Global en Tiempo Real (`SSE`) y Paleta `Ctrl + K`:** Encola múltiples tareas pesadas en paralelo y cambia libremente entre utilidades sin perder de vista el progreso en vivo.

---

## 🗺️ Estado de Módulos por Fases

| Módulo | Categoría | Motor | Estado |
| :--- | :--- | :--- | :--- |
| **Media Downloader** (MP4 hasta 4K / Audio MP3, M4A, OPUS, WAV hasta 320 kbps + carátula) | Multimedia | `yt-dlp` + `FFmpeg` | ✅ **Activo (Fase 1)** |
| **QR Studio Pro** (Enlaces, Wi-Fi, WhatsApp, colores, logo central, exportación `SVG`/`PNG`) | Generadores | React Client-Side (`0 ms`) | ✅ **Activo (Fase 2)** |
| **Conversor & Compresor de Imágenes** (`PNG ↔ JPG ↔ WebP ↔ ICO`, redimensionado y `.ZIP` en lote) | Imágenes | Canvas API + JSZip (`0 ms`) | ✅ **Activo (Fase 2)** |
| **Suite PDF** (`PDF → PNG/JPG` en `.zip`, `Imágenes → PDF`, unir, dividir, comprimir) | Documentos | `PyMuPDF` + `Pillow` | ✅ **Activo (Fase 3)** |
| **Office a PDF** (`Word / Excel / PowerPoint → PDF`) | Documentos | MS Office Nativo / LibreOffice | ✅ **Activo (Fase 3)** |
| **Estudio Multimedia Local** (Comprimir video, extraer/convertir audio, `Video → GIF` y recorte) | Multimedia | `FFmpeg` + `FFprobe` + Docker VPS | ✅ **Activo (Fase 4)** |

---

## 🚀 Instalación y Puesta en Marcha (`git clone` y correr)

### 1. Requisitos previos
* **Python 3.10+**
* **Node.js 18+** *(necesario solo la primera vez para compilar la interfaz React)*
* **FFmpeg** *(recomendado para combinar video 1080p+/4K y extraer MP3: `winget install Gyan.FFmpeg` en Windows)*

### 2. Clonar e instalar dependencias
```bash
git clone https://github.com/vTriiXxy/Versa.git
cd Versa
pip install -r requirements.txt
```

### 3. Iniciar Versa (un solo comando)
```bash
python start.py
```
> La primera vez que ejecutes `python start.py`, si la carpeta `frontend/dist` aún no está compilada, **Versa instalará y compilará automáticamente la SPA de React** y abrirá tu navegador en **`http://127.0.0.1:8000`**.

#### Opciones útiles de arranque
```bash
# Modo Servidor / Red Local o VPS protegido con PIN en el puerto 9000
python start.py --mode server --port 9000 --pin 2468

# Recompilar la interfaz React manualmente tras cambios en frontend/
python start.py --rebuild-ui

# Uso clásico directo desde terminal / CLI para descargas rápidas
python downloader.py "https://www.youtube.com/watch?v=VIDEO_ID" -m video -q 1080p
```

---

## 🐳 Despliegue en Servidor Casero / NAS / VPS (Docker)

El repositorio incluye un [`Dockerfile`](Dockerfile) multi-etapa y [`docker-compose.yml`](docker-compose.yml) listos con **Python + React compilado + FFmpeg + LibreOffice + Node.js**:

```bash
git clone https://github.com/vTriiXxy/Versa.git
cd Versa
cp .env.example .env      # Define tu VERSA_PIN antes de exponerlo a internet
docker compose up -d --build
```

Versa arrancará automáticamente en modo `server` con limpieza automática por TTL y bloqueo por PIN.

---

## ⚙️ Variables de Entorno (`versa/config.py`)

| Variable | Por defecto | Descripción |
| :--- | :--- | :--- |
| `VERSA_MODE` | `local` | `local` (PC personal) o `server` (VPS / servidor casero aislado) |
| `VERSA_HOST` | `127.0.0.1` *(o `0.0.0.0` en server)* | Dirección IP de escucha del servidor |
| `VERSA_PORT` | `8000` | Puerto HTTP único para Frontend + API |
| `VERSA_PIN` | *(vacío)* | Si se define, activa pantalla de desbloqueo y middleware de seguridad |
| `VERSA_TEMP_TTL_MINUTES` | `60` | Minutos antes de auto-eliminar archivos temporales generados |
| `VERSA_MAX_WORKERS` | `3` | Tareas pesadas simultáneas máximas en `VersaJobManager` |
| `VERSA_CONCURRENT_FRAGMENTS` | `6` | Fragmentos DASH/HLS paralelos por descarga en `yt-dlp` (`1`–`16`) |
| `VERSA_FORCE_IPV4` | `0` | Si es `1`, fuerza conexiones IPv4 en `yt-dlp` (útil en redes con IPv6 lento) |
| `VERSA_OUTPUT_DIR` | *(Descargas del SO)* | Carpeta destino personalizada en modo `local` |

---

## 🧪 Ejecutar Pruebas Automatizadas

```bash
python -m unittest discover -s tests -v
```

*(Nota: la última versión independiente del antiguo descargador antes de evolucionar a **Versa** se conserva intacta en el tag histórico [`v4.0.0`](https://github.com/vTriiXxy/Versa/releases/tag/v4.0.0)).*

---

## ⚖️ Licencia

Software de uso personal y educativo publicado bajo **Licencia MIT** (ver [LICENSE](LICENSE)).

© 2025 - 2026 Cristopher Macaya ([vTriiXxy](https://github.com/vTriiXxy)) • Diseñado & Creado con ❤️
