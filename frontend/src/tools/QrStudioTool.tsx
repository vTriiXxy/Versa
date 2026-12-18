import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  FileCode2,
  ImagePlus,
  Link2,
  Mail,
  MessageCircle,
  QrCode,
  Sparkles,
  Trash2,
  Type,
  Wifi,
  Zap,
} from 'lucide-react';
import { useVersa } from '../context/VersaContext';
import {
  buildQrMatrix,
  buildQrSvgString,
  buildWifiQrPayload,
  computeContrastRatio,
  renderQrToCanvas,
  type QrErrorLevel,
  type QrModuleShape,
} from '../lib/qrEngine';

type PayloadTab = 'url' | 'wifi' | 'text' | 'whatsapp' | 'email';

const COLOR_PRESETS: { name: string; fg: string; bg: string }[] = [
  { name: 'Clásico', fg: '#0F172A', bg: '#FFFFFF' },
  { name: 'Versa Dark', fg: '#15B8DF', bg: '#0B0E14' },
  { name: 'Esmeralda', fg: '#065F46', bg: '#ECFDF5' },
  { name: 'Violeta', fg: '#4C1D95', bg: '#F5F3FF' },
];

export function QrStudioTool() {
  const { notify } = useVersa();
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [payloadTab, setPayloadTab] = useState<PayloadTab>('url');
  const [urlValue, setUrlValue] = useState('https://github.com/vTriiXxy/Versa');
  const [textValue, setTextValue] = useState('');
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiPassword, setWifiPassword] = useState('');
  const [wifiEncryption, setWifiEncryption] = useState<'WPA' | 'WEP' | 'nopass'>('WPA');
  const [wifiHidden, setWifiHidden] = useState(false);
  const [waPhone, setWaPhone] = useState('');
  const [waMessage, setWaMessage] = useState('');
  const [emailAddr, setEmailAddr] = useState('');
  const [emailSubject, setEmailSubject] = useState('');
  const [emailBody, setEmailBody] = useState('');

  const [fgColor, setFgColor] = useState('#0F172A');
  const [bgColor, setBgColor] = useState('#FFFFFF');
  const [transparentBg, setTransparentBg] = useState(false);
  const [errorLevel, setErrorLevel] = useState<QrErrorLevel>('M');
  const [shape, setShape] = useState<QrModuleShape>('rounded');
  const [marginModules, setMarginModules] = useState(2);
  const [exportSize, setExportSize] = useState<512 | 1024 | 2048>(1024);

  const [logoDataUrl, setLogoDataUrl] = useState<string | null>(null);
  const [logoScalePercent, setLogoScalePercent] = useState(22);
  const [copiedPng, setCopiedPng] = useState(false);

  const effectivePayload = useMemo(() => {
    switch (payloadTab) {
      case 'url':
        return urlValue.trim();
      case 'wifi':
        return buildWifiQrPayload({
          ssid: wifiSsid,
          password: wifiPassword,
          encryption: wifiEncryption,
          hidden: wifiHidden,
        });
      case 'text':
        return textValue.trim();
      case 'whatsapp': {
        const digits = waPhone.replace(/[^\d]/g, '');
        if (!digits) return '';
        const msg = waMessage.trim();
        return msg
          ? `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`
          : `https://wa.me/${digits}`;
      }
      case 'email': {
        const addr = emailAddr.trim();
        if (!addr) return '';
        const params = new URLSearchParams();
        if (emailSubject.trim()) params.set('subject', emailSubject.trim());
        if (emailBody.trim()) params.set('body', emailBody.trim());
        const query = params.toString();
        return query ? `mailto:${addr}?${query}` : `mailto:${addr}`;
      }
    }
  }, [
    emailAddr,
    emailBody,
    emailSubject,
    payloadTab,
    textValue,
    urlValue,
    waMessage,
    waPhone,
    wifiEncryption,
    wifiHidden,
    wifiPassword,
    wifiSsid,
  ]);

  const effectiveErrorLevel: QrErrorLevel = logoDataUrl && (errorLevel === 'L' || errorLevel === 'M')
    ? 'H'
    : errorLevel;

  const matrix = useMemo(
    () => buildQrMatrix(effectivePayload, effectiveErrorLevel),
    [effectiveErrorLevel, effectivePayload],
  );

  const renderCfg = useMemo(
    () => ({
      text: effectivePayload,
      errorLevel: effectiveErrorLevel,
      fgColor,
      bgColor,
      transparentBg,
      marginModules,
      shape,
      logoDataUrl,
      logoScalePercent,
    }),
    [
      bgColor,
      effectiveErrorLevel,
      effectivePayload,
      fgColor,
      logoDataUrl,
      logoScalePercent,
      marginModules,
      shape,
      transparentBg,
    ],
  );

  const previewSvg = useMemo(() => {
    if (!matrix) return '';
    return buildQrSvgString(matrix, renderCfg, 360);
  }, [matrix, renderCfg]);

  const contrastRatio = useMemo(
    () => computeContrastRatio(fgColor, transparentBg ? '#FFFFFF' : bgColor),
    [bgColor, fgColor, transparentBg],
  );

  const handleLogoUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setLogoDataUrl(reader.result);
        setErrorLevel('H');
        notify('Logo centrado agregado (corrección H activada).', 'success');
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleUseVersaLogo = async () => {
    try {
      const res = await fetch('/versa-icon.svg');
      const svgText = await res.text();
      const encoded = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
      setLogoDataUrl(encoded);
      setErrorLevel('H');
      notify('Logo de Versa aplicado al QR.', 'success');
    } catch {
      notify('No se pudo cargar el icono de Versa.', 'error');
    }
  };

  const handleDownloadSvg = () => {
    if (!matrix) return;
    const svg = buildQrSvgString(matrix, renderCfg, exportSize);
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `versa-qr-${payloadTab}.svg`;
    a.click();
    URL.revokeObjectURL(url);
    notify('QR vectorial SVG descargado.', 'success');
  };

  const handleDownloadPng = async () => {
    if (!matrix) return;
    const canvas = document.createElement('canvas');
    await renderQrToCanvas(canvas, matrix, renderCfg, exportSize);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `versa-qr-${payloadTab}-${exportSize}px.png`;
      a.click();
      URL.revokeObjectURL(url);
      notify(`QR PNG (${exportSize}×${exportSize}) descargado.`, 'success');
    }, 'image/png');
  };

  const handleCopyPng = async () => {
    if (!matrix) return;
    try {
      const canvas = document.createElement('canvas');
      await renderQrToCanvas(canvas, matrix, renderCfg, exportSize);
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png'),
      );
      if (!blob || typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        throw new Error('Portapapeles de imagen no disponible en este navegador.');
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      setCopiedPng(true);
      window.setTimeout(() => setCopiedPng(false), 2000);
      notify('QR copiado al portapapeles como PNG.', 'success');
    } catch (err) {
      notify((err as Error).message || 'No se pudo copiar la imagen.', 'error');
    }
  };

  return (
    <div className="max-w-5xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      {/* Left: Configuration & Payload */}
      <section className="lg:col-span-7 rounded-2xl bg-[#121722]/95 border border-slate-800/90 p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800/80">
          <div>
            <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#22C883] mb-1">
              <Zap className="w-3.5 h-3.5" />
              <span>0 ms en Navegador • Privacidad Total</span>
            </div>
            <h1 className="text-xl font-extrabold text-white">QR Studio Pro</h1>
            <p className="text-xs text-slate-400">
              Genera códigos QR nítidos sin marcas de agua ni caducidad, listos en PNG y SVG
            </p>
          </div>
        </div>

        {/* Payload Type Selector */}
        <div className="flex flex-wrap gap-1.5 p-1 rounded-xl bg-[#0B0E14] border border-slate-800">
          {(
            [
              { id: 'url', label: 'Enlace', icon: Link2 },
              { id: 'wifi', label: 'Wi-Fi', icon: Wifi },
              { id: 'text', label: 'Texto', icon: Type },
              { id: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
              { id: 'email', label: 'Correo', icon: Mail },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = payloadTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setPayloadTab(tab.id)}
                className={`flex-1 min-w-[84px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[#19202F] text-white border border-slate-700/80'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-[#22C883]' : ''}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Dynamic Payload Form */}
        <div className="space-y-3">
          {payloadTab === 'url' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">URL de destino</label>
              <input
                type="url"
                value={urlValue}
                onChange={(e) => setUrlValue(e.target.value)}
                placeholder="https://..."
                className="w-full rounded-xl bg-[#0B0E14] border border-slate-700/80 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#22C883]"
              />
            </div>
          )}

          {payloadTab === 'wifi' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Nombre de red (SSID)
                </label>
                <input
                  type="text"
                  value={wifiSsid}
                  onChange={(e) => setWifiSsid(e.target.value)}
                  placeholder="MiRed_5G"
                  className="w-full rounded-xl bg-[#0B0E14] border border-slate-700/80 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#22C883]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">Seguridad</label>
                <select
                  value={wifiEncryption}
                  onChange={(e) => setWifiEncryption(e.target.value as 'WPA' | 'WEP' | 'nopass')}
                  className="w-full rounded-xl bg-[#0B0E14] border border-slate-700/80 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#22C883]"
                >
                  <option value="WPA">WPA / WPA2 / WPA3</option>
                  <option value="WEP">WEP</option>
                  <option value="nopass">Red abierta (sin clave)</option>
                </select>
              </div>
              {wifiEncryption !== 'nopass' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-300">Contraseña</label>
                  <input
                    type="text"
                    value={wifiPassword}
                    onChange={(e) => setWifiPassword(e.target.value)}
                    placeholder="Clave del Wi-Fi"
                    className="w-full rounded-xl bg-[#0B0E14] border border-slate-700/80 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#22C883]"
                  />
                </div>
              )}
              <label className="flex items-center gap-2 text-xs text-slate-300 self-end pb-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={wifiHidden}
                  onChange={(e) => setWifiHidden(e.target.checked)}
                  className="rounded accent-[#22C883]"
                />
                <span>Red Wi-Fi oculta</span>
              </label>
            </div>
          )}

          {payloadTab === 'text' && (
            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-slate-300">Contenido de texto</label>
              <textarea
                rows={3}
                value={textValue}
                onChange={(e) => setTextValue(e.target.value)}
                placeholder="Escribe cualquier texto, nota o identificador..."
                className="w-full rounded-xl bg-[#0B0E14] border border-slate-700/80 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-[#22C883]"
              />
            </div>
          )}

          {payloadTab === 'whatsapp' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Teléfono (con código de país)
                </label>
                <input
                  type="tel"
                  value={waPhone}
                  onChange={(e) => setWaPhone(e.target.value)}
                  placeholder="Ej. 56912345678"
                  className="w-full rounded-xl bg-[#0B0E14] border border-slate-700/80 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#22C883]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-300">
                  Mensaje inicial (opcional)
                </label>
                <input
                  type="text"
                  value={waMessage}
                  onChange={(e) => setWaMessage(e.target.value)}
                  placeholder="Hola, te escribo por..."
                  className="w-full rounded-xl bg-[#0B0E14] border border-slate-700/80 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#22C883]"
                />
              </div>
            </div>
          )}

          {payloadTab === 'email' && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-300">Destinatario</label>
                  <input
                    type="email"
                    value={emailAddr}
                    onChange={(e) => setEmailAddr(e.target.value)}
                    placeholder="nombre@correo.com"
                    className="w-full rounded-xl bg-[#0B0E14] border border-slate-700/80 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#22C883]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-300">Asunto</label>
                  <input
                    type="text"
                    value={emailSubject}
                    onChange={(e) => setEmailSubject(e.target.value)}
                    placeholder="Consulta rápida"
                    className="w-full rounded-xl bg-[#0B0E14] border border-slate-700/80 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#22C883]"
                  />
                </div>
              </div>
              <input
                type="text"
                value={emailBody}
                onChange={(e) => setEmailBody(e.target.value)}
                placeholder="Cuerpo del mensaje (opcional)..."
                className="w-full rounded-xl bg-[#0B0E14] border border-slate-700/80 px-3 py-2 text-xs text-white focus:outline-none focus:border-[#22C883]"
              />
            </div>
          )}
        </div>

        {/* Visual Style & Colors */}
        <div className="rounded-xl bg-[#0B0E14] border border-slate-800/90 p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">Estilo & Paleta</span>
            <div className="flex flex-wrap gap-1.5">
              {COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => {
                    setFgColor(preset.fg);
                    setBgColor(preset.bg);
                    setTransparentBg(false);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#121722] hover:bg-[#19202F] border border-slate-800 px-2 py-1 text-[11px] text-slate-300 cursor-pointer"
                >
                  <span
                    className="w-3 h-3 rounded-full border border-white/20"
                    style={{ backgroundColor: preset.fg }}
                  />
                  <span>{preset.name}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
            <label className="flex items-center justify-between rounded-xl bg-[#121722] border border-slate-800 px-3 py-2 text-xs text-slate-300 cursor-pointer">
              <span>Módulos</span>
              <input
                type="color"
                value={fgColor}
                onChange={(e) => setFgColor(e.target.value)}
                className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between rounded-xl bg-[#121722] border border-slate-800 px-3 py-2 text-xs text-slate-300 cursor-pointer">
              <span>Fondo</span>
              <input
                type="color"
                value={bgColor}
                disabled={transparentBg}
                onChange={(e) => setBgColor(e.target.value)}
                className="w-6 h-6 rounded bg-transparent border-0 cursor-pointer disabled:opacity-30"
              />
            </label>

            <label className="flex items-center gap-2 rounded-xl bg-[#121722] border border-slate-800 px-3 py-2.5 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={transparentBg}
                onChange={(e) => setTransparentBg(e.target.checked)}
                className="rounded accent-[#22C883]"
              />
              <span>Fondo transparente</span>
            </label>
          </div>

          {/* Shape, Margin, Error Correction */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="space-y-1.5">
              <span className="block text-[11px] text-slate-400">Forma de puntos</span>
              <div className="grid grid-cols-3 gap-1 bg-[#121722] p-1 rounded-xl border border-slate-800">
                {(
                  [
                    { id: 'square', label: 'Recto' },
                    { id: 'rounded', label: 'Suave' },
                    { id: 'dots', label: 'Puntos' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setShape(s.id)}
                    className={`py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                      shape === s.id ? 'bg-[#22C883] text-slate-950' : 'text-slate-400'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] text-slate-400">
                Margen ({marginModules} mód.)
              </span>
              <input
                type="range"
                min={0}
                max={6}
                value={marginModules}
                onChange={(e) => setMarginModules(Number(e.target.value))}
                className="w-full accent-[#22C883] mt-2"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-[11px] text-slate-400">Corrección de errores</span>
              <div className="grid grid-cols-4 gap-1 bg-[#121722] p-1 rounded-xl border border-slate-800">
                {(['L', 'M', 'Q', 'H'] as const).map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setErrorLevel(lvl)}
                    disabled={Boolean(logoDataUrl) && (lvl === 'L' || lvl === 'M')}
                    className={`py-1 rounded-lg text-[11px] font-bold cursor-pointer disabled:opacity-35 ${
                      effectiveErrorLevel === lvl
                        ? 'bg-[#15B8DF] text-slate-950'
                        : 'text-slate-400'
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Center Logo Controls */}
        <div className="rounded-xl bg-[#0B0E14] border border-slate-800/90 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-300">Logo central opcional</span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={logoInputRef}
                type="file"
                accept="image/*"
                onChange={handleLogoUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => logoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#19202F] hover:bg-slate-700 border border-slate-700 px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
              >
                <ImagePlus className="w-3.5 h-3.5 text-[#22C883]" />
                <span>Subir logo</span>
              </button>
              <button
                type="button"
                onClick={() => void handleUseVersaLogo()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#121722] hover:bg-[#19202F] border border-slate-800 px-2.5 py-1.5 text-xs text-slate-300 transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#15B8DF]" />
                <span>Logo Versa</span>
              </button>
              {logoDataUrl && (
                <button
                  type="button"
                  onClick={() => setLogoDataUrl(null)}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500/15 border border-rose-500/30 px-2.5 py-1.5 text-xs text-rose-200 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Quitar</span>
                </button>
              )}
            </div>
          </div>

          {logoDataUrl && (
            <div className="flex items-center gap-3 pt-1">
              <span className="text-xs text-slate-400 shrink-0">
                Tamaño del logo ({logoScalePercent}%):
              </span>
              <input
                type="range"
                min={14}
                max={28}
                value={logoScalePercent}
                onChange={(e) => setLogoScalePercent(Number(e.target.value))}
                className="flex-1 accent-[#22C883]"
              />
            </div>
          )}
        </div>
      </section>

      {/* Right: Live Preview & Export Actions */}
      <section className="lg:col-span-5 rounded-2xl bg-[#121722]/95 border border-slate-800/90 p-5 sm:p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-300">
            Vista Previa en Vivo
          </h2>
          {matrix && (
            <span className="text-[11px] font-mono text-slate-400">
              {matrix.size}×{matrix.size} mód. • ECC {effectiveErrorLevel}
            </span>
          )}
        </div>

        {/* Checkerboard Frame for Transparent Preview */}
        <div
          className="rounded-2xl border border-slate-800 p-6 flex items-center justify-center min-h-[300px]"
          style={
            transparentBg
              ? {
                  backgroundColor: '#1a2030',
                  backgroundImage:
                    'linear-gradient(45deg, #232a3d 25%, transparent 25%), linear-gradient(-45deg, #232a3d 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #232a3d 75%), linear-gradient(-45deg, transparent 75%, #232a3d 75%)',
                  backgroundSize: '20px 20px',
                  backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
                }
              : { backgroundColor: '#0B0E14' }
          }
        >
          {matrix ? (
            <div
              className="w-60 h-60 sm:w-68 sm:h-68 rounded-xl overflow-hidden shadow-2xl [&>svg]:w-full [&>svg]:h-full"
              dangerouslySetInnerHTML={{ __html: previewSvg }}
            />
          ) : (
            <div className="text-center space-y-2 py-8">
              <QrCode className="w-10 h-10 text-slate-600 mx-auto" />
              <p className="text-xs text-slate-400">
                Completa los datos a la izquierda para generar tu QR al instante
              </p>
            </div>
          )}
        </div>

        {matrix && contrastRatio < 3.0 && (
          <div className="flex items-start gap-2 rounded-xl bg-amber-500/12 border border-amber-500/30 px-3 py-2.5 text-xs text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-400" />
            <span>
              Contraste bajo ({contrastRatio.toFixed(1)}:1). Aumenta la diferencia entre módulos y
              fondo para asegurar lectura rápida.
            </span>
          </div>
        )}

        {/* PNG Resolution & Export Buttons */}
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Resolución PNG:</span>
            <div className="flex gap-1.5">
              {([512, 1024, 2048] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setExportSize(sz)}
                  className={`px-2.5 py-1 rounded-lg font-mono font-semibold border cursor-pointer ${
                    exportSize === sz
                      ? 'bg-[#19202F] border-[#22C883] text-white'
                      : 'bg-[#0B0E14] border-slate-800 text-slate-400'
                  }`}
                >
                  {sz}px
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={!matrix}
              onClick={() => void handleDownloadPng()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#22C883] hover:bg-emerald-400 disabled:opacity-40 px-4 py-2.5 text-xs font-bold text-slate-950 transition cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Descargar PNG</span>
            </button>

            <button
              type="button"
              disabled={!matrix}
              onClick={handleDownloadSvg}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#15B8DF] hover:bg-cyan-300 disabled:opacity-40 px-4 py-2.5 text-xs font-bold text-slate-950 transition cursor-pointer"
            >
              <FileCode2 className="w-4 h-4" />
              <span>Descargar SVG</span>
            </button>
          </div>

          <button
            type="button"
            disabled={!matrix}
            onClick={() => void handleCopyPng()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B0E14] hover:bg-[#19202F] disabled:opacity-40 border border-slate-700/80 px-4 py-2.5 text-xs font-semibold text-slate-200 transition cursor-pointer"
          >
            {copiedPng ? (
              <Check className="w-4 h-4 text-[#22C883]" />
            ) : (
              <Copy className="w-4 h-4 text-[#15B8DF]" />
            )}
            <span>{copiedPng ? 'Copiado al portapapeles' : 'Copiar imagen PNG al portapapeles'}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
