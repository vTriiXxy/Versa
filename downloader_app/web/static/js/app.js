(() => {
  "use strict";

  const state = {
    mode: "video",
    jobs: new Map(),
    preview: null,
    eventSource: null,
  };

  // Referencias DOM
  const el = {
    appVersion: document.getElementById("appVersion"),
    sseStatus: document.getElementById("sseStatus"),
    ffmpegStatus: document.getElementById("ffmpegStatus"),
    jsRuntimeStatus: document.getElementById("jsRuntimeStatus"),
    baseDirLabel: document.getElementById("baseDirLabel"),
    btnOpenVideoFolder: document.getElementById("btnOpenVideoFolder"),
    btnOpenAudioFolder: document.getElementById("btnOpenAudioFolder"),
    form: document.getElementById("downloadForm"),
    urlInput: document.getElementById("urlInput"),
    btnPaste: document.getElementById("btnPaste"),
    btnPreview: document.getElementById("btnPreview"),
    previewCard: document.getElementById("previewCard"),
    previewThumb: document.getElementById("previewThumb"),
    previewTypeBadge: document.getElementById("previewTypeBadge"),
    previewTitle: document.getElementById("previewTitle"),
    previewSub: document.getElementById("previewSub"),
    previewHeights: document.getElementById("previewHeights"),
    btnClosePreview: document.getElementById("btnClosePreview"),
    modeTabs: document.querySelectorAll(".mode-tab"),
    videoOptionsGroup: document.getElementById("videoOptionsGroup"),
    audioOptionsGroup: document.getElementById("audioOptionsGroup"),
    videoQualitySelect: document.getElementById("videoQualitySelect"),
    audioFormatSelect: document.getElementById("audioFormatSelect"),
    audioQualitySelect: document.getElementById("audioQualitySelect"),
    audioBitrateGroup: document.getElementById("audioBitrateGroup"),
    embedMetadataCheck: document.getElementById("embedMetadataCheck"),
    embedThumbnailCheck: document.getElementById("embedThumbnailCheck"),
    embedThumbWrapper: document.getElementById("embedThumbWrapper"),
    cookiesSelect: document.getElementById("cookiesSelect"),
    customOutputInput: document.getElementById("customOutputInput"),
    allowPlaylistCheck: document.getElementById("allowPlaylistCheck"),
    btnSubmit: document.getElementById("btnSubmit"),
    jobsCountBadge: document.getElementById("jobsCountBadge"),
    btnClearFinished: document.getElementById("btnClearFinished"),
    emptyQueueState: document.getElementById("emptyQueueState"),
    jobsList: document.getElementById("jobsList"),
    toastContainer: document.getElementById("toastContainer"),
  };

  function showToast(message, kind = "info") {
    const node = document.createElement("div");
    node.className = `toast toast-${kind}`;
    node.textContent = message;
    el.toastContainer.appendChild(node);
    setTimeout(() => node.remove(), 4200);
  }

  function formatBytes(bytes) {
    if (bytes == null || Number.isNaN(bytes)) return "";
    const units = ["B", "KB", "MB", "GB"];
    let val = Number(bytes);
    let idx = 0;
    while (val >= 1024 && idx < units.length - 1) {
      val /= 1024;
      idx += 1;
    }
    return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
  }

  function formatEta(seconds) {
    if (seconds == null || seconds < 0) return "";
    const s = Math.round(seconds);
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return m > 0 ? `ETA ${m}m ${rem}s` : `ETA ${rem}s`;
  }

  function statusLabel(status) {
    const labels = {
      queued: "En cola",
      running: "Descargando",
      completed: "Completado",
      failed: "Error",
      cancelled: "Cancelado",
    };
    return labels[status] || status;
  }

  function setMode(newMode) {
    state.mode = newMode;
    el.modeTabs.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === newMode);
    });
    const isAudio = newMode === "audio";
    el.videoOptionsGroup.classList.toggle("hidden", isAudio);
    el.audioOptionsGroup.classList.toggle("hidden", !isAudio);
    el.embedThumbWrapper.classList.toggle("hidden", !isAudio);
  }

  function syncAudioFormatUI() {
    const fmt = el.audioFormatSelect.value;
    const isWav = fmt === "wav";
    el.audioBitrateGroup.classList.toggle("hidden", isWav);
    if (isWav) {
      el.embedThumbnailCheck.checked = false;
      el.embedThumbnailCheck.disabled = true;
    } else {
      el.embedThumbnailCheck.disabled = false;
    }
  }

  async function loadHealth() {
    try {
      const res = await fetch("/api/v1/health");
      if (!res.ok) return;
      const data = await res.json();
      el.appVersion.textContent = `v${data.version}`;
      el.baseDirLabel.textContent = data.downloads_dir;
      el.baseDirLabel.title = `MP4: ${data.video_dir}\nMP3: ${data.audio_dir}`;

      el.ffmpegStatus.textContent = data.ffmpeg_available ? "FFmpeg: Activo" : "FFmpeg: No detectado";
      el.ffmpegStatus.className = `status-pill ${data.ffmpeg_available ? "status-ok" : "status-warn"}`;

      const jsText = data.js_runtimes && data.js_runtimes.length > 0
        ? `JS: ${data.js_runtimes.join(", ")}`
        : "JS: Nativo";
      el.jsRuntimeStatus.textContent = jsText;
      el.jsRuntimeStatus.className = `status-pill ${data.js_runtimes.length > 0 ? "status-ok" : ""}`;
    } catch (_err) {
      // Silencioso en carga inicial
    }
  }

  async function inspectUrl() {
    const url = el.urlInput.value.trim();
    if (!url) {
      showToast("Introduce primero una URL de YouTube.", "error");
      el.urlInput.focus();
      return;
    }
    el.btnPreview.disabled = true;
    el.btnPreview.textContent = "⏳ Analizando...";
    try {
      const params = new URLSearchParams({
        url,
        cookies: el.cookiesSelect.value,
      });
      const res = await fetch(`/api/v1/info?${params.toString()}`);
      const body = await res.json();
      if (!res.ok) {
        throw new Error(body.detail || "No se pudo analizar el enlace.");
      }

      state.preview = body;
      renderPreview(body);
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      el.btnPreview.disabled = false;
      el.btnPreview.textContent = "🔍 Analizar";
    }
  }

  function renderPreview(info) {
    el.previewCard.classList.remove("hidden");
    if (info.thumbnail) {
      el.previewThumb.src = info.thumbnail;
      el.previewThumb.classList.remove("hidden");
    } else {
      el.previewThumb.classList.add("hidden");
    }
    el.previewTypeBadge.textContent = info.is_playlist
      ? `Playlist (${info.playlist_count ?? "?"} items)`
      : "Video";
    el.previewTitle.textContent = info.title;
    el.previewSub.textContent = info.is_playlist
      ? info.uploader
      : `${info.uploader} • ${info.duration_formatted}`;

    if (info.is_playlist) {
      el.allowPlaylistCheck.checked = true;
    }

    el.previewHeights.replaceChildren();
    (info.available_heights || []).slice(0, 6).forEach((h) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = "height-chip";
      chip.textContent = `${h}p`;
      chip.title = `Seleccionar ${h}p en calidad de video`;
      chip.addEventListener("click", () => {
        const candidate = `${h}p`;
        const exists = Array.from(el.videoQualitySelect.options).some((o) => o.value === candidate);
        setMode("video");
        el.videoQualitySelect.value = exists ? candidate : "best";
        showToast(`Calidad seleccionada: ${el.videoQualitySelect.value}`, "info");
      });
      el.previewHeights.appendChild(chip);
    });
  }

  function formatJobOptionSummary(options) {
    if (!options) return "";
    if (options.mode === "audio") {
      const fmt = (options.audio_format || "mp3").toUpperCase();
      return fmt === "WAV" ? "WAV" : `${fmt} • ${options.audio_quality} kbps`;
    }
    const q = options.video_quality === "best" ? "Máxima" : options.video_quality;
    return `MP4 • ${q}`;
  }

  function renderJobs() {
    const jobs = Array.from(state.jobs.values()).sort((a, b) =>
      (b.created_at || "").localeCompare(a.created_at || "")
    );

    el.jobsCountBadge.textContent = String(jobs.length);
    el.emptyQueueState.classList.toggle("hidden", jobs.length > 0);
    el.jobsList.replaceChildren();

    jobs.forEach((job) => {
      const card = document.createElement("article");
      card.className = `job-card status-${job.status}`;

      const top = document.createElement("div");
      top.className = "job-top";

      const info = document.createElement("div");
      info.className = "job-info";

      if (job.thumbnail) {
        const img = document.createElement("img");
        img.className = "job-thumb";
        img.src = job.thumbnail;
        img.alt = "";
        info.appendChild(img);
      }

      const titleWrap = document.createElement("div");
      titleWrap.className = "job-title-wrap";

      const title = document.createElement("div");
      title.className = "job-title";
      title.textContent = job.title || job.filename || job.url;
      title.title = job.url;
      titleWrap.appendChild(title);

      const tags = document.createElement("div");
      tags.className = "job-tags";

      const statusTag = document.createElement("span");
      statusTag.className = `tag tag-status-${job.status}`;
      statusTag.textContent = statusLabel(job.status);
      tags.appendChild(statusTag);

      const formatTag = document.createElement("span");
      formatTag.className = "tag";
      formatTag.textContent = formatJobOptionSummary(job.options);
      tags.appendChild(formatTag);

      titleWrap.appendChild(tags);
      info.appendChild(titleWrap);
      top.appendChild(info);

      if (job.status === "queued" || job.status === "running") {
        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "btn btn-danger btn-sm";
        cancelBtn.textContent = "✕ Cancelar";
        cancelBtn.addEventListener("click", () => cancelJob(job.id));
        top.appendChild(cancelBtn);
      }

      card.appendChild(top);

      const track = document.createElement("div");
      track.className = "progress-track";
      const fill = document.createElement("div");
      fill.className = "progress-fill";
      const pct = Math.min(100, Math.max(0, Number(job.percent || 0)));
      fill.style.width = `${pct}%`;
      track.appendChild(fill);
      card.appendChild(track);

      const metrics = document.createElement("div");
      metrics.className = "job-metrics";

      const msg = document.createElement("span");
      msg.className = "job-msg";
      msg.textContent = job.status_message || "";
      msg.title = job.error_message || job.status_message || "";
      metrics.appendChild(msg);

      const statsParts = [`${pct.toFixed(1)}%`];
      if (job.downloaded_bytes != null) {
        const totalTxt = job.total_bytes ? ` / ${formatBytes(job.total_bytes)}` : "";
        statsParts.push(`${formatBytes(job.downloaded_bytes)}${totalTxt}`);
      }
      if (job.speed) {
        statsParts.push(`${formatBytes(job.speed)}/s`);
      }
      if (job.eta != null && job.status === "running") {
        statsParts.push(formatEta(job.eta));
      }

      const rightStats = document.createElement("span");
      rightStats.textContent = statsParts.join(" • ");
      metrics.appendChild(rightStats);

      card.appendChild(metrics);
      el.jobsList.appendChild(card);
    });
  }

  async function submitDownload(ev) {
    ev.preventDefault();
    const url = el.urlInput.value.trim();
    if (!url) {
      showToast("Introduce una URL válida.", "error");
      el.urlInput.focus();
      return;
    }

    const matchedPreview = state.preview && url.includes(state.preview.webpage_url || "")
      ? state.preview
      : (state.preview && el.previewCard && !el.previewCard.classList.contains("hidden") ? state.preview : null);

    const payload = {
      url,
      mode: state.mode,
      video_quality: el.videoQualitySelect.value,
      audio_quality: el.audioQualitySelect.value,
      audio_format: el.audioFormatSelect.value,
      embed_metadata: el.embedMetadataCheck.checked,
      embed_thumbnail: el.embedThumbnailCheck.checked,
      cookie_browser: el.cookiesSelect.value,
      allow_playlist: el.allowPlaylistCheck.checked,
      output_dir: el.customOutputInput.value.trim() || null,
      title: matchedPreview ? matchedPreview.title : null,
      thumbnail: matchedPreview ? matchedPreview.thumbnail : null,
    };

    el.btnSubmit.disabled = true;
    try {
      const res = await fetch("/api/v1/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Error al encolar la descarga.");
      }

      state.jobs.set(data.job.id, data.job);
      renderJobs();
      el.urlInput.value = "";
      el.previewCard.classList.add("hidden");
      state.preview = null;
      showToast("Descarga agregada a la cola.", "success");
    } catch (err) {
      showToast(err.message, "error");
    } finally {
      el.btnSubmit.disabled = false;
    }
  }

  async function cancelJob(jobId) {
    try {
      const res = await fetch(`/api/v1/jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "No se pudo cancelar.");
      state.jobs.set(data.job.id, data.job);
      renderJobs();
      showToast("Cancelación solicitada.", "info");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  async function clearFinishedJobs() {
    try {
      const res = await fetch("/api/v1/jobs/finished", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) return;
      for (const [id, job] of state.jobs.entries()) {
        if (["completed", "failed", "cancelled"].includes(job.status)) {
          state.jobs.delete(id);
        }
      }
      renderJobs();
      if (data.removed > 0) {
        showToast(`Se limpiaron ${data.removed} tareas del historial.`, "info");
      }
    } catch (_err) {
      // Ignorado
    }
  }

  async function openFolder(mode) {
    try {
      const res = await fetch("/api/v1/system/open-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "No se pudo abrir la carpeta.");
      showToast(`Abriendo: ${data.opened}`, "success");
    } catch (err) {
      showToast(err.message, "error");
    }
  }

  function updateSseBadge(connected) {
    const label = el.sseStatus.querySelector(".label");
    if (connected) {
      el.sseStatus.className = "status-pill status-ok";
      label.textContent = "En vivo";
    } else {
      el.sseStatus.className = "status-pill status-warn";
      label.textContent = "Reconectando...";
    }
  }

  function connectSSE() {
    if (state.eventSource) {
      state.eventSource.close();
    }
    const es = new EventSource("/api/v1/events");
    state.eventSource = es;

    es.onopen = () => updateSseBadge(true);
    es.onerror = () => updateSseBadge(false);

    es.addEventListener("snapshot", (e) => {
      const payload = JSON.parse(e.data);
      state.jobs.clear();
      (payload.jobs || []).forEach((j) => state.jobs.set(j.id, j));
      renderJobs();
    });

    es.addEventListener("job_created", (e) => {
      const job = JSON.parse(e.data);
      state.jobs.set(job.id, job);
      renderJobs();
    });

    es.addEventListener("job_updated", (e) => {
      const job = JSON.parse(e.data);
      state.jobs.set(job.id, job);
      renderJobs();
    });

    es.addEventListener("jobs_cleared", () => {
      for (const [id, job] of state.jobs.entries()) {
        if (["completed", "failed", "cancelled"].includes(job.status)) {
          state.jobs.delete(id);
        }
      }
      renderJobs();
    });
  }

  // Eventos UI
  el.modeTabs.forEach((btn) => {
    btn.addEventListener("click", () => setMode(btn.dataset.mode));
  });
  el.audioFormatSelect.addEventListener("change", syncAudioFormatUI);
  el.btnPaste.addEventListener("click", async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) {
        el.urlInput.value = text.trim();
        el.urlInput.focus();
      }
    } catch (_err) {
      showToast("Tu navegador solicitó permiso o bloqueó el portapapeles. Usa Ctrl+V.", "error");
    }
  });
  el.btnPreview.addEventListener("click", inspectUrl);
  el.btnClosePreview.addEventListener("click", () => {
    el.previewCard.classList.add("hidden");
    state.preview = null;
  });
  el.form.addEventListener("submit", submitDownload);
  el.btnClearFinished.addEventListener("click", clearFinishedJobs);
  el.btnOpenVideoFolder.addEventListener("click", () => openFolder("video"));
  el.btnOpenAudioFolder.addEventListener("click", () => openFolder("audio"));

  // Inicio
  syncAudioFormatUI();
  loadHealth();
  connectSSE();
})();
