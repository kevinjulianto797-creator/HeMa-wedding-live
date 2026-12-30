// Boomerang Recorder: captures ~2s of frames from a <video> element and builds a ping-pong WebM/MP4 loop
import { getEffectCss } from './frameRenderer';

function pickRecorderMimeType() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/webm;codecs=vp9',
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

/**
 * Captures frames from live videoEl, then plays them forward + reverse twice
 * into a MediaRecorder canvas stream to create an authentic Instagram-style boomerang clip.
 */
export async function recordBoomerangClip({
  videoEl,
  effect = 'original',
  mirror = false,
  durationMs = 1500,
  fps = 14,
  onCaptureProgress,
}) {
  if (!videoEl || videoEl.readyState < 2) {
    throw new Error('Kamera belum siap. Tunggu sebentar lalu coba lagi.');
  }

  const targetW = 540;
  const aspect = videoEl.videoWidth && videoEl.videoHeight
    ? videoEl.videoHeight / videoEl.videoWidth
    : 4 / 3;
  const targetH = Math.min(960, Math.round(targetW * aspect));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  const filterCss = getEffectCss(effect);

  // Step 1: capture frame canvases
  const totalFrames = Math.max(10, Math.round((durationMs / 1000) * fps));
  const frameInterval = durationMs / totalFrames;
  const frames = [];

  for (let i = 0; i < totalFrames; i++) {
    const fc = document.createElement('canvas');
    fc.width = targetW;
    fc.height = targetH;
    const fctx = fc.getContext('2d');

    fctx.save();
    fctx.filter = filterCss && filterCss !== 'none' ? filterCss : 'none';
    if (mirror) {
      fctx.translate(targetW, 0);
      fctx.scale(-1, 1);
    }
    // Cover-crop live video frame
    const vRatio = videoEl.videoWidth / videoEl.videoHeight;
    const cRatio = targetW / targetH;
    let dw, dh, ox, oy;
    if (vRatio > cRatio) {
      dh = targetH;
      dw = targetH * vRatio;
      ox = -(dw - targetW) / 2;
      oy = 0;
    } else {
      dw = targetW;
      dh = targetW / vRatio;
      ox = 0;
      oy = -(dh - targetH) / 2;
    }
    fctx.drawImage(videoEl, ox, oy, dw, dh);
    fctx.restore();
    frames.push(fc);

    if (onCaptureProgress) onCaptureProgress(Math.round(((i + 1) / totalFrames) * 100));
    await new Promise((r) => setTimeout(r, frameInterval));
  }

  // Step 2: build ping-pong sequence (forward -> reverse -> forward -> reverse)
  const forward = frames;
  const reverse = frames.slice(1, -1).reverse();
  const sequence = [...forward, ...reverse, ...forward, ...reverse];

  // Step 3: encode via MediaRecorder
  const stream = canvas.captureStream(fps);
  const mimeType = pickRecorderMimeType();
  const recorder = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 1800000 } : undefined);
  const chunks = [];

  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  const blobPromise = new Promise((resolve) => {
    recorder.onstop = () => {
      const finalMime = recorder.mimeType || mimeType || 'video/webm';
      const blob = new Blob(chunks, { type: finalMime });
      resolve({ blob, mimeType: finalMime });
    };
  });

  recorder.start();
  for (let i = 0; i < sequence.length; i++) {
    ctx.drawImage(sequence[i], 0, 0);
    await new Promise((r) => setTimeout(r, 1000 / (fps * 1.15)));
  }
  recorder.stop();

  const { blob, mimeType: finalMime } = await blobPromise;
  const previewUrl = URL.createObjectURL(blob);
  const thumbnailUrl = frames[0].toDataURL('image/jpeg', 0.8);

  return { blob, previewUrl, thumbnailUrl, mimeType: finalMime };
}
