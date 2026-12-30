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
} from 'lucide-react';
import { VoiceRecorder } from './VoiceRecorder';
import { EFFECT_PRESETS, getEffectCss, renderFramedPhoto } from '../utils/frameRenderer';
import { recordBoomerangClip } from '../utils/boomerangRecorder';
import { compressImage } from '../utils/imageCompressor';
import {
  getDeviceId,
  getRemainingMomentsCount,
  incrementUsedMomentsCount,
} from '../services/deviceId';
import { saveMoment } from '../services/db';
import { syncService } from '../services/syncService';

const MAX_VIDEO_SECONDS = 300; // 5 minutes
const WARN_VIDEO_BYTES = 180 * 1024 * 1024; // Friendly warning above 180 MB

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

export function CaptureFlowModal({ isOpen, onClose, settings, onMomentSaved }) {
  const coupleTitle = settings?.coupleTitle || `${settings?.groomName || 'Cecep'} & ${settings?.brideName || 'Memey'}`;
  const weddingDate = settings?.weddingDateFormatted || '';

  const [step, setStep] = useState('intro'); // 'intro' | 'capture' | 'review' | 'wish'
  const [guestName, setGuestName] = useState(() => {
    try { return localStorage.getItem('hema_last_guest_name') || ''; } catch { return ''; }
  });
  const [layout, setLayout] = useState('polaroid'); // 'polaroid' | 'strip2'
  const [captureMode, setCaptureMode] = useState('photo'); // 'photo' | 'boomerang' | 'video'
  const [effect, setEffect] = useState('original'); // 'original' | 'warm' | 'soft-glow' | 'bw'
  const [frameTheme, setFrameTheme] = useState('dark'); // 'dark' | 'white'
  const [remainingQuota, setRemainingQuota] = useState(getRemainingMomentsCount());

  // Captured media state
  const [photoSlots, setPhotoSlots] = useState([]); // array of dataURLs (len 1 or 2)
  const [retakeSlotIndex, setRetakeSlotIndex] = useState(null); // null or 0/1
  const [videoResult, setVideoResult] = useState(null); // { blob, previewUrl, thumbnailUrl, mimeType, duration, type: 'boomerang' | 'video' }
  const [framedPreview, setFramedPreview] = useState(null); // { dataUrl, blob }

  // Boomerang live camera state
  const videoPreviewRef = useRef(null);
  const streamRef = useRef(null);
  const [facingMode, setFacingMode] = useState('user');
  const [camError, setCamError] = useState('');
  const [isRecordingBoomerang, setIsRecordingBoomerang] = useState(false);
  const [boomerangProgress, setBoomerangProgress] = useState(0);

  // Hidden native camera & gallery inputs
  const nativePhotoInputRef = useRef(null);
  const nativeVideoInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  // Wish step state
  const [wishTab, setWishTab] = useState('text'); // 'text' | 'voice'
  const [wishText, setWishText] = useState('');
  const [voiceData, setVoiceData] = useState(null); // { audioBlob, audioDuration, audioUrl }
  const [visibility, setVisibility] = useState('public'); // 'public' | 'private'
  const [isSending, setIsSending] = useState(false);
  const [captureNotice, setCaptureNotice] = useState('');

  // Reset modal fresh when opened
  useEffect(() => {
    if (isOpen) {
      setRemainingQuota(getRemainingMomentsCount());
      setStep('intro');
      setPhotoSlots([]);
      setRetakeSlotIndex(null);
      setVideoResult(null);
      setFramedPreview(null);
      setWishText('');
      setVoiceData(null);
      setWishTab('text');
      setVisibility('public');
      setCaptureNotice('');
      setCamError('');
    } else {
      stopCameraStream();
    }
  }, [isOpen]);

  // Start/stop webcam stream specifically for Boomerang mode
  useEffect(() => {
    if (isOpen && step === 'capture' && captureMode === 'boomerang') {
      startCameraStream(facingMode);
    } else {
      stopCameraStream();
    }
    return () => stopCameraStream();
  }, [isOpen, step, captureMode, facingMode]);

  // Re-render framed photo preview whenever photos/layout/theme/effect change on review/wish steps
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

  const startCameraStream = async (facing) => {
    stopCameraStream();
    setCamError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: facing, width: { ideal: 720 }, height: { ideal: 960 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = stream;
        await videoPreviewRef.current.play().catch(() => {});
      }
    } catch (err) {
      console.warn('Camera access error:', err);
      setCamError('Izinkan akses kamera di browser untuk merekam Boomerang.');
    }
  };

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  };

  if (!isOpen) return null;

  const requiredSlots = captureMode === 'photo' && layout === 'strip2' ? 2 : 1;
  const currentSlotIndex = retakeSlotIndex !== null ? retakeSlotIndex : photoSlots.length;
  const isQuotaEmpty = remainingQuota <= 0;
  const hasWish = wishTab === 'text' ? wishText.trim().length > 0 : Boolean(voiceData?.audioBlob);

  // Handlers
  const handleSelectLayout = (chosenLayout) => {
    if (isQuotaEmpty) {
      setCaptureNotice('Kuota 5 momen di perangkat ini sudah habis. Terima kasih sudah berbagi!');
      return;
    }
    setLayout(chosenLayout);
    setCaptureMode('photo');
    setPhotoSlots([]);
    setVideoResult(null);
    setRetakeSlotIndex(null);
    setCaptureNotice('');
    try {
      if (guestName.trim()) localStorage.setItem('hema_last_guest_name', guestName.trim());
    } catch {}
    setStep('capture');
  };

  const handleModeSwitch = (mode) => {
    setCaptureMode(mode);
    setCaptureNotice('');
    setCamError('');
    if (mode !== 'photo') {
      setRetakeSlotIndex(null);
    }
  };

  const handleIncomingImageFile = async (file) => {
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
      setCaptureMode('photo');
      setVideoResult(null);
    };
    reader.readAsDataURL(file);
  };

  const handleIncomingVideoFile = async (file) => {
    setCaptureNotice('');
    const duration = await getVideoDuration(file);
    if (duration > MAX_VIDEO_SECONDS) {
      setCaptureNotice(`Durasi video ${duration} detik. Maksimal 5 menit (300 detik).`);
      return;
    }
    if (file.size > WARN_VIDEO_BYTES) {
      const ok = window.confirm(
        `Ukuran video ini ${formatBytes(file.size)}. Tetap lanjutkan? Video akan otomatis di-upload bertahap & dilanjutkan jika sinyal terputus.`
      );
      if (!ok) return;
    }
    const previewUrl = URL.createObjectURL(file);
    setVideoResult({
      blob: file,
      previewUrl,
      thumbnailUrl: '',
      mimeType: file.type || 'video/mp4',
      duration,
      type: 'video',
    });
    setCaptureMode('video');
    setStep('review');
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (file.type.startsWith('video/')) {
      await handleIncomingVideoFile(file);
    } else if (file.type.startsWith('image/')) {
      await handleIncomingImageFile(file);
    }
  };

  const handleShutterClick = async () => {
    setCaptureNotice('');
    if (captureMode === 'photo') {
      nativePhotoInputRef.current?.click();
      return;
    }
    if (captureMode === 'video') {
      nativeVideoInputRef.current?.click();
      return;
    }
    // Boomerang
    if (isRecordingBoomerang) return;
    if (!videoPreviewRef.current) {
      setCamError('Kamera belum aktif.');
      return;
    }
    setIsRecordingBoomerang(true);
    setBoomerangProgress(0);
    try {
      const clip = await recordBoomerangClip({
        videoEl: videoPreviewRef.current,
        effect,
        mirror: facingMode === 'user',
        durationMs: 1500,
        fps: 14,
        onCaptureProgress: (pct) => setBoomerangProgress(pct),
      });
      setVideoResult({
        blob: clip.blob,
        previewUrl: clip.previewUrl,
        thumbnailUrl: clip.thumbnailUrl,
        mimeType: clip.mimeType,
        duration: 2,
        type: 'boomerang',
      });
      setStep('review');
    } catch (err) {
      console.error('Boomerang error:', err);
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
    setVideoResult(null);
    setFramedPreview(null);
    setRetakeSlotIndex(null);
    setWishText('');
    setVoiceData(null);
    setStep('capture');
  };

  const handleSubmitMoment = async () => {
    if (!hasWish || isSending) return;
    setIsSending(true);
    try {
      const isPhoto = captureMode === 'photo';
      const finalName = guestName.trim() || 'Anonim';
      const momentType = isPhoto ? 'photo' : (videoResult?.type || 'video');

      let finalFramed = framedPreview;
      if (isPhoto && !finalFramed && photoSlots.length > 0) {
        finalFramed = await renderFramedPhoto({
          photos: photoSlots,
          layout,
          theme: frameTheme,
          effect,
          coupleTitle,
          weddingDate,
        });
      }

      const payload = {
        uploaderName: finalName,
        uploaderRole: 'guest',
        category: momentType === 'boomerang' ? 'Boomerang' : (momentType === 'video' ? 'Video Momen' : 'Photobooth'),
        type: momentType,
        layout: isPhoto ? layout : 'single',
        frameTheme: isPhoto ? frameTheme : 'none',
        filterEffect: effect,
        visibility,
        deviceId: getDeviceId(),
        caption: wishTab === 'text' ? wishText.trim() : '',
        audioBlob: wishTab === 'voice' ? voiceData?.audioBlob || null : null,
        audioUrl: wishTab === 'voice' ? voiceData?.audioUrl || null : null,
        audioDuration: wishTab === 'voice' ? Number(voiceData?.audioDuration || 0) : 0,
        previewUrl: isPhoto ? finalFramed.dataUrl : videoResult.previewUrl,
        thumbnailUrl: isPhoto ? '' : (videoResult.thumbnailUrl || ''),
        fileBlob: isPhoto ? finalFramed.blob : videoResult.blob,
        fileSize: isPhoto ? (finalFramed.blob?.size || 0) : (videoResult.blob?.size || 0),
        mimeType: isPhoto ? 'image/jpeg' : (videoResult.mimeType || 'video/mp4'),
        timestamp: new Date().toISOString(),
        likes: 0,
        synced: false,
      };

      const saved = await saveMoment(payload);
      const left = incrementUsedMomentsCount();
      setRemainingQuota(left);
      if (onMomentSaved) onMomentSaved(saved);

      onClose();

      // Trigger immediate upload / auto-resume in background
      if (syncService.isOnline) {
        syncService.syncAll();
      }
    } catch (err) {
      console.error('Submit moment error:', err);
      alert('Gagal menyimpan momen: ' + (err.message || 'Memori perangkat mungkin penuh.'));
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#090C14]/98 backdrop-blur-xl text-white flex flex-col h-[100dvh] w-full overflow-hidden">
      {/* Hidden native camera & gallery inputs */}
      <input
        ref={nativePhotoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={nativeVideoInputRef}
        type="file"
        accept="video/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept={captureMode === 'video' ? 'video/*' : 'image/*,video/*'}
        onChange={handleFileChange}
        className="hidden"
      />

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

            {/* Name input */}
            <div className="relative">
              <input
                type="text"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="Nama kamu..."
                className="w-full bg-[#211F1C] border border-gold-500/70 focus:border-gold-400 rounded-2xl px-4 py-3.5 pr-10 text-sm text-white placeholder-white/40 focus:outline-none transition"
              />
              {guestName && (
                <button
                  type="button"
                  onClick={() => setGuestName('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-white/50 hover:text-white p-1"
                  aria-label="Hapus nama"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {captureNotice && (
              <div className="p-2.5 bg-amber-500/15 border border-amber-500/30 rounded-xl text-[11px] text-amber-200 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{captureNotice}</span>
              </div>
            )}

            {/* Layout Selector */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs text-white/60 font-medium">Pilih layout</span>
                <span className="text-[11px] text-gold-400 font-semibold">
                  {remainingQuota} momen tersisa
                </span>
              </div>

              <div className="grid grid-cols-2 gap-3">
                {/* Polaroid Card */}
                <button
                  type="button"
                  onClick={() => handleSelectLayout('polaroid')}
                  className="group bg-[#24221F] hover:bg-[#2C2925] border border-white/10 hover:border-gold-500/70 rounded-2xl p-4 flex flex-col items-center gap-3 transition active:scale-95"
                >
                  <div className="w-14 h-20 bg-white rounded-sm p-1.5 pb-4 shadow-md flex flex-col">
                    <div className="flex-1 bg-slate-200 rounded-[2px] flex items-center justify-center">
                      <Camera className="w-5 h-5 text-slate-500" />
                    </div>
                  </div>
                  <span className="text-xs font-bold text-white">Polaroid</span>
                </button>

                {/* 2 Strip Card */}
                <button
                  type="button"
                  onClick={() => handleSelectLayout('strip2')}
                  className="group bg-[#24221F] hover:bg-[#2C2925] border border-white/10 hover:border-gold-500/70 rounded-2xl p-4 flex flex-col items-center gap-3 transition active:scale-95"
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

      {/* ========== STEP 2: CAPTURE (FOTO / BOOMERANG / VIDEO) - GAMBAR 3 ========== */}
      {step === 'capture' && (
        <div className="flex-1 flex flex-col justify-between p-4 pb-6 max-w-md w-full mx-auto">
          {/* Top Bar */}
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
              {remainingQuota} foto tersisa
            </span>

            <div className="w-10" />
          </div>

          {/* Center Viewport */}
          <div className="flex-1 flex flex-col items-center justify-center my-4 min-h-0">
            <div className="relative w-full max-w-[340px] aspect-[3/4] max-h-[58dvh] rounded-3xl overflow-hidden bg-[#141720] border border-white/15 shadow-2xl flex items-center justify-center">
              {captureMode === 'boomerang' ? (
                camError ? (
                  <div className="p-6 text-center space-y-2">
                    <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
                    <p className="text-xs text-white/75">{camError}</p>
                    <button
                      type="button"
                      onClick={() => startCameraStream(facingMode)}
                      className="mt-2 px-4 py-1.5 rounded-full bg-gold-500 text-navy-950 text-xs font-bold"
                    >
                      Coba Lagi
                    </button>
                  </div>
                ) : (
                  <>
                    <video
                      ref={videoPreviewRef}
                      playsInline
                      muted
                      className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
                      style={{ filter: getEffectCss(effect) }}
                    />
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-sm text-[10px] font-bold tracking-wider uppercase flex items-center gap-1.5">
                      <Repeat className="w-3 h-3 text-gold-400" />
                      <span>Boomerang</span>
                    </span>
                    {isRecordingBoomerang && (
                      <div className="absolute inset-x-4 bottom-4 space-y-1.5">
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
                  </>
                )
              ) : captureMode === 'video' ? (
                <button
                  type="button"
                  onClick={() => nativeVideoInputRef.current?.click()}
                  className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-3 hover:bg-white/5 transition"
                >
                  <div className="w-16 h-16 rounded-full bg-gold-500/15 border border-gold-400/50 flex items-center justify-center">
                    <Video className="w-8 h-8 text-gold-400" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-white">Rekam Video dengan Kamera HP</p>
                    <p className="text-xs text-white/55">
                      Durasi maksimal <strong className="text-gold-300">5 menit</strong>.
                      <br />
                      Video besar otomatis di-upload bertahap & aman saat sinyal putus.
                    </p>
                  </div>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => nativePhotoInputRef.current?.click()}
                  className="w-full h-full flex flex-col items-center justify-center p-6 text-center gap-3 hover:bg-white/5 transition"
                >
                  <div className="w-16 h-16 rounded-full bg-white/10 border border-white/20 flex items-center justify-center">
                    <Camera className="w-8 h-8 text-gold-400" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-bold text-white">
                      {retakeSlotIndex !== null
                        ? `Ambil Ulang Foto ${retakeSlotIndex + 1}`
                        : `Ambil Foto ${currentSlotIndex + 1} / ${requiredSlots}`}
                    </p>
                    <p className="text-xs text-white/55">
                      Ketuk di sini atau tombol shutter untuk membuka kamera bawaan HP.
                    </p>
                  </div>
                  {photoSlots.length > 0 && (
                    <div className="flex items-center gap-2 pt-2">
                      {photoSlots.map((p, idx) => (
                        <img
                          key={idx}
                          src={p}
                          alt={`Slot ${idx + 1}`}
                          className="w-12 h-16 object-cover rounded-lg border border-gold-400/70"
                        />
                      ))}
                    </div>
                  )}
                </button>
              )}
            </div>

            {captureNotice && (
              <div className="mt-3 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-[11px] text-amber-200 max-w-[340px] text-center">
                {captureNotice}
              </div>
            )}
          </div>

          {/* Controls Area */}
          <div className="space-y-3">
            {/* Compact 4 Effects row (only for Foto & Boomerang) */}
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

            {/* Mode Selector (Foto | Boomerang | Video) — replaces old filter pill bar */}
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
              {/* Gallery Upload */}
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center transition active:scale-95"
                title="Pilih dari Galeri"
              >
                <ImageIcon className="w-5 h-5 text-gold-300" />
              </button>

              {/* Main Shutter */}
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
                  className={`w-full h-full rounded-full flex items-center justify-center ${
                    captureMode === 'video'
                      ? 'bg-rose-500'
                      : captureMode === 'boomerang'
                      ? 'bg-gold-400'
                      : 'bg-white'
                  }`}
                >
                  {isRecordingBoomerang && <Loader2 className="w-6 h-6 text-navy-950 animate-spin" />}
                </div>
              </button>

              {/* Flip camera (Boomerang) or Layout indicator */}
              {captureMode === 'boomerang' ? (
                <button
                  type="button"
                  onClick={() => setFacingMode((f) => (f === 'user' ? 'environment' : 'user'))}
                  className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 flex items-center justify-center transition active:scale-95"
                  title="Ganti Kamera"
                >
                  <RefreshCw className="w-5 h-5 text-white/90" />
                </button>
              ) : (
                <div className="w-12 h-12 rounded-full bg-white/5 border border-white/10 flex flex-col items-center justify-center text-[10px] text-white/60 font-mono">
                  {captureMode === 'video' ? '≤5m' : `${Math.min(photoSlots.length, requiredSlots)}/${requiredSlots}`}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========== STEP 3: REVIEW FOTO & BINGKAI PHOTOBOOTH - GAMBAR 4 ========== */}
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

            {captureMode === 'photo' ? (
              <>
                <div className="flex items-center justify-between gap-3">
                  {/* Photobooth Frame Preview */}
                  <div
                    className={`flex-1 rounded-xl p-2.5 shadow-xl border transition-colors ${
                      frameTheme === 'white'
                        ? 'bg-white border-slate-200 text-[#0A192F]'
                        : 'bg-[#090C14] border-gold-500/25 text-white'
                    }`}
                  >
                    <div className={`space-y-2 ${layout === 'strip2' ? '' : ''}`}>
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
                          {/* Retake button per slot */}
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

                    {/* Frame Footer: Couple Names & Date */}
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

                  {/* Theme & Effect Sidebar */}
                  <div className="w-24 shrink-0 space-y-2.5">
                    <p className="text-[11px] font-semibold text-white/70 text-center">Pilih Bingkai</p>

                    <button
                      type="button"
                      onClick={() => setFrameTheme('white')}
                      className={`relative w-full p-2.5 rounded-2xl border flex flex-col items-center gap-1.5 transition ${
                        frameTheme === 'white'
                          ? 'bg-gold-500/15 border-gold-400'
                          : 'bg-white/5 border-white/10 hover:bg-white/10'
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
                        frameTheme === 'dark'
                          ? 'bg-gold-500/15 border-gold-400'
                          : 'bg-white/5 border-white/10 hover:bg-white/10'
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
                  </div>
                </div>

                <p className="text-[11px] text-center text-white/60 flex items-center justify-center gap-1.5">
                  <RotateCcw className="w-3.5 h-3.5 text-gold-400" />
                  <span>Ketuk ikon ulang pada foto untuk mengulang</span>
                </p>
              </>
            ) : (
              <div className="space-y-3">
                <div className="relative aspect-[3/4] max-h-[50dvh] w-full rounded-2xl overflow-hidden bg-black border border-white/15">
                  <video
                    src={videoResult?.previewUrl}
                    controls={captureMode === 'video'}
                    autoPlay
                    loop={captureMode === 'boomerang'}
                    muted={captureMode === 'boomerang'}
                    playsInline
                    className="w-full h-full object-contain"
                  />
                </div>
                <div className="flex items-center justify-between text-[11px] text-white/60 px-1">
                  <span>
                    {captureMode === 'boomerang'
                      ? 'Loop Boomerang siap'
                      : `Durasi: ${videoResult?.duration || 0}s • ${formatBytes(videoResult?.blob?.size || 0)}`}
                  </span>
                  <button
                    type="button"
                    onClick={handleResetAll}
                    className="text-gold-400 font-semibold flex items-center gap-1"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Ulangi</span>
                  </button>
                </div>
              </div>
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

      {/* ========== STEP 4: KIRIM UCAPAN (TEKS / VOICE + PUBLIK / PRIVAT) - GAMBAR 5 ========== */}
      {step === 'wish' && (
        <div className="flex-1 flex flex-col justify-between p-4 pb-6 max-w-md w-full mx-auto overflow-y-auto">
          <div className="space-y-4">
            <h3 className="font-serif font-bold text-xl text-center text-white pt-1">
              Kirim Ucapan
            </h3>

            {/* Result Preview */}
            <div className="flex justify-center">
              {captureMode === 'photo' && framedPreview?.dataUrl ? (
                <img
                  src={framedPreview.dataUrl}
                  alt="Hasil Bingkai"
                  className="max-h-[34dvh] w-auto rounded-xl shadow-2xl border border-white/15 object-contain"
                />
              ) : (
                <video
                  src={videoResult?.previewUrl}
                  autoPlay
                  loop={captureMode === 'boomerang'}
                  muted={captureMode === 'boomerang'}
                  controls={captureMode === 'video'}
                  playsInline
                  className="max-h-[34dvh] w-auto rounded-xl shadow-2xl border border-white/15 bg-black"
                />
              )}
            </div>

            {/* Segmented Toggle: Tulis Teks | Rekam Suara */}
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

            {/* Wish Input */}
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

          {/* Privacy Toggle + Bottom Actions */}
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
                    <span>Mengirim...</span>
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
