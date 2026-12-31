import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  ChevronLeft,
  Camera,
  Image as ImageIcon,
  RotateCcw,
  RefreshCw,
  ArrowRight,
  ArrowLeft,
  Globe,
  Lock,
  Check,
  Video,
  Repeat,
  AlertCircle,
  Loader2,
  Square,
  Smartphone,
} from 'lucide-react';
import { VoiceRecorder } from './VoiceRecorder';
import { EFFECT_PRESETS, getEffectCss, renderFramedPhoto } from '../utils/frameRenderer';
import { captureBoomerangFrames, encodeFramedBoomerang } from '../utils/boomerangRecorder';
import { compressImage } from '../utils/imageCompressor';
import {
  getDeviceId,
  getRemainingMomentsCount,
  incrementUsedMomentsCount,
} from '../services/deviceId';
import { saveMoment } from '../services/db';
import { syncService } from '../services/syncService';

const MAX_VIDEO_SECONDS = 300; // 5 minutes
const WARN_VIDEO_BYTES = 180 * 1024 * 1024;

function getVideoDuration(file) {
  return new Promise((resolve) => {
    try {
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        URL.revokeObjectURL(video.src);
        resolve(Math.round(video.duration || 0));
      };
      video.onerror = () => resolve(0);
      video.src = URL.createObjectURL(file);
    } catch {
      resolve(0);
    }
  });
}

function formatBytes(bytes) {
  if (!bytes) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatSecs(secs) {
  const m = Math.floor(secs / 60);
  const s = secs % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function pickVideoMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  for (const m of ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']) {
    try { if (MediaRecorder.isTypeSupported(m)) return m; } catch {}
  }
  return '';
}

export function CaptureFlowModal({ isOpen, onClose, settings, onMomentSaved }) {
  const coupleTitle = settings?.coupleTitle || `${settings?.groomName || 'Cecep'} & ${settings?.brideName || 'Memey'}`;
  const weddingDate = settings?.weddingDateFormatted || '';

  const [step, setStep] = useState('intro'); // 'intro' | 'capture' | 'review' | 'wish'
  const [guestName, setGuestName] = useState(() => {
    try { return localStorage.getItem('hema_last_guest_name') || ''; } catch { return ''; }
  });
  const [nameError, setNameError] = useState('');
  const nameInputRef = useRef(null);
  const [layout, setLayout] = useState('polaroid'); // 'polaroid' | 'strip2'
  const [captureMode, setCaptureMode] = useState('photo'); // 'photo' | 'boomerang' | 'video'
  const [effect, setEffect] = useState('original'); // 'original' | 'warm' | 'soft-glow' | 'bw'
  const [frameTheme, setFrameTheme] = useState('dark'); // 'dark' | 'white'
  const [remainingQuota, setRemainingQuota] = useState(getRemainingMomentsCount());

  // Captured media state
  const [photoSlots, setPhotoSlots] = useState([]);
  const [retakeSlotIndex, setRetakeSlotIndex] = useState(null);
  const [boomFrames, setBoomFrames] = useState(null); // { frames, thumbnailUrl, fps }
  const [boomPreviewIndex, setBoomPreviewIndex] = useState(0);
  const [videoResult, setVideoResult] = useState(null); // { blob, previewUrl, thumbnailUrl, mimeType, duration, type }
  const [framedPreview, setFramedPreview] = useState(null); // { dataUrl, blob }
  const [shutterFlash, setShutterFlash] = useState(false);

  // Live camera state (for Foto, Boomerang & Video!)
  const videoPreviewRef = useRef(null);
  const streamRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const videoChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const [facingMode, setFacingMode] = useState('user');
  const [camError, setCamError] = useState('');
  const [camReady, setCamReady] = useState(false);
  const [isRecordingBoomerang, setIsRecordingBoomerang] = useState(false);
  const [boomerangProgress, setBoomerangProgress] = useState(0);
  const [isRecordingVideo, setIsRecordingVideo] = useState(false);
  const [videoRecSeconds, setVideoRecSeconds] = useState(0);

  // Hidden native inputs (used for Gallery button & fallback)
  const nativePhotoInputRef = useRef(null);
  const nativeVideoInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  // Wish step state
  const [wishTab, setWishTab] = useState('text'); // 'text' | 'voice'
  const [wishText, setWishText] = useState('');
  const [voiceData, setVoiceData] = useState(null);
  const [visibility, setVisibility] = useState('public');
  const [isSending, setIsSending] = useState(false);
  const [sendingText, setSendingText] = useState('Mengirim...');
  const [captureNotice, setCaptureNotice] = useState('');

  // Reset modal fresh when opened
  useEffect(() => {
    if (isOpen) {
      setRemainingQuota(getRemainingMomentsCount());
      setStep('intro');
      setPhotoSlots([]);
      setRetakeSlotIndex(null);
      setBoomFrames(null);
      setVideoResult(null);
      setFramedPreview(null);
      setWishText('');
      setVoiceData(null);
      setWishTab('text');
      setVisibility('public');
      setCaptureNotice('');
      setNameError('');
      setCamError('');
      setIsRecordingVideo(false);
      setVideoRecSeconds(0);
    } else {
      stopAllMedia();
    }
  }, [isOpen]);

  // Start live camera on Capture step for ALL modes (Foto, Boomerang, Video!)
  useEffect(() => {
    if (isOpen && step === 'capture') {
      startCameraStream(facingMode, captureMode === 'video');
    } else {
      stopAllMedia();
    }
    return () => stopAllMedia();
  }, [isOpen, step, captureMode, facingMode]);

  // Animate Boomerang raw frames smoothly in Review & Wish steps (with live White/Dark frame & filter!)
  useEffect(() => {
    if (!boomFrames?.frames?.length) return;
    if (captureMode !== 'boomerang') return;
    if (step !== 'review' && step !== 'wish') return;

    const seqLen = boomFrames.frames.length;
    const rev = Array.from({ length: Math.max(0, seqLen - 2) }, (_, i) => seqLen - 2 - i);
    const loop = [...Array.from({ length: seqLen }, (_, i) => i), ...rev];
    let pos = 0;
    const id = setInterval(() => {
      pos = (pos + 1) % loop.length;
      setBoomPreviewIndex(loop[pos]);
    }, Math.round(1000 / (boomFrames.fps || 10)));
    return () => clearInterval(id);
  }, [boomFrames, captureMode, step]);

  // Re-render high-res framed photo preview whenever photos/layout/theme/effect change
  useEffect(() => {
    if (captureMode !== 'photo') return;
    const needed = layout === 'strip2' ? 2 : 1;
    if (photoSlots.length < needed) return;
    if (step !== 'review' && step !== 'wish') return;

    let cancelled = false;
    renderFramedPhoto({
      photos: photoSlots,
      layout,
      theme: frameTheme,
      effect,
      coupleTitle,
      weddingDate,
    })
      .then((res) => {
        if (!cancelled) setFramedPreview(res);
      })
      .catch((err) => console.error('Frame render error:', err));
    return () => { cancelled = true; };
  }, [photoSlots, layout, frameTheme, effect, step, captureMode, coupleTitle, weddingDate]);

  const stopAllMedia = () => {
    if (recordTimerRef.current) {
      clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      try { mediaRecorderRef.current.stop(); } catch {}
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCamReady(false);
    setIsRecordingVideo(false);
  };

  const startCameraStream = async (facing, withAudio = false) => {
    stopAllMedia();
    setCamError('');
    setCamReady(false);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCamError('Browser ini tidak mendukung kamera langsung. Gunakan tombol Kamera HP atau Galeri di bawah.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 960 }, height: { ideal: 1280 } },
        audio: withAudio,
      });
      streamRef.current = stream;
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = stream;
        await videoPreviewRef.current.play().catch(() => {});
        setCamReady(true);
      }
    } catch (err) {
      console.warn('Camera access error:', err);
      setCamError('Izin kamera belum aktif. Izinkan akses kamera di browser atau gunakan tombol Kamera HP / Galeri.');
    }
  };

  if (!isOpen) return null;

  const requiredSlots = captureMode === 'photo' && layout === 'strip2' ? 2 : 1;
  const currentSlotIndex = retakeSlotIndex !== null ? retakeSlotIndex : photoSlots.length;
  const isQuotaEmpty = remainingQuota <= 0;
  const hasWish = wishTab === 'text' ? wishText.trim().length > 0 : Boolean(voiceData?.audioBlob);

  const trimmedGuestName = guestName.trim();
  const isNameValid = trimmedGuestName.length > 0 && trimmedGuestName.toLowerCase() !== 'anonim';

  // Layout Selection -> Step 2 (Live Camera!)
  const handleSelectLayout = (chosenLayout) => {
    if (!isNameValid) {
      setNameError(
        trimmedGuestName.toLowerCase() === 'anonim'
          ? 'Mohon gunakan nama asli atau panggilanmu, bukan "Anonim".'
          : 'Nama wajib diisi terlebih dahulu sebelum ambil foto.'
      );
      nameInputRef.current?.focus();
      return;
    }
    if (isQuotaEmpty) {
      setCaptureNotice('Kuota 5 momen di perangkat ini sudah habis. Terima kasih sudah berbagi!');
      return;
    }
    setNameError('');
    setLayout(chosenLayout);
    setCaptureMode('photo');
    setPhotoSlots([]);
    setBoomFrames(null);
    setVideoResult(null);
    setRetakeSlotIndex(null);
    setCaptureNotice('');
    try {
      localStorage.setItem('hema_last_guest_name', trimmedGuestName);
    } catch {}
    setStep('capture');
  };

  const handleModeSwitch = (mode) => {
    if (isRecordingVideo || isRecordingBoomerang) return;
    setCaptureMode(mode);
    setCaptureNotice('');
    setCamError('');
    if (mode !== 'photo') setRetakeSlotIndex(null);
  };

  // Capture crisp still frame directly from live viewfinder!
  const snapLivePhoto = () => {
    const v = videoPreviewRef.current;
    if (!v || !v.videoWidth) {
      setCaptureNotice('Kamera belum siap. Tunggu sebentar atau pilih dari Galeri.');
      return;
    }
    setShutterFlash(true);
    setTimeout(() => setShutterFlash(false), 180);

    const canvas = document.createElement('canvas');
    const maxW = 1280;
    const scale = v.videoWidth > maxW ? maxW / v.videoWidth : 1;
    canvas.width = Math.round(v.videoWidth * scale);
    canvas.height = Math.round(v.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);

    setPhotoSlots((prev) => {
      const next = [...prev];
      if (retakeSlotIndex !== null) {
        next[retakeSlotIndex] = dataUrl;
      } else {
        next.push(dataUrl);
      }
      const targetCount = layout === 'strip2' ? 2 : 1;
      if (retakeSlotIndex !== null || next.length >= targetCount) {
        setRetakeSlotIndex(null);
        setStep('review');
      }
      return next.slice(0, targetCount);
    });
    setBoomFrames(null);
    setVideoResult(null);
  };

  // Record video directly from live viewfinder (up to 5 minutes)
  const toggleLiveVideoRecording = () => {
    if (isRecordingVideo) {
      if (recordTimerRef.current) clearInterval(recordTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
        mediaRecorderRef.current.stop();
      }
      setIsRecordingVideo(false);
      return;
    }

    if (!streamRef.current) {
      nativeVideoInputRef.current?.click();
      return;
    }

    videoChunksRef.current = [];
    setVideoRecSeconds(0);
    const mime = pickVideoMime();
    const recorder = new MediaRecorder(streamRef.current, mime ? { mimeType: mime, videoBitsPerSecond: 1800000 } : undefined);
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) videoChunksRef.current.push(e.data);
    };

    recorder.onstop = () => {
      const finalMime = recorder.mimeType || mime || 'video/mp4';
      const blob = new Blob(videoChunksRef.current, { type: finalMime });
      const previewUrl = URL.createObjectURL(blob);
      // Capture thumbnail from current video frame
      let thumb = '';
      try {
        const c = document.createElement('canvas');
        c.width = 480;
        c.height = 640;
        const ctx = c.getContext('2d');
        if (videoPreviewRef.current?.videoWidth) {
          ctx.drawImage(videoPreviewRef.current, 0, 0, c.width, c.height);
          thumb = c.toDataURL('image/jpeg', 0.8);
        }
      } catch {}

      setVideoResult({
        blob,
        previewUrl,
        thumbnailUrl: thumb,
        mimeType: finalMime,
        duration: Math.max(1, videoRecSeconds),
        type: 'video',
      });
      setStep('review');
    };

    recorder.start(250);
    setIsRecordingVideo(true);
    recordTimerRef.current = setInterval(() => {
      setVideoRecSeconds((prev) => {
        if (prev >= MAX_VIDEO_SECONDS - 1) {
          toggleLiveVideoRecording();
          return MAX_VIDEO_SECONDS;
        }
        return prev + 1;
      });
    }, 1000);
  };

  // Gallery / native file picker handler
  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.type.startsWith('video/')) {
      setCaptureNotice('');
      const duration = await getVideoDuration(file);
      if (duration > MAX_VIDEO_SECONDS) {
        setCaptureNotice(`Durasi video ${duration} detik. Maksimal 5 menit (300 detik).`);
        return;
      }
      if (file.size > WARN_VIDEO_BYTES) {
        const ok = window.confirm(
          `Ukuran video ini ${formatBytes(file.size)}. Tetap lanjutkan? Video akan otomatis di-upload bertahap.`
        );
        if (!ok) return;
      }
      setVideoResult({
        blob: file,
        previewUrl: URL.createObjectURL(file),
        thumbnailUrl: '',
        mimeType: file.type || 'video/mp4',
        duration,
        type: 'video',
      });
      setBoomFrames(null);
      setCaptureMode('video');
      setStep('review');
    } else if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const compressed = await compressImage(ev.target.result, 1280, 0.85);
        setPhotoSlots((prev) => {
          const next = [...prev];
          if (retakeSlotIndex !== null) {
            next[retakeSlotIndex] = compressed;
          } else {
            next.push(compressed);
          }
          const targetCount = layout === 'strip2' ? 2 : 1;
          if (retakeSlotIndex !== null || next.length >= targetCount) {
            setRetakeSlotIndex(null);
            setStep('review');
          }
          return next.slice(0, targetCount);
        });
        setBoomFrames(null);
        setVideoResult(null);
        setCaptureMode('photo');
      };
      reader.readAsDataURL(file);
    }
  };

  // Main Shutter button action
  const handleShutterClick = async () => {
    setCaptureNotice('');
    if (captureMode === 'photo') {
      if (camReady && videoPreviewRef.current?.videoWidth) {
        snapLivePhoto();
      } else {
        nativePhotoInputRef.current?.click();
      }
      return;
    }
    if (captureMode === 'video') {
      toggleLiveVideoRecording();
      return;
    }
    // Boomerang
    if (isRecordingBoomerang) return;
    if (!camReady || !videoPreviewRef.current?.videoWidth) {
      setCamError('Izinkan akses kamera untuk merekam Boomerang.');
      return;
    }
    setIsRecordingBoomerang(true);
    setBoomerangProgress(0);
    try {
      const captured = await captureBoomerangFrames({
        videoEl: videoPreviewRef.current,
        mirror: facingMode === 'user',
        durationMs: 1200,
        fps: 10,
        onCaptureProgress: (pct) => setBoomerangProgress(pct),
      });
      setBoomFrames(captured);
      setBoomPreviewIndex(0);
      setStep('review');
    } catch (err) {
      console.error('Boomerang capture error:', err);
      setCamError(err.message || 'Gagal merekam Boomerang.');
    } finally {
      setIsRecordingBoomerang(false);
      setBoomerangProgress(0);
    }
  };

  const handleRetakeSlot = (idx) => {
    setRetakeSlotIndex(idx);
    setCaptureMode('photo');
    setStep('capture');
  };

  const handleResetAll = () => {
    setPhotoSlots([]);
    setBoomFrames(null);
    setVideoResult(null);
    setFramedPreview(null);
    setRetakeSlotIndex(null);
    setWishText('');
    setVoiceData(null);
    setStep('capture');
  };

  const handleSubmitMoment = async () => {
    if (!isNameValid) {
      setNameError('Nama wajib diisi terlebih dahulu sebelum mengirim momen.');
      setStep('intro');
      setTimeout(() => nameInputRef.current?.focus(), 100);
      return;
    }
    if (!hasWish || isSending) return;
    setIsSending(true);
    try {
      const finalName = trimmedGuestName;

      let momentType = 'photo';
      let finalBlob = null;
      let finalPreviewUrl = '';
      let finalThumbUrl = '';
      let finalMime = 'image/jpeg';

      if (captureMode === 'photo') {
        setSendingText('Menyusun bingkai...');
        const framed = framedPreview || await renderFramedPhoto({
          photos: photoSlots,
          layout,
          theme: frameTheme,
          effect,
          coupleTitle,
          weddingDate,
        });
        momentType = 'photo';
        finalBlob = framed.blob;
        finalPreviewUrl = framed.dataUrl;
        finalMime = 'image/jpeg';
      } else if (captureMode === 'boomerang') {
        setSendingText('Menyusun frame Boomerang...');
        const encoded = await encodeFramedBoomerang({
          frames: boomFrames.frames,
          theme: frameTheme,
          effect,
          coupleTitle,
          weddingDate,
          fps: 12,
        });
        momentType = 'boomerang';
        finalBlob = encoded.blob;
        finalPreviewUrl = encoded.thumbnailUrl; // Reliable dataURL fallback; MomentMedia plays fileBlob directly!
        finalThumbUrl = encoded.thumbnailUrl;
        finalMime = encoded.mimeType || 'video/webm';
      } else {
        momentType = 'video';
        finalBlob = videoResult.blob;
        finalPreviewUrl = videoResult.thumbnailUrl || ''; // MomentMedia plays fileBlob directly!
        finalThumbUrl = videoResult.thumbnailUrl || '';
        finalMime = videoResult.mimeType || 'video/mp4';
      }

      setSendingText('Menyimpan...');
      const payload = {
        uploaderName: finalName,
        uploaderRole: 'guest',
        category: momentType === 'boomerang' ? 'Boomerang' : (momentType === 'video' ? 'Video Momen' : 'Photobooth'),
        type: momentType,
        layout: captureMode === 'photo' ? layout : 'polaroid',
        frameTheme,
        filterEffect: effect,
        visibility,
        deviceId: getDeviceId(),
        caption: wishTab === 'text' ? wishText.trim() : '',
        audioBlob: wishTab === 'voice' ? voiceData?.audioBlob || null : null,
        audioUrl: wishTab === 'voice' ? voiceData?.audioUrl || null : null,
        audioDuration: wishTab === 'voice' ? Number(voiceData?.audioDuration || 0) : 0,
        previewUrl: finalPreviewUrl,
        thumbnailUrl: finalThumbUrl,
        fileBlob: finalBlob,
        fileSize: finalBlob?.size || 0,
        mimeType: finalMime,
        timestamp: new Date().toISOString(),
        likes: 0,
        synced: false,
      };

      const saved = await saveMoment(payload);
      setRemainingQuota(incrementUsedMomentsCount());
      if (onMomentSaved) onMomentSaved(saved);
      onClose();

      if (syncService.isOnline) {
        syncService.syncAll();
      }
    } catch (err) {
      console.error('Submit moment error:', err);
      alert('Gagal menyimpan momen: ' + (err.message || 'Coba ulangi.'));
    } finally {
      setIsSending(false);
      setSendingText('Mengirim...');
    }
  };

  // Reusable Live Photobooth Frame Preview for Review & Wish steps
  const renderBoomOrVideoFrame = (compact = false) => {
    const isWhite = frameTheme === 'white';
    const currentBoomCanvas = boomFrames?.frames?.[boomPreviewIndex] || boomFrames?.frames?.[0];
    const boomSrc = currentBoomCanvas ? currentBoomCanvas.toDataURL('image/jpeg', 0.8) : '';

    return (
      <div
        className={`rounded-xl shadow-2xl border transition-colors mx-auto ${
          compact ? 'p-2 max-w-[200px]' : 'p-2.5 flex-1 max-w-[240px]'
        } ${
          isWhite
            ? 'bg-white border-slate-200 text-[#0A192F]'
            : 'bg-[#090C14] border-gold-500/35 text-white'
        }`}
      >
        <div className="relative aspect-[4/4.6] w-full overflow-hidden rounded-sm bg-black">
          {captureMode === 'boomerang' ? (
            boomSrc && (
              <img
                src={boomSrc}
                alt="Preview Boomerang"
                className="w-full h-full object-cover"
                style={{ filter: getEffectCss(effect) }}
              />
            )
          ) : (
            <video
              src={videoResult?.previewUrl}
              controls={!compact}
              autoPlay
              muted={compact}
              loop
              playsInline
              className="w-full h-full object-cover"
            />
          )}
          <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-black/65 text-[9px] font-bold text-gold-300 flex items-center gap-1">
            {captureMode === 'boomerang' ? <Repeat className="w-2.5 h-2.5" /> : <Video className="w-2.5 h-2.5" />}
            {captureMode === 'boomerang' ? 'Loop' : 'Video'}
          </span>
        </div>

        <div className="pt-2 pb-0.5 text-center leading-tight">
          <p
            className={`text-[6px] uppercase tracking-[0.2em] font-semibold ${
              isWhite ? 'text-slate-400' : 'text-white/50'
            }`}
          >
            The Wedding of
          </p>
          <p className={`font-script leading-none mt-0.5 ${compact ? 'text-lg' : 'text-xl'}`}>
            {coupleTitle}
          </p>
          {weddingDate && (
            <p className={`text-[7px] font-medium mt-0.5 ${isWhite ? 'text-slate-500' : 'text-gold-400'}`}>
              {weddingDate}
            </p>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#090C14]/98 backdrop-blur-xl text-white flex flex-col h-[100dvh] w-full overflow-hidden">
      {/* Hidden native inputs (used for Gallery icon & fallback) */}
      <input ref={nativePhotoInputRef} type="file" accept="image/*" capture="environment" onChange={handleFileChange} className="hidden" />
      <input ref={nativeVideoInputRef} type="file" accept="video/*" capture="environment" onChange={handleFileChange} className="hidden" />
      <input ref={galleryInputRef} type="file" accept={captureMode === 'video' ? 'video/*' : 'image/*,video/*'} onChange={handleFileChange} className="hidden" />

      {/* ========== STEP 1: INTRO (NAMA & PILIH LAYOUT) - GAMBAR 2 ========== */}
      {step === 'intro' && (
        <div className="flex-1 flex items-center justify-center p-5 overflow-y-auto">
          <div className="w-full max-w-sm bg-[#161513] border border-white/10 rounded-[28px] p-6 sm:p-7 shadow-2xl space-y-5">
            <div className="text-center space-y-1.5">
              <h2 className="font-serif text-2xl font-extrabold tracking-tight text-white">
                YUK, FOTO-FOTO!
              </h2>
              <p className="text-xs text-white/65">
                Berikan kenangan untuk{' '}
                <span className="font-bold text-white">{coupleTitle}</span> 🤍
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <label htmlFor="guest-name-input" className="text-[11px] font-semibold text-white/80">
                  Nama Kamu <span className="text-rose-400">*</span>
                </label>
                <span className={`text-[10px] font-semibold ${isNameValid ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {isNameValid ? '✓ Siap lanjut' : 'Wajib diisi'}
                </span>
              </div>
              <div className="relative">
                <input
                  id="guest-name-input"
                  ref={nameInputRef}
                  type="text"
                  required
                  value={guestName}
                  onChange={(e) => {
                    setGuestName(e.target.value);
                    if (nameError) setNameError('');
                  }}
                  placeholder="Tulis nama atau panggilan kamu..."
                  className={`w-full bg-[#211F1C] border rounded-2xl px-4 py-3.5 pr-10 text-sm text-white placeholder-white/40 focus:outline-none transition ${
                    nameError
                      ? 'border-rose-400 focus:border-rose-400'
                      : 'border-gold-500/70 focus:border-gold-400'
                  }`}
                />
                {guestName && (
                  <button
                    type="button"
                    onClick={() => {
                      setGuestName('');
                      nameInputRef.current?.focus();
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white p-1"
                    aria-label="Hapus nama"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
              {nameError && (
                <p className="text-[11px] text-rose-400 font-medium flex items-center gap-1.5 px-1 pt-0.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{nameError}</span>
                </p>
              )}
            </div>

            {captureNotice && (
              <div className="p-2.5 bg-amber-500/15 border border-amber-500/30 rounded-xl text-[11px] text-amber-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{captureNotice}</span>
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-white/60 font-medium">Pilih layout</span>
                <span className="text-[11px] text-gold-400 font-semibold">
                  {remainingQuota} momen tersisa
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => handleSelectLayout('polaroid')}
                  className={`bg-[#24221F] hover:bg-[#2C2925] border border-white/10 hover:border-gold-500/70 rounded-2xl p-4 flex flex-col items-center gap-3 transition active:scale-95 ${
                    isNameValid ? '' : 'opacity-65'
                  }`}
                >
                  <div className="w-14 h-20 bg-white rounded-sm p-1.5 pb-4 shadow-md flex flex-col">
                    <div className="flex-1 bg-slate-200 rounded-[2px] flex items-center justify-center">
                      <Camera className="w-5 h-5 text-slate-500" />
                    </div>
                  </div>
                  <span className="text-xs font-bold text-white">Polaroid</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectLayout('strip2')}
                  className={`bg-[#24221F] hover:bg-[#2C2925] border border-white/10 hover:border-gold-500/70 rounded-2xl p-4 flex flex-col items-center gap-3 transition active:scale-95 ${
                    isNameValid ? '' : 'opacity-65'
                  }`}
                >
                  <div className="w-12 h-24 bg-white rounded-sm p-1 pb-3 shadow-md flex flex-col gap-1">
                    <div className="flex-1 bg-slate-200 rounded-[2px] flex items-center justify-center">
                      <Camera className="w-3.5 h-3.5 text-slate-500" />
                    </div>
                    <div className="flex-1 bg-slate-200 rounded-[2px] flex items-center justify-center">
                      <Camera className="w-3.5 h-3.5 text-slate-500" />
                    </div>
                  </div>
                  <span className="text-xs font-bold text-white">2 Strip</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="flex items-center gap-1.5 text-xs text-white/60 hover:text-white pt-1 transition"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Lihat Galeri</span>
            </button>
          </div>
        </div>
      )}

      {/* ========== STEP 2: LIVE CAMERA VIEWFINDER (FOTO / BOOMERANG / VIDEO) ========== */}
      {step === 'capture' && (
        <div className="flex-1 flex flex-col justify-between p-4 pb-6 max-w-md w-full mx-auto">
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={() => {
                if (retakeSlotIndex !== null) {
                  setRetakeSlotIndex(null);
                  setStep('review');
                } else {
                  setStep('intro');
                }
              }}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center transition"
              aria-label="Kembali"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <span className="px-3.5 py-1.5 rounded-full bg-white/10 border border-white/15 text-xs font-medium text-white/90">
              {isRecordingVideo
                ? `● ${formatSecs(videoRecSeconds)} / 05:00`
                : `${remainingQuota} foto tersisa`}
            </span>

            <div className="w-10" />
          </div>

          {/* Live Portrait Camera Viewfinder */}
          <div className="flex-1 flex flex-col items-center justify-center my-4 min-h-0">
            <div className="relative w-full max-w-[340px] aspect-[3/4] max-h-[58dvh] rounded-3xl overflow-hidden bg-[#141720] border border-white/15 shadow-2xl flex items-center justify-center">
              {camError ? (
                <div className="p-6 text-center space-y-3">
                  <AlertCircle className="w-9 h-9 text-amber-400 mx-auto" />
                  <p className="text-xs text-white/75 leading-relaxed">{camError}</p>
                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => startCameraStream(facingMode, captureMode === 'video')}
                      className="px-4 py-2 rounded-full bg-gold-500 text-navy-950 text-xs font-bold"
                    >
                      Aktifkan Kamera
                    </button>
                    <button
                      type="button"
                      onClick={() => (captureMode === 'video' ? nativeVideoInputRef.current?.click() : nativePhotoInputRef.current?.click())}
                      className="px-4 py-2 rounded-full bg-white/10 border border-white/20 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>Buka Kamera HP</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <video
                    ref={videoPreviewRef}
                    playsInline
                    muted
                    autoPlay
                    className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                    style={{ filter: captureMode === 'video' ? 'none' : getEffectCss(effect) }}
                  />

                  {/* Flash animation when snapping photo */}
                  {shutterFlash && (
                    <div className="absolute inset-0 bg-white pointer-events-none animate-fade-in" />
                  )}

                  {/* Top-left mode badge */}
                  <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/55 backdrop-blur-sm text-[10px] font-bold tracking-wider uppercase flex items-center gap-1.5 border border-white/15">
                    {captureMode === 'boomerang' ? (
                      <>
                        <Repeat className="w-3 h-3 text-gold-400" />
                        <span>Boomerang</span>
                      </>
                    ) : captureMode === 'video' ? (
                      <>
                        <span className={`w-2 h-2 rounded-full ${isRecordingVideo ? 'bg-rose-500 animate-ping' : 'bg-white/70'}`} />
                        <span>Video ≤5m</span>
                      </>
                    ) : (
                      <>
                        <Camera className="w-3 h-3 text-gold-400" />
                        <span>{retakeSlotIndex !== null ? `Ulang ${retakeSlotIndex + 1}` : `Foto ${Math.min(currentSlotIndex + 1, requiredSlots)}/${requiredSlots}`}</span>
                      </>
                    )}
                  </span>

                  {/* Thumbnails of filled slots for 2 Strip */}
                  {captureMode === 'photo' && photoSlots.length > 0 && (
                    <div className="absolute bottom-3 left-3 flex items-center gap-1.5">
                      {photoSlots.map((p, idx) => (
                        <img
                          key={idx}
                          src={p}
                          alt={`Slot ${idx + 1}`}
                          className="w-10 h-12 object-cover rounded-lg border-2 border-gold-400 shadow-lg"
                        />
                      ))}
                    </div>
                  )}

                  {/* Boomerang recording progress */}
                  {isRecordingBoomerang && (
                    <div className="absolute inset-x-4 bottom-4 space-y-1">
                      <div className="w-full h-1.5 bg-white/25 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gold-400 transition-all duration-100"
                          style={{ width: `${boomerangProgress}%` }}
                        />
                      </div>
                      <p className="text-[11px] text-center font-semibold text-white drop-shadow">
                        Merekam gerak... {boomerangProgress}%
                      </p>
                    </div>
                  )}

                  {!camReady && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center bg-[#141720]/80 gap-2">
                      <Loader2 className="w-6 h-6 text-gold-400 animate-spin" />
                      <span className="text-xs text-white/60">Membuka kamera...</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {captureNotice && (
              <div className="mt-3 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-[11px] text-amber-200 max-w-[340px] text-center">
                {captureNotice}
              </div>
            )}
          </div>

          {/* Controls */}
          <div className="space-y-3">
            {captureMode !== 'video' && (
              <div className="flex items-center justify-center gap-2 overflow-x-auto pb-0.5">
                {EFFECT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setEffect(preset.id)}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium whitespace-nowrap transition border ${
                      effect === preset.id
                        ? 'bg-white/15 border-gold-400 text-gold-300'
                        : 'bg-white/5 border-white/10 text-white/60 hover:text-white'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/20"
                      style={{ backgroundColor: preset.swatch }}
                    />
                    <span>{preset.label}</span>
                  </button>
                ))}
              </div>
            )}

            {/* Mode Selector: Foto | Boomerang | Video */}
            <div className="flex items-center justify-center gap-2">
              {[
                { id: 'photo', label: 'Foto' },
                { id: 'boomerang', label: 'Boomerang' },
                { id: 'video', label: 'Video' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleModeSwitch(m.id)}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition ${
                    captureMode === m.id
                      ? 'bg-gold-500 text-navy-950 shadow-md'
                      : 'bg-white/10 text-white/70 hover:bg-white/15'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Bottom Shutter Row */}
            <div className="flex items-center justify-around pt-1">
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center transition active:scale-95"
                title="Upload dari Galeri"
              >
                <ImageIcon className="w-5 h-5 text-gold-300" />
              </button>

              <button
                type="button"
                onClick={handleShutterClick}
                disabled={isRecordingBoomerang}
                className={`w-[72px] h-[72px] rounded-full p-1 border-2 transition active:scale-90 ${
                  captureMode === 'video' ? 'border-rose-400' : 'border-white'
                }`}
                aria-label="Ambil Momen"
              >
                <div
                  className={`w-full h-full flex items-center justify-center transition-all ${
                    isRecordingVideo
                      ? 'rounded-xl scale-75 bg-rose-500'
                      : captureMode === 'video'
                      ? 'rounded-full bg-rose-500'
                      : captureMode === 'boomerang'
                      ? 'rounded-full bg-gold-400'
                      : 'rounded-full bg-white'
                  }`}
                >
                  {isRecordingBoomerang && <Loader2 className="w-6 h-6 text-navy-950 animate-spin" />}
                  {isRecordingVideo && <Square className="w-5 h-5 fill-white text-white" />}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setFacingMode((f) => (f === 'user' ? 'environment' : 'user'))}
                className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center transition active:scale-95"
                title="Putar Kamera Depan/Belakang"
              >
                <RefreshCw className="w-5 h-5 text-white/90" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========== STEP 3: REVIEW WITH PHOTOBOOTH FRAME (ALL MODES!) ========== */}
      {step === 'review' && (
        <div className="flex-1 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-sm bg-[#161513] border border-white/10 rounded-[28px] p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-serif font-bold text-lg text-white">
                {captureMode === 'photo' ? 'Review Foto' : captureMode === 'boomerang' ? 'Review Boomerang' : 'Review Video'}
              </h3>
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-full text-white/60 hover:text-white hover:bg-white/10"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center justify-between gap-3">
              {captureMode === 'photo' ? (
                <div
                  className={`flex-1 rounded-xl p-2.5 shadow-xl border transition-colors ${
                    frameTheme === 'white'
                      ? 'bg-white border-slate-200 text-[#0A192F]'
                      : 'bg-[#090C14] border-gold-500/35 text-white'
                  }`}
                >
                  <div className="space-y-2">
                    {Array.from({ length: requiredSlots }).map((_, idx) => (
                      <div
                        key={idx}
                        className={`relative w-full overflow-hidden rounded-sm bg-slate-800 ${
                          layout === 'strip2' ? 'aspect-[4/3]' : 'aspect-[4/4.2]'
                        }`}
                      >
                        {photoSlots[idx] && (
                          <img
                            src={photoSlots[idx]}
                            alt={`Foto ${idx + 1}`}
                            className="w-full h-full object-cover"
                            style={{ filter: getEffectCss(effect) }}
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => handleRetakeSlot(idx)}
                          className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/75 hover:bg-gold-500 hover:text-navy-950 border border-gold-400/70 text-gold-400 flex items-center justify-center transition shadow-md"
                          title="Ulang foto ini"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  <div className="pt-2.5 pb-0.5 text-center leading-tight">
                    <p
                      className={`text-[7px] uppercase tracking-[0.2em] font-semibold ${
                        frameTheme === 'white' ? 'text-slate-400' : 'text-white/50'
                      }`}
                    >
                      The Wedding of
                    </p>
                    <p className="font-script text-xl leading-none mt-0.5">{coupleTitle}</p>
                    {weddingDate && (
                      <p
                        className={`text-[8px] font-medium mt-0.5 ${
                          frameTheme === 'white' ? 'text-slate-500' : 'text-gold-400'
                        }`}
                      >
                        {weddingDate}
                      </p>
                    )}
                  </div>
                </div>
              ) : (
                renderBoomOrVideoFrame(false)
              )}

              {/* Theme & Effect Sidebar */}
              <div className="w-24 shrink-0 space-y-2.5">
                <p className="text-[11px] font-semibold text-white/70 text-center">Pilih Bingkai</p>

                <button
                  type="button"
                  onClick={() => setFrameTheme('white')}
                  className={`relative w-full p-2.5 rounded-2xl border flex flex-col items-center gap-1.5 transition ${
                    frameTheme === 'white' ? 'bg-gold-500/15 border-gold-400' : 'bg-white/5 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {frameTheme === 'white' && (
                    <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-gold-400 text-navy-950 flex items-center justify-center">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                  )}
                  <div className="w-8 h-11 bg-white rounded-sm border border-slate-300" />
                  <span className="text-[11px] font-semibold">White</span>
                </button>

                <button
                  type="button"
                  onClick={() => setFrameTheme('dark')}
                  className={`relative w-full p-2.5 rounded-2xl border flex flex-col items-center gap-1.5 transition ${
                    frameTheme === 'dark' ? 'bg-gold-500/15 border-gold-400' : 'bg-white/5 border-white/10 hover:bg-white/10'
                  }`}
                >
                  {frameTheme === 'dark' && (
                    <span className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-gold-400 text-navy-950 flex items-center justify-center">
                      <Check className="w-3 h-3 stroke-[3]" />
                    </span>
                  )}
                  <div className="w-8 h-11 bg-[#090C14] rounded-sm border border-white/30" />
                  <span className="text-[11px] font-semibold">Dark</span>
                </button>

                {captureMode !== 'video' && (
                  <div className="pt-1 space-y-1">
                    <p className="text-[10px] text-white/50 text-center">Efek</p>
                    <div className="grid grid-cols-2 gap-1">
                      {EFFECT_PRESETS.map((preset) => (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => setEffect(preset.id)}
                          className={`px-1 py-1 rounded-lg text-[9px] font-semibold border transition ${
                            effect === preset.id
                              ? 'bg-gold-500 text-navy-950 border-gold-400'
                              : 'bg-white/5 text-white/60 border-white/10'
                          }`}
                        >
                          {preset.label.split(' ')[0]}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {captureMode === 'photo' ? (
              <p className="text-[11px] text-center text-white/60 flex items-center justify-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5 text-gold-400" />
                <span>Ketuk ikon ulang pada foto untuk mengulang</span>
              </p>
            ) : (
              <button
                type="button"
                onClick={handleResetAll}
                className="w-full py-2 text-xs text-gold-300 font-semibold flex items-center justify-center gap-1.5 hover:text-gold-200"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Ambil Ulang {captureMode === 'boomerang' ? 'Boomerang' : 'Video'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setStep('wish')}
              className="w-full py-3.5 bg-gold-500 hover:bg-gold-400 text-navy-950 font-bold text-sm rounded-full transition flex items-center justify-center gap-2 shadow-lg active:scale-95"
            >
              <span>Lanjut Buat Ucapan</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ========== STEP 4: KIRIM UCAPAN (TEKS / VOICE + PUBLIK / PRIVAT) ========== */}
      {step === 'wish' && (
        <div className="flex-1 flex flex-col justify-between p-4 pb-6 max-w-md w-full mx-auto overflow-y-auto">
          <div className="space-y-4">
            <div className="text-center pt-1">
              <h3 className="font-serif font-bold text-xl text-white">
                Kirim Ucapan
              </h3>
              <p className="text-[11px] text-white/60 mt-0.5">
                Dari: <span className="font-bold text-gold-300">{trimmedGuestName}</span>
              </p>
            </div>

            <div className="flex justify-center">
              {captureMode === 'photo' && framedPreview?.dataUrl ? (
                <img
                  src={framedPreview.dataUrl}
                  alt="Hasil Bingkai"
                  className="max-h-[34dvh] w-auto rounded-xl shadow-2xl border border-white/15 object-contain"
                />
              ) : (
                renderBoomOrVideoFrame(true)
              )}
            </div>

            <div className="flex justify-center">
              <div className="inline-flex p-1 bg-white/10 rounded-full border border-white/15">
                <button
                  type="button"
                  onClick={() => setWishTab('text')}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition ${
                    wishTab === 'text' ? 'bg-white text-navy-950' : 'text-white/70 hover:text-white'
                  }`}
                >
                  Tulis Teks
                </button>
                <button
                  type="button"
                  onClick={() => setWishTab('voice')}
                  className={`px-4 py-1.5 rounded-full text-xs font-bold transition ${
                    wishTab === 'voice' ? 'bg-white text-navy-950' : 'text-white/70 hover:text-white'
                  }`}
                >
                  Rekam Suara
                </button>
              </div>
            </div>

            <div className="min-h-[104px]">
              {wishTab === 'text' ? (
                <textarea
                  rows={3}
                  value={wishText}
                  onChange={(e) => setWishText(e.target.value)}
                  placeholder={`Tuliskan doa & ucapan terbaik untuk ${coupleTitle}...`}
                  className="w-full bg-white/10 border border-white/15 focus:border-gold-400 rounded-2xl p-3.5 text-sm text-white placeholder-white/40 focus:outline-none transition resize-none"
                />
              ) : (
                <VoiceRecorder
                  variant="dark"
                  maxDuration={15}
                  hideSubmitButton
                  onRecordedChange={(data) => setVoiceData(data)}
                />
              )}
            </div>
          </div>

          <div className="space-y-3 pt-4">
            <div className="grid grid-cols-2 p-1 bg-white/10 rounded-2xl border border-white/15">
              <button
                type="button"
                onClick={() => setVisibility('public')}
                className={`py-2 px-3 rounded-xl flex flex-col items-center justify-center transition ${
                  visibility === 'public' ? 'bg-white text-navy-950 shadow' : 'text-white/65 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold">
                  <Globe className="w-3.5 h-3.5" />
                  <span>Publik</span>
                </span>
                <span className="text-[10px] opacity-75">Tampil di galeri</span>
              </button>

              <button
                type="button"
                onClick={() => setVisibility('private')}
                className={`py-2 px-3 rounded-xl flex flex-col items-center justify-center transition ${
                  visibility === 'private' ? 'bg-white text-navy-950 shadow' : 'text-white/65 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-1.5 text-xs font-bold">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Privat</span>
                </span>
                <span className="text-[10px] opacity-75">Hanya penyelenggara</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleResetAll}
                className="py-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-bold text-white transition"
              >
                Ulangi
              </button>
              <button
                type="button"
                onClick={handleSubmitMoment}
                disabled={!hasWish || isSending}
                className="py-3 rounded-full bg-gold-500 hover:bg-gold-400 disabled:bg-gold-600/35 disabled:text-white/40 disabled:cursor-not-allowed text-navy-950 text-sm font-bold transition flex items-center justify-center gap-2 shadow-lg"
              >
                {isSending ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span className="text-xs">{sendingText}</span>
                  </>
                ) : (
                  <>
                    <span>Kirim</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
            {!hasWish && (
              <p className="text-[11px] text-center text-white/45">
                Isi ucapan teks atau rekam suara terlebih dahulu untuk mengaktifkan tombol Kirim.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
