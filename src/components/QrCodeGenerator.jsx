import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_EMAIL_TEXT,
  DEFAULT_LOGO_URL,
  DEFAULT_QR_URL,
  DEFAULT_TOP_TEXT,
  downloadCanvasAsPng,
  loadImageElement,
  renderQrOnlyToCanvas,
  renderQrPosterToCanvas,
} from '../lib/qrcodeCard.js';

const PRINT_PRESETS = {
  a5: {
    id: 'a5',
    label: 'A5 — 14,8 × 21 cm (Stand Meja Standar)',
    shortDesc: 'Default paling pas untuk stand akrilik meja resepsionis. Dicetak di kertas A4 dengan garis potong.',
    widthMm: 148,
    heightMm: 210,
    canvasWidth: 1240,
    canvasHeight: 1754,
    fullPage: false,
  },
  a6: {
    id: 'a6',
    label: 'A6 — 10,5 × 14,8 cm (Stand Meja Kecil)',
    shortDesc: 'Ukuran ringkas seukuran genggaman seperti foto contoh. Dicetak di kertas A4 dengan garis potong.',
    widthMm: 105,
    heightMm: 148,
    canvasWidth: 1240,
    canvasHeight: 1754,
    fullPage: false,
  },
  r4: {
    id: 'r4',
    label: '4R — 10 × 15 cm (Frame / Akrilik 4R)',
    shortDesc: 'Ukuran foto 4R untuk stand akrilik meja 10×15 cm. Dicetak di kertas A4 dengan garis potong.',
    widthMm: 100,
    heightMm: 150,
    canvasWidth: 1080,
    canvasHeight: 1620,
    fullPage: false,
  },
  a4: {
    id: 'a4',
    label: 'A4 — 21 × 29,7 cm (Kertas Penuh)',
    shortDesc: 'Mengisi penuh 1 lembar kertas A4 tanpa garis potong.',
    widthMm: 210,
    heightMm: 297,
    canvasWidth: 1240,
    canvasHeight: 1754,
    fullPage: true,
  },
};

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('File logo tidak dapat dibaca.'));
    reader.readAsDataURL(file);
  });
}

export default function QrCodeGenerator({ onBack }) {
  const [url, setUrl] = useState(DEFAULT_QR_URL);
  const [topText, setTopText] = useState(DEFAULT_TOP_TEXT);
  const [emailText, setEmailText] = useState(DEFAULT_EMAIL_TEXT);
  const [logoSrc, setLogoSrc] = useState(DEFAULT_LOGO_URL);
  const [logoLabel, setLogoLabel] = useState('Logo default PKBM Jati Mas');
  const [logoImage, setLogoImage] = useState(null);
  const [printPresetId, setPrintPresetId] = useState('a5');
  const [previewMode, setPreviewMode] = useState('poster');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const previewCanvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const activePreset = PRINT_PRESETS[printPresetId] || PRINT_PRESETS.a5;

  useEffect(() => {
    let cancelled = false;
    if (!logoSrc) {
      setLogoImage(null);
      return () => { cancelled = true; };
    }
    loadImageElement(logoSrc)
      .then((image) => {
        if (!cancelled) {
          setLogoImage(image);
          setError('');
        }
      })
      .catch((reason) => {
        if (!cancelled) {
          setLogoImage(null);
          setError(reason.message || 'Logo tidak dapat dimuat.');
        }
      });
    return () => { cancelled = true; };
  }, [logoSrc]);

  useEffect(() => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    try {
      if (previewMode === 'qr') {
        renderQrOnlyToCanvas(canvas, { url, logoImage, size: 1024 });
      } else {
        renderQrPosterToCanvas(canvas, {
          url,
          topText,
          emailText,
          logoImage,
          width: activePreset.canvasWidth,
          height: activePreset.canvasHeight,
        });
      }
      setError('');
    } catch (reason) {
      setError(reason.message || 'QR code belum dapat dibuat.');
    }
  }, [url, topText, emailText, logoImage, previewMode, activePreset]);

  async function handleLogoChange(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Pilih file gambar logo (PNG, JPG, WebP, atau SVG).');
      return;
    }
    if (file.size > 5_000_000) {
      setError('Ukuran logo maksimal 5 MB.');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setLogoSrc(dataUrl);
      setLogoLabel(file.name);
      setNotice('Logo lembaga berhasil dipasang di tengah QR code.');
      setError('');
    } catch (reason) {
      setError(reason.message || 'Logo belum dapat diproses.');
    }
  }

  function useDefaultLogo() {
    setLogoSrc(DEFAULT_LOGO_URL);
    setLogoLabel('Logo default PKBM Jati Mas');
    if (fileInputRef.current) fileInputRef.current.value = '';
    setNotice('Logo default PKBM Jati Mas aktif.');
    setError('');
  }

  function removeLogo() {
    setLogoSrc('');
    setLogoImage(null);
    setLogoLabel('Tanpa logo');
    if (fileInputRef.current) fileInputRef.current.value = '';
    setNotice('Logo dihapus dari tengah QR code.');
    setError('');
  }

  function downloadPoster() {
    if (!String(url || '').trim()) {
      setError('Masukkan link tujuan QR code terlebih dahulu.');
      return;
    }
    const offscreen = document.createElement('canvas');
    renderQrPosterToCanvas(offscreen, {
      url,
      topText,
      emailText,
      logoImage,
      width: activePreset.canvasWidth,
      height: activePreset.canvasHeight,
    });
    downloadCanvasAsPng(offscreen, `poster-qrcode-e-presensi-${activePreset.id}.png`);
    setNotice(`Desain poster QR code (${activePreset.id.toUpperCase()}) berhasil diunduh.`);
    setError('');
  }

  function downloadQrOnly() {
    if (!String(url || '').trim()) {
      setError('Masukkan link tujuan QR code terlebih dahulu.');
      return;
    }
    const offscreen = document.createElement('canvas');
    renderQrOnlyToCanvas(offscreen, { url, logoImage, size: 1024 });
    downloadCanvasAsPng(offscreen, 'qrcode-e-presensi.png');
    setNotice('Gambar QR code saja berhasil diunduh.');
    setError('');
  }

  function printPoster() {
    if (!String(url || '').trim()) {
      setError('Masukkan link tujuan QR code terlebih dahulu.');
      return;
    }
    const offscreen = document.createElement('canvas');
    renderQrPosterToCanvas(offscreen, {
      url,
      topText,
      emailText,
      logoImage,
      width: activePreset.canvasWidth,
      height: activePreset.canvasHeight,
    });
    const dataUrl = offscreen.toDataURL('image/png');
    const popup = window.open('', '_blank');
    if (!popup) {
      setError('Popup cetak diblokir browser. Izinkan popup lalu coba lagi.');
      return;
    }
    const pageCss = activePreset.fullPage
      ? '@page{size:A4 portrait;margin:0}body{margin:0;background:#fff}img{width:210mm;height:297mm;display:block}'
      : `@page{size:A4 portrait;margin:10mm}body{margin:0;min-height:calc(297mm - 20mm);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5mm;background:#fff;font-family:Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}.cut-box{width:${activePreset.widthMm}mm;height:${activePreset.heightMm}mm;border:0.35mm dashed #9fb0a7;box-sizing:content-box;display:block}.cut-box img{width:100%;height:100%;display:block}.cut-note{font-size:9pt;color:#5a6b62}`;
    const bodyHtml = activePreset.fullPage
      ? `<img src="${dataUrl}" alt="Poster QR Code" onload="window.print()" />`
      : `<div class="cut-box"><img src="${dataUrl}" alt="Poster QR Code" onload="window.print()" /></div><div class="cut-note">Ukuran potong: ${activePreset.label} • Gunakan skala 100% (Actual Size) pada dialog cetak.</div>`;
    popup.document.write(`<!doctype html><html lang="id"><head><meta charset="utf-8" /><title>Cetak QR Code (${activePreset.id.toUpperCase()})</title><style>${pageCss}</style></head><body>${bodyHtml}</body></html>`);
    popup.document.close();
  }

  return (
    <section className="qr-generator">
      {error && <p className="form-notice error-notice" role="alert">{error}</p>}
      {notice && <p className="certificate-notice" role="status">{notice}</p>}

      <div className="qr-work-grid">
        <section className="certificate-panel qr-controls-panel">
          <div className="eyebrow">PENGATURAN DESAIN</div>
          <h2>Konten &amp; Logo</h2>
          <p className="panel-description">
            QR code menggunakan koreksi kesalahan tinggi (Level H) sehingga tetap mudah dipindai meski memakai logo di tengah.
          </p>

          <div className="field">
            <label htmlFor="qr-url">Link Tujuan QR Code</label>
            <input
              id="qr-url"
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder={DEFAULT_QR_URL}
            />
            {url !== DEFAULT_QR_URL && (
              <button
                type="button"
                className="qr-inline-reset"
                onClick={() => setUrl(DEFAULT_QR_URL)}
              >
                Kembalikan ke {DEFAULT_QR_URL}
              </button>
            )}
          </div>

          <div className="field">
            <label htmlFor="qr-top-text">Teks Atas</label>
            <input
              id="qr-top-text"
              type="text"
              maxLength={40}
              value={topText}
              onChange={(event) => setTopText(event.target.value)}
              placeholder="SCAN ME"
            />
          </div>

          <div className="field">
            <label htmlFor="qr-email-text">Teks Email (Bawah)</label>
            <input
              id="qr-email-text"
              type="text"
              maxLength={120}
              value={emailText}
              onChange={(event) => setEmailText(event.target.value)}
              placeholder="pkbmjatimas87@gmail.com"
            />
          </div>

          <div className="field">
            <label htmlFor="qr-logo-input">Logo Tengah QR Code</label>
            <div className="qr-logo-box">
              <div className="qr-logo-status">
                {logoSrc ? (
                  <img src={logoSrc} alt="Preview logo lembaga" className="qr-logo-thumb" />
                ) : (
                  <div className="qr-logo-empty" aria-hidden="true">—</div>
                )}
                <div className="qr-logo-meta">
                  <strong>{logoLabel}</strong>
                  <span>Format PNG, JPG, WebP, atau SVG</span>
                </div>
              </div>
              <input
                ref={fileInputRef}
                id="qr-logo-input"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={handleLogoChange}
              />
              <div className="qr-logo-actions">
                <button type="button" className="button button-secondary" onClick={useDefaultLogo}>
                  Logo PKBM Jati Mas
                </button>
                <button type="button" className="button button-secondary" onClick={removeLogo} disabled={!logoSrc}>
                  Hapus Logo
                </button>
              </div>
            </div>
          </div>

          <div className="field">
            <label htmlFor="qr-print-size">Ukuran Cetak (Untuk Stand Meja)</label>
            <select
              id="qr-print-size"
              value={printPresetId}
              onChange={(event) => setPrintPresetId(event.target.value)}
            >
              {Object.values(PRINT_PRESETS).map((preset) => (
                <option key={preset.id} value={preset.id}>{preset.label}</option>
              ))}
            </select>
            <p className="qr-size-hint">{activePreset.shortDesc}</p>
          </div>

          <div className="qr-download-actions">
            <button type="button" className="button button-primary" onClick={printPoster}>
              Cetak Poster ({activePreset.widthMm} × {activePreset.heightMm} mm)
            </button>
            <button type="button" className="button button-secondary" onClick={downloadPoster}>
              Download Desain Lengkap (PNG)
            </button>
            <button type="button" className="button button-secondary" onClick={downloadQrOnly}>
              Download QR Code Saja (PNG)
            </button>
          </div>
        </section>

        <section className="certificate-panel qr-preview-panel">
          <div className="qr-preview-header">
            <div>
              <div className="eyebrow">PRATINJAU LANGSUNG</div>
              <h2>{previewMode === 'qr' ? 'QR Code Saja' : 'Desain Kartu / Poster'}</h2>
            </div>
            <div className="qr-preview-tabs" role="tablist" aria-label="Mode pratinjau QR">
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === 'poster'}
                className={`button ${previewMode === 'poster' ? 'button-primary' : 'button-secondary'}`}
                onClick={() => setPreviewMode('poster')}
              >
                Desain Lengkap
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={previewMode === 'qr'}
                className={`button ${previewMode === 'qr' ? 'button-primary' : 'button-secondary'}`}
                onClick={() => setPreviewMode('qr')}
              >
                QR Saja
              </button>
            </div>
          </div>

          <div className="qr-canvas-frame">
            <canvas
              ref={previewCanvasRef}
              className={`qr-preview-canvas${previewMode === 'qr' ? ' is-square' : ''}`}
              aria-label="Pratinjau QR Code"
            />
          </div>
          <p className="qr-preview-note">
            Mengarah ke: <code>{String(url || '').trim() || DEFAULT_QR_URL}</code>
          </p>
        </section>
      </div>
    </section>
  );
}
