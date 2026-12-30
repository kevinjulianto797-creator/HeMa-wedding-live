// Fast, reliable Boomerang Recorder with baked Photobooth Frame (White / Dark)
import { getEffectCss } from './frameRenderer';

function pickRecorderMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp8',
    'video/webm',
    'video/mp4',
  ];
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) return type;
    } catch {}
  }
  return '';
}

function drawCover(ctx, source, x, y, w, h, mirror = false, filterCss = 'none') {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.filter = filterCss && filterCss !== 'none' ? filterCss : 'none';

  const sw = source.videoWidth || source.width;
  const sh = source.videoHeight || source.height;
  const sRatio = sw / sh;
  const dRatio = w / h;
  let dw, dh, ox, oy;
  if (sRatio > dRatio) {
    dh = h;
    dw = h * sRatio;
    ox = x - (dw - w) / 2;
    oy = y;
  } else {
    dw = w;
    dh = w / sRatio;
    ox = x;
    oy = y - (dh - h) / 2;
  }

  if (mirror) {
    ctx.translate(x + w, y);
    ctx.scale(-1, 1);
    ctx.drawImage(source, ox - x, oy - y, dw, dh);
  } else {
    ctx.drawImage(source, ox, oy, dw, dh);
  }
  ctx.restore();
}

/**
 * Step 1: Capture raw frame canvases fast (~1.2s) from live <video> element.
 */
export async function captureBoomerangFrames({
  videoEl,
  mirror = false,
  durationMs = 1200,
  fps = 10,
  onCaptureProgress,
}) {
  if (!videoEl || videoEl.readyState < 2 || !videoEl.videoWidth) {
    throw new Error('Kamera belum siap. Tunggu sebentar lalu coba lagi.');
  }

  const slotW = 420;
  const slotH = 500;
  const totalFrames = Math.max(8, Math.round((durationMs / 1000) * fps));
  const interval = durationMs / totalFrames;
  const frames = [];

  for (let i = 0; i < totalFrames; i++) {
    const fc = document.createElement('canvas');
    fc.width = slotW;
    fc.height = slotH;
    const fctx = fc.getContext('2d');
    drawCover(fctx, videoEl, 0, 0, slotW, slotH, mirror, 'none');
    frames.push(fc);

    if (onCaptureProgress) onCaptureProgress(Math.round(((i + 1) / totalFrames) * 100));
    await new Promise((r) => setTimeout(r, interval));
  }

  const thumbnailUrl = frames[0].toDataURL('image/jpeg', 0.85);
  return { frames, thumbnailUrl, fps };
}

/**
 * Step 2: Encode raw frames into a lightweight, framed ping-pong WebM/MP4 boomerang Blob.
 */
export async function encodeFramedBoomerang({
  frames,
  theme = 'dark',
  effect = 'original',
  coupleTitle = 'Cecep & Memey',
  weddingDate = '',
  fps = 12,
}) {
  if (!frames || frames.length === 0) {
    throw new Error('Tidak ada frame Boomerang yang terekam.');
  }

  const isWhite = theme === 'white';
  const bg = isWhite ? '#FFFFFF' : '#090C14';
  const textPrimary = isWhite ? '#0A192F' : '#F8FAFC';
  const textSecondary = isWhite ? '#64748B' : '#D4AF37';
  const borderStroke = isWhite ? '#E2E8F0' : 'rgba(212, 175, 55, 0.35)';
  const filterCss = getEffectCss(effect);

  const W = 480;
  const pad = 28;
  const slotW = W - pad * 2;
  const slotH = 500;
  const footerH = 112;
  const H = pad + slotH + footerH;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  // Helper to paint a single framed boomerang frame
  const drawFrame = (frameCanvas) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = borderStroke;
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, W - 2, H - 2);

    drawCover(ctx, frameCanvas, pad, pad, slotW, slotH, false, filterCss);

    const fTop = pad + slotH;
    const fMid = fTop + footerH / 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = isWhite ? '#94A3B8' : 'rgba(248, 250, 252, 0.55)';
    ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
    ctx.fillText('THE WEDDING OF', W / 2, fMid - 30);

    ctx.fillStyle = textPrimary;
    ctx.font = '400 36px "Great Vibes", "Playfair Display", Georgia, serif';
    ctx.fillText(coupleTitle || 'Cecep & Memey', W / 2, fMid + 1);

    if (weddingDate) {
      ctx.fillStyle = textSecondary;
      ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(weddingDate, W / 2, fMid + 30);
    }
  };

  // Generate thumbnail with frame + effect baked in
  drawFrame(frames[0]);
  const thumbnailUrl = canvas.toDataURL('image/jpeg', 0.85);

  // Build smooth ping-pong sequence: forward -> reverse
  const reverse = frames.slice(1, -1).reverse();
  const sequence = [...frames, ...reverse];

  const stream = canvas.captureStream(fps);
  const videoTrack = stream.getVideoTracks()[0];
  const mimeType = pickRecorderMimeType();
  const recorder = new MediaRecorder(
    stream,
    mimeType ? { mimeType, videoBitsPerSecond: 1000000 } : undefined
  );
  const chunks = [];
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const blobPromise = new Promise((resolve) => {
    recorder.onstop = () => {
      const finalMime = recorder.mimeType || mimeType || 'video/webm';
      resolve({ blob: new Blob(chunks, { type: finalMime }), mimeType: finalMime });
    };
  });

  recorder.start(100);
  const stepMs = Math.round(1000 / fps);
  for (let i = 0; i < sequence.length; i++) {
    drawFrame(sequence[i]);
    if (videoTrack && typeof videoTrack.requestFrame === 'function') {
      videoTrack.requestFrame();
    }
    await new Promise((r) => setTimeout(r, stepMs));
  }
  await new Promise((r) => setTimeout(r, 80));
  recorder.stop();

  const { blob, mimeType: finalMime } = await blobPromise;
  const previewUrl = URL.createObjectURL(blob);

  return { blob, previewUrl, thumbnailUrl, mimeType: finalMime };
}
