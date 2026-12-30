// Photobooth Frame Renderer (Polaroid & 2 Strip) with White/Dark themes + 4 subtle filters

export const EFFECT_PRESETS = [
  { id: 'original', label: 'Original', css: 'none', swatch: '#64748b' },
  { id: 'warm', label: 'Warm', css: 'sepia(0.22) saturate(1.18) brightness(1.03)', swatch: '#d4af37' },
  { id: 'soft-glow', label: 'Soft Glow', css: 'brightness(1.08) contrast(0.95) saturate(1.08)', swatch: '#f5d0d6' },
  { id: 'bw', label: 'B&W', css: 'grayscale(1) contrast(1.08)', swatch: '#1f2937' },
];

export function getEffectCss(effectId) {
  const found = EFFECT_PRESETS.find((e) => e.id === effectId);
  return found ? found.css : 'none';
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// Draw image with object-fit: cover semantics inside (x, y, w, h)
function drawImageCover(ctx, img, x, y, w, h, filterCss = 'none') {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = w / h;
  let drawW, drawH, offsetX, offsetY;

  if (imgRatio > boxRatio) {
    drawH = h;
    drawW = h * imgRatio;
    offsetX = x - (drawW - w) / 2;
    offsetY = y;
  } else {
    drawW = w;
    drawH = w / imgRatio;
    offsetX = x;
    offsetY = y - (drawH - h) / 2;
  }

  ctx.filter = filterCss && filterCss !== 'none' ? filterCss : 'none';
  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
  ctx.restore();
}

/**
 * Renders Polaroid (1 photo) or 2 Strip (2 photos) onto an offscreen canvas.
 * Returns { dataUrl, blob, width, height }.
 */
export async function renderFramedPhoto({
  photos = [],
  layout = 'polaroid', // 'polaroid' | 'strip2'
  theme = 'dark', // 'dark' | 'white'
  effect = 'original',
  coupleTitle = 'Cecep & Memey',
  weddingDate = '',
}) {
  if (typeof document !== 'undefined' && document.fonts && document.fonts.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((r) => setTimeout(r, 800)),
      ]);
    } catch {}
  }

  const filterCss = getEffectCss(effect);
  const isWhite = theme === 'white';
  const bg = isWhite ? '#FFFFFF' : '#090C14';
  const textPrimary = isWhite ? '#0A192F' : '#F8FAFC';
  const textSecondary = isWhite ? '#64748B' : '#D4AF37';
  const borderStroke = isWhite ? '#E2E8F0' : 'rgba(212, 175, 55, 0.25)';

  const canvas = document.createElement('canvas');
  let W, H, slots;

  if (layout === 'strip2') {
    W = 720;
    const pad = 34;
    const gap = 24;
    const slotW = W - pad * 2;
    const slotH = 540;
    const footerH = 150;
    H = pad + slotH + gap + slotH + footerH;
    slots = [
      { x: pad, y: pad, w: slotW, h: slotH },
      { x: pad, y: pad + slotH + gap, w: slotW, h: slotH },
    ];
  } else {
    // Polaroid
    W = 900;
    const pad = 46;
    const slotW = W - pad * 2;
    const slotH = 920;
    const footerH = 185;
    H = pad + slotH + footerH;
    slots = [{ x: pad, y: pad, w: slotW, h: slotH }];
  }

  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Frame background
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle outer frame border
  ctx.strokeStyle = borderStroke;
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, W - 3, H - 3);

  // Draw photos into slots
  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const src = photos[i] || photos[0];
    ctx.fillStyle = isWhite ? '#F1F5F9' : '#141B2D';
    ctx.fillRect(slot.x, slot.y, slot.w, slot.h);
    if (src) {
      const img = await loadImage(src);
      drawImageCover(ctx, img, slot.x, slot.y, slot.w, slot.h, filterCss);
    }
  }

  // Footer Typography (Script Couple Name + Date)
  const footerTop = slots[slots.length - 1].y + slots[slots.length - 1].h;
  const footerCenterY = footerTop + (H - footerTop) / 2;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Small caption above couple name
  ctx.fillStyle = isWhite ? '#94A3B8' : 'rgba(248, 250, 252, 0.55)';
  ctx.font = layout === 'strip2'
    ? '600 13px "Plus Jakarta Sans", sans-serif'
    : '600 15px "Plus Jakarta Sans", sans-serif';
  ctx.fillText('THE WEDDING OF', W / 2, footerCenterY - (layout === 'strip2' ? 38 : 48));

  // Couple Title (Calligraphy Script)
  ctx.fillStyle = textPrimary;
  ctx.font = layout === 'strip2'
    ? '400 50px "Great Vibes", "Playfair Display", Georgia, serif'
    : '400 62px "Great Vibes", "Playfair Display", Georgia, serif';
  ctx.fillText(coupleTitle || 'Cecep & Memey', W / 2, footerCenterY + 2);

  // Wedding Date
  if (weddingDate) {
    ctx.fillStyle = textSecondary;
    ctx.font = layout === 'strip2'
      ? '600 16px "Plus Jakarta Sans", sans-serif'
      : '600 19px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(weddingDate, W / 2, footerCenterY + (layout === 'strip2' ? 42 : 52));
  }

  const dataUrl = canvas.toDataURL('image/jpeg', 0.9);
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));

  return { dataUrl, blob, width: W, height: H };
}
