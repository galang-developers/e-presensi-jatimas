import QRCode from 'qrcode';

export const DEFAULT_QR_URL = 'https://e-presensi-jatimas.vercel.app';
export const DEFAULT_TOP_TEXT = 'SCAN ME';
export const DEFAULT_EMAIL_TEXT = 'pkbmjatimas87@gmail.com';
export const DEFAULT_LOGO_URL = '/logo-pkbm-jatimas.png';

const WAVE_LAYERS = [
  { startX: 0.44, cp1X: 0.82, cp1Y: 0.12, cp2X: 0.96, cp2Y: 0.38, endY: 0.74, color: '#498240' },
  { startX: 0.30, cp1X: 0.72, cp1Y: 0.09, cp2X: 0.92, cp2Y: 0.26, endY: 0.52, color: '#74b136' },
  { startX: 0.14, cp1X: 0.58, cp1Y: 0.05, cp2X: 0.86, cp2Y: 0.16, endY: 0.31, color: '#a9d221' },
  { startX: 0.0, cp1X: 0.38, cp1Y: 0.02, cp2X: 0.76, cp2Y: 0.06, endY: 0.10, color: '#e4eb00' },
];

export function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    if (!src) {
      resolve(null);
      return;
    }
    const image = new Image();
    if (!src.startsWith('data:') && !src.startsWith('blob:')) {
      image.crossOrigin = 'anonymous';
    }
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Gambar logo gagal dimuat.'));
    image.src = src;
  });
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

export function drawQrWithLogo(ctx, {
  url,
  x,
  y,
  size,
  logoImage = null,
  foreground = '#1f2326',
  background = '#ffffff',
}) {
  const targetUrl = String(url || '').trim() || DEFAULT_QR_URL;
  const qr = QRCode.create(targetUrl, { errorCorrectionLevel: 'H' });
  const moduleCount = qr.modules.size;
  const cellSize = size / moduleCount;

  ctx.fillStyle = background;
  ctx.fillRect(x, y, size, size);

  const hasLogo = Boolean(logoImage);
  const cutoutSize = hasLogo ? size * 0.24 : 0;
  const cutoutMinX = x + (size - cutoutSize) / 2;
  const cutoutMaxX = cutoutMinX + cutoutSize;
  const cutoutMinY = y + (size - cutoutSize) / 2;
  const cutoutMaxY = cutoutMinY + cutoutSize;

  ctx.fillStyle = foreground;
  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (!qr.modules.get(row, col)) continue;
      const cellX = x + col * cellSize;
      const cellY = y + row * cellSize;

      if (hasLogo) {
        const overlapsCutout =
          cellX + cellSize > cutoutMinX &&
          cellX < cutoutMaxX &&
          cellY + cellSize > cutoutMinY &&
          cellY < cutoutMaxY;
        if (overlapsCutout) continue;
      }

      // Overlap slightly by 0.5px to prevent hairline canvas seams between adjacent modules.
      ctx.fillRect(cellX, cellY, Math.ceil(cellSize + 0.5), Math.ceil(cellSize + 0.5));
    }
  }

  if (hasLogo) {
    const pad = cutoutSize * 0.08;
    ctx.fillStyle = background;
    drawRoundedRect(ctx, cutoutMinX, cutoutMinY, cutoutSize, cutoutSize, cutoutSize * 0.14);
    ctx.fill();

    const maxLogoSize = cutoutSize - pad * 2;
    const ratio = logoImage.naturalWidth / Math.max(logoImage.naturalHeight, 1);
    let drawW = maxLogoSize;
    let drawH = maxLogoSize;
    if (ratio > 1) {
      drawH = maxLogoSize / ratio;
    } else if (ratio < 1) {
      drawW = maxLogoSize * ratio;
    }
    const drawX = x + (size - drawW) / 2;
    const drawY = y + (size - drawH) / 2;
    ctx.drawImage(logoImage, drawX, drawY, drawW, drawH);
  }
}

function drawCornerWaves(ctx, width, height) {
  for (const layer of WAVE_LAYERS) {
    ctx.fillStyle = layer.color;
    ctx.beginPath();
    ctx.moveTo(layer.startX * width, 0);
    ctx.bezierCurveTo(
      layer.cp1X * width,
      layer.cp1Y * height,
      layer.cp2X * width,
      layer.cp2Y * height,
      width,
      layer.endY * height,
    );
    ctx.lineTo(width, 0);
    ctx.closePath();
    ctx.fill();
  }
}

function fitFontSize(ctx, text, { maxWidth, initialSize, minSize, weight, family }) {
  let fontSize = initialSize;
  while (fontSize > minSize) {
    ctx.font = `${weight} ${fontSize}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) break;
    fontSize -= 2;
  }
  ctx.font = `${weight} ${fontSize}px ${family}`;
  return fontSize;
}

export function renderQrOnlyToCanvas(canvas, { url, logoImage, size = 1024 }) {
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const quietMargin = Math.round(size * 0.07);
  drawQrWithLogo(ctx, {
    url,
    x: quietMargin,
    y: quietMargin,
    size: size - quietMargin * 2,
    logoImage,
  });
}

export function renderQrPosterToCanvas(canvas, {
  url,
  topText = DEFAULT_TOP_TEXT,
  emailText = DEFAULT_EMAIL_TEXT,
  logoImage = null,
  width = 1080,
  height = 1620,
}) {
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  // Top-right layered green/yellow waves
  drawCornerWaves(ctx, width, height);

  // Bottom-left mirrored waves
  ctx.save();
  ctx.translate(width, height);
  ctx.rotate(Math.PI);
  drawCornerWaves(ctx, width, height);
  ctx.restore();

  const fontFamily = "'Segoe UI', 'Helvetica Neue', Arial, sans-serif";
  const heading = String(topText || '').trim();
  if (heading) {
    ctx.fillStyle = '#24272a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    fitFontSize(ctx, heading, {
      maxWidth: width * 0.72,
      initialSize: Math.round(width * 0.081),
      minSize: Math.round(width * 0.038),
      weight: '800',
      family: fontFamily,
    });
    ctx.fillText(heading, width / 2, height * 0.165);
  }

  const qrSize = Math.round(Math.min(width * 0.62, height * 0.44));
  const qrX = Math.round((width - qrSize) / 2);
  const qrY = Math.round(height * 0.25);

  drawQrWithLogo(ctx, {
    url,
    x: qrX,
    y: qrY,
    size: qrSize,
    logoImage,
  });

  const email = String(emailText || '').trim();
  if (email) {
    ctx.fillStyle = '#222528';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const fontSize = fitFontSize(ctx, email, {
      maxWidth: width * 0.76,
      initialSize: Math.round(width * 0.039),
      minSize: Math.round(width * 0.02),
      weight: '700',
      family: fontFamily,
    });
    const textY = Math.max(qrY + qrSize + height * 0.075, height * 0.76);
    ctx.fillText(email, width / 2, textY);

    const textWidth = ctx.measureText(email).width;
    const underlineThickness = Math.max(2.5, Math.round(fontSize * 0.075));
    const underlineY = textY + fontSize * 0.56;
    ctx.fillRect(width / 2 - textWidth / 2, underlineY, textWidth, underlineThickness);
  }
}

export function downloadCanvasAsPng(canvas, fileName) {
  const anchor = document.createElement('a');
  anchor.href = canvas.toDataURL('image/png');
  anchor.download = fileName;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}
