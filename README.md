# 📥 YouTube Video Downloader

Un script de consola sencillo, robusto y potente para descargar videos de YouTube en formato de video (MP4) o extraer solo audio (MP3), utilizando el poder de `yt-dlp` y barras de progreso visuales con `tqdm`.

---

### ✨ Características Principales

* 🎬 **Descarga de Video en MP4:** Obtiene la mejor calidad disponible compatible y une automáticamente video y audio.
* 🎵 **Extracción de Audio en MP3:** Extrae y convierte el flujo de audio a formato MP3 a 192 kbps utilizando FFmpeg.
* 📊 **Barras de Progreso Visuales:** Integración limpia con `tqdm` con velocidad de transferencia y bytes descargados en tiempo real.
* 🛡️ **Anti-Bloqueo y Resiliencia:** Configurado con clientes de streaming seguros (`android`, `web`) y sistema de reintento automático para evitar cortes y errores `HTTP Error 403: Forbidden`.
* 🍪 **Soporte Inteligente de Cookies:** Compatible con cookies de navegador y fallback automático si la base de datos está bloqueada o no disponible.
* 🗂️ **Organización Automática:** Guarda las descargas organizadas en carpetas dedicadas (`Downloads MP4` y `Downloads MP3`) dentro del directorio de descargas del usuario.
* 🚫 **Protección contra Descargas Masivas:** Opciones seguras (`noplaylist`) para evitar descargar listas enteras por accidente.

---

### 📋 Requisitos Previos

Antes de empezar, asegúrate de tener instalado en tu sistema:

1. **Python 3.10+**: Descárgalo desde [python.org](https://www.python.org/).
2. **FFmpeg**: Dependencia crítica utilizada por `yt-dlp` para procesar, unir y convertir archivos multimedia.
   * **En Windows (Recomendado vía winget):**
     ```powershell
     winget install Gyan.FFmpeg
     ```
   * O descarga los binarios desde [ffmpeg.org](https://ffmpeg.org/) y agrégalos al `PATH` de tu sistema.

---

### 🚀 Instalación y Uso

1. **Clona el repositorio:**
   ```bash
   git clone https://github.com/vTriiXxy/Downloader.git
   cd Downloader
   ```

2. **Crea y activa un entorno virtual (recomendado):**
   ```bash
   # En Windows
   python -m venv venv
   .\venv\Scripts\activate

   # En Linux / macOS
   python3 -m venv venv
   source venv/bin/activate
   ```

3. **Instala las dependencias:**
   ```bash
   pip install -r requirements.txt
   ```

4. **Ejecuta el script interactivo:**
   ```bash
   python downloader.py
   ```

5. **Ejecutar la suite de pruebas unitarias:**
   ```bash
   python -m unittest test_downloader.py -v
   ```

---

### ⚖️ Aviso Legal (Disclaimer)

Este script se proporciona con fines puramente educativos y de investigación. Los usuarios son los únicos responsables de asegurarse de que no infringen los términos de servicio de YouTube ni los derechos de autor del contenido que descargan. El autor no se responsabiliza del uso indebido que terceros puedan darle a esta herramienta.

---

### 📜 Licencia y Atribución

Este proyecto está protegido bajo la **Licencia MIT**. Cualquier copia, clon, bifurcación (fork) o redistribución de este código debe conservar obligatoriamente los avisos de derechos de autor y la atribución original sin modificaciones:

© 2025 - 2026 Cristopher Macaya ([vTriiXxy](https://github.com/vTriiXxy)) • Todos los derechos reservados.

Diseñado & Creado con ❤️ | Protegido bajo [Licencia MIT](https://github.com/vTriiXxy/vTriiXxy/blob/main/LICENSE) (la cual no pueden cambiar en caso de clonar el repo o reutilizarlo).

