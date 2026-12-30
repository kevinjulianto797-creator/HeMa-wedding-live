import React, { useState, useEffect, useRef } from 'react';
import {
  Camera,
  Share2,
  RefreshCw,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Heart,
  Lock,
  Image as ImageIcon,
  Download,
  X,
  ArrowLeft,
  Sparkles,
  Play,
  Repeat,
  Clock,
  Volume2,
  Layers,
  Copy,
  Check,
  MessageCircle,
  AlertCircle,
  Loader2,
  Trash2,
} from 'lucide-react';
import { CaptureFlowModal } from '../components/CaptureFlowModal';
import { AudioPlayer } from '../components/AudioPlayer';
import { MomentMedia } from '../components/MomentMedia';
import {
  getWeddingSettings,
  getCleanCoupleUrl,
  getWhatsAppShareText,
} from '../services/weddingSettings';
import { getAllMoments, updateMomentLikes, deleteMomentById } from '../services/db';
import {
  getDeviceId,
  getLikedMomentIds,
  toggleLocalLikedMoment,
} from '../services/deviceId';
import { syncService } from '../services/syncService';
import { syncMomentLikeToGoogle } from '../services/googleSync';

const isGoogleDriveUrl = (url) =>
  typeof url === 'string' &&
  (url.includes('drive.google.com') || url.includes('docs.google.com') || url.includes('googleusercontent.com'));

export function LandingGallery({ setActivePage }) {
  const [settings, setSettings] = useState(getWeddingSettings());
  const [moments, setMoments] = useState([]);
  const [sortBy, setSortBy] = useState('latest');
  const [isCaptureOpen, setIsCaptureOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [likedIds, setLikedIds] = useState(() => getLikedMomentIds());
  const [lightboxMoment, setLightboxMoment] = useState(null);
  const [shareItem, setShareItem] = useState(null); // opens Share Sheet (with Download!)
  const [copiedLink, setCopiedLink] = useState(false);
  const [uploadProgressMap, setUploadProgressMap] = useState({});
  const [scrollY, setScrollY] = useState(0);

  useEffect(() => {
    let rafId = null;
    const onScroll = () => {
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        setScrollY(Math.min(window.scrollY || 0, 700));
        rafId = null;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const smoothScrollTo = (targetY, duration = 650) => {
    const startY = window.scrollY || window.pageYOffset;
    const distance = targetY - startY;
    const startTime = performance.now();
    const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

    const step = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / duration);
      window.scrollTo(0, startY + distance * easeInOutCubic(progress));
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
  const [isRetryingUpload, setIsRetryingUpload] = useState(false);
  const [isSyncingGlobal, setIsSyncingGlobal] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [toast, setToast] = useState(null); // { type: 'success' | 'error', message }

  const galleryRef = useRef(null);
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef(null);
  const touchStartXRef = useRef(null);
  const myDeviceId = getDeviceId();

  useEffect(() => {
    loadMoments();

    const handleSettingsUpdate = (e) => {
      setSettings(e.detail || getWeddingSettings());
    };
    const handleSyncComplete = () => loadMoments();
    const handleProgress = (e) => {
      const { momentId, progress, status, error } = e.detail || {};
      if (!momentId) return;
      setUploadProgressMap((prev) => {
        if (status === 'synced') {
          const next = { ...prev };
          delete next[momentId];
          return next;
        }
        return { ...prev, [momentId]: { progress: progress || 0, status, error: error || '' } };
      });
    };
    const handleToast = (e) => {
      const { type, message } = e.detail || {};
      if (!message) return;
      setToast({ type: type || 'success', message });
      setTimeout(() => setToast(null), 4000);
    };

    const unsubscribe = syncService.subscribe((status) => {
      setIsOnline(status.isOnline);
      setIsSyncingGlobal(status.isSyncing);
    });

    window.addEventListener('wedding-settings-updated', handleSettingsUpdate);
    window.addEventListener('wedding-sync-completed', handleSyncComplete);
    window.addEventListener('wedding-upload-progress', handleProgress);
    window.addEventListener('wedding-upload-toast', handleToast);

    return () => {
      unsubscribe();
      window.removeEventListener('wedding-settings-updated', handleSettingsUpdate);
      window.removeEventListener('wedding-sync-completed', handleSyncComplete);
      window.removeEventListener('wedding-upload-progress', handleProgress);
      window.removeEventListener('wedding-upload-toast', handleToast);
    };
  }, []);

  // Live elapsed timer while actively uploading
  useEffect(() => {
    if (!isSyncingGlobal) {
      setElapsedSeconds(0);
      return;
    }
    setElapsedSeconds(0);
    const id = setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => clearInterval(id);
  }, [isSyncingGlobal]);

  const handleRetryUploads = async () => {
    setIsRetryingUpload(true);
    try {
      await syncService.syncAll({ force: true });
      await loadMoments();
    } finally {
      setIsRetryingUpload(false);
    }
  };

  const handleDeleteMoment = async (item, e) => {
    if (e) e.stopPropagation();
    const ok = window.confirm(`Hapus momen dari "${item.uploaderName}"?`);
    if (!ok) return;
    await deleteMomentById(item.id);
    if (lightboxMoment && lightboxMoment.id === item.id) {
      setLightboxMoment(null);
    }
    setUploadProgressMap((prev) => {
      const next = { ...prev };
      delete next[item.id];
      return next;
    });
    await loadMoments();
  };

  const loadMoments = async () => {
    try {
      const all = await getAllMoments();
      setMoments(all || []);
    } catch (e) {
      console.error('Error loading moments:', e);
    }
  };

  const visibleMoments = moments
    .filter((m) => m.visibility !== 'private' || m.deviceId === myDeviceId)
    .sort((a, b) => {
      if (sortBy === 'popular') return (b.likes || 0) - (a.likes || 0);
      return new Date(b.timestamp) - new Date(a.timestamp);
    });

  const publicCount = moments.filter((m) => m.visibility !== 'private').length;
  const totalVisibleCount = visibleMoments.length;
  const uniqueGuestsCount = new Set(
    visibleMoments.map((m) => (m.uploaderName || 'Anonim').trim().toLowerCase())
  ).size;

  const pendingMoments = moments.filter((m) => m.synced === false);
  const errorMoments = pendingMoments.filter(
    (m) => uploadProgressMap[m.id]?.status === 'error' || m.uploadStatus === 'error'
  );
  const uploadingMoments = pendingMoments.filter(
    (m) => !errorMoments.find((e) => e.id === m.id)
  );

  const coupleTitle = settings.coupleTitle || `${settings.groomName || 'Cecep'} & ${settings.brideName || 'Memey'}`;
  const groom = settings.groomName || 'Cecep';
  const bride = settings.brideName || 'Memey';
  const heroBg = settings.heroBgUrl || '/default-hero-bg.jpg';
  const hashtag = settings.hashtag || `#${groom.replace(/\s+/g, '')}${bride.replace(/\s+/g, '')}Wedding`;
  const eventStatus = settings.eventStatus || 'Acara sedang berlangsung!';

  const handleTitleTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    if (tapCountRef.current >= 5) {
      tapCountRef.current = 0;
      setActivePage('admin');
      return;
    }
    tapTimerRef.current = setTimeout(() => {
      tapCountRef.current = 0;
    }, 2200);
  };

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await syncService.syncAll();
      await loadMoments();
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  const handleShareEvent = async () => {
    const shareText = getWhatsAppShareText(settings);
    if (navigator.share) {
      try {
        await navigator.share({ title: coupleTitle, text: shareText });
        return;
      } catch {}
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(shareText)}`, '_blank');
  };

  const handleToggleLike = async (item, e) => {
    if (e) e.stopPropagation();
    const isNowLiked = toggleLocalLikedMoment(item.id);
    const delta = isNowLiked ? 1 : -1;
    setLikedIds(getLikedMomentIds());

    await updateMomentLikes(item.id, delta);
    setMoments((prev) =>
      prev.map((m) =>
        m.id === item.id ? { ...m, likes: Math.max(0, Number(m.likes || 0) + delta) } : m
      )
    );
    if (lightboxMoment && lightboxMoment.id === item.id) {
      setLightboxMoment((prev) =>
        prev ? { ...prev, likes: Math.max(0, Number(prev.likes || 0) + delta) } : prev
      );
    }
    syncMomentLikeToGoogle(item.momentId || item.id, delta);
  };

  const handleDownloadMoment = (item) => {
    if (!item) return;
    const ext = item.type === 'photo' ? 'jpg' : (item.mimeType?.includes('webm') ? 'webm' : 'mp4');
    const fileName = `Momen_${(item.uploaderName || 'Wedding').replace(/\s+/g, '_')}.${ext}`;

    if (item.fileBlob instanceof Blob) {
      const url = URL.createObjectURL(item.fileBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }

    if (isGoogleDriveUrl(item.previewUrl) && item.driveFileId) {
      window.open(`https://drive.google.com/uc?export=download&id=${item.driveFileId}`, '_blank');
      return;
    }

    if (item.previewUrl) {
      const a = document.createElement('a');
      a.href = item.previewUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  const handleNativeShareMoment = async (item) => {
    const shareUrl = getCleanCoupleUrl(settings);
    const caption = item.caption
      ? `"${item.caption}" — ${item.uploaderName}\n${coupleTitle}`
      : `Momen dari ${item.uploaderName} di pernikahan ${coupleTitle}`;

    try {
      if (navigator.share) {
        if (item.fileBlob instanceof Blob && navigator.canShare) {
          const ext = item.type === 'photo' ? 'jpg' : (item.mimeType?.includes('webm') ? 'webm' : 'mp4');
          const file = new File([item.fileBlob], `Momen_${(item.uploaderName || 'Wedding').replace(/\s+/g, '_')}.${ext}`, {
            type: item.fileBlob.type || (item.type === 'photo' ? 'image/jpeg' : 'video/mp4'),
          });
          if (navigator.canShare({ files: [file] })) {
            await navigator.share({ title: coupleTitle, text: caption, files: [file] });
            return;
          }
        }
        await navigator.share({ title: coupleTitle, text: caption, url: shareUrl });
        return;
      }
    } catch {}
    window.open(`https://wa.me/?text=${encodeURIComponent(`${caption}\n${shareUrl}`)}`, '_blank');
  };

  const currentIndex = lightboxMoment
    ? visibleMoments.findIndex((m) => m.id === lightboxMoment.id)
    : -1;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < visibleMoments.length - 1;

  const showPrev = () => hasPrev && setLightboxMoment(visibleMoments[currentIndex - 1]);
  const showNext = () => hasNext && setLightboxMoment(visibleMoments[currentIndex + 1]);

  return (
    <div className="min-h-screen bg-[#090C14] text-white font-sans scroll-smooth touch-pan-y">
      {/* ========== HERO SECTION ========== */}
      <section className="relative w-full min-h-[100dvh] flex flex-col justify-between overflow-hidden">
        <img
          src={heroBg}
          referrerPolicy="no-referrer"
          alt={coupleTitle}
          className="absolute inset-0 w-full h-full object-cover object-top transform-gpu will-change-transform"
          style={{
            transform: `translate3d(0, ${scrollY * 0.25}px, 0) scale(${1 + scrollY * 0.00018})`,
          }}
          onError={(e) => {
            if (e.currentTarget.src !== window.location.origin + '/default-hero-bg.jpg') {
              e.currentTarget.src = '/default-hero-bg.jpg';
            }
          }}
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/35 to-[#090C14]" />

        <div className="relative z-10 flex items-center justify-between px-4 pt-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/65 border border-white/15 backdrop-blur-md flex items-center justify-center transition"
              aria-label="Beranda"
            >
              <ArrowLeft className="w-4 h-4 text-white" />
            </button>
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/45 border border-white/15 backdrop-blur-md text-[11px] font-extrabold tracking-wider uppercase">
              <span className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
              <span>{isOnline ? 'LIVE' : 'OFFLINE'}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleRefresh}
            className="w-10 h-10 rounded-full bg-black/45 hover:bg-black/65 border border-white/15 backdrop-blur-md flex items-center justify-center transition"
            aria-label="Muat ulang galeri"
            title="Sinkron ulang"
          >
            <RefreshCw className={`w-4 h-4 text-white ${isRefreshing ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div
          className="relative z-10 flex flex-col items-center text-center px-6 my-auto pt-8 select-none transform-gpu will-change-transform"
          style={{
            transform: `translate3d(0, ${scrollY * 0.14}px, 0)`,
            opacity: Math.max(0.2, 1 - scrollY / 560),
          }}
        >
          <div
            onClick={handleTitleTap}
            className="cursor-pointer leading-[0.88] drop-shadow-[0_4px_20px_rgba(0,0,0,0.75)]"
            title="Ketuk 5x untuk Admin"
          >
            <span className="font-script text-6xl sm:text-7xl text-white block">{groom}</span>
            <span className="font-serif italic text-2xl sm:text-3xl text-gold-300 block my-1">&amp;</span>
            <span className="font-script text-6xl sm:text-7xl text-white block">{bride}</span>
          </div>

          <p className="text-sm sm:text-base text-white/90 font-medium mt-4 drop-shadow">
            {settings.venueName || 'Grand Ballroom Hotel Mulia'}
          </p>
          <p className="text-xs sm:text-sm text-white/80 font-semibold tracking-wide mt-1 drop-shadow">
            {hashtag}
          </p>

          <div className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-900/75 border border-emerald-400/35 backdrop-blur-md text-xs font-semibold text-emerald-200 shadow-lg">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>{eventStatus}</span>
          </div>
        </div>

        <div className="relative z-10 flex flex-col items-center gap-5 pb-6 px-4">
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleShareEvent}
              className="w-12 h-12 rounded-full bg-black/55 hover:bg-black/75 border border-gold-500/60 text-gold-400 backdrop-blur-md flex items-center justify-center transition active:scale-95 shadow-xl"
              aria-label="Bagikan link"
            >
              <Share2 className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setIsCaptureOpen(true)}
              className="px-6 py-3 rounded-full bg-black/60 hover:bg-gold-500 hover:text-navy-950 border border-gold-500/70 text-white backdrop-blur-md text-sm font-bold flex items-center gap-2.5 transition active:scale-95 shadow-xl"
            >
              <Camera className="w-5 h-5 text-gold-400" />
              <span>Kirim Pesan &amp; Foto</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              const target = galleryRef.current
                ? galleryRef.current.getBoundingClientRect().top + window.scrollY - 8
                : window.innerHeight;
              smoothScrollTo(target, 700);
            }}
            className="text-white/70 hover:text-white animate-bounce p-1 transition"
            aria-label="Lihat galeri"
          >
            <ChevronDown className="w-6 h-6" />
          </button>
        </div>
      </section>

      {/* ========== GALLERY SECTION ========== */}
      <section ref={galleryRef} className="max-w-lg mx-auto px-4 pt-4 pb-16 space-y-5">
        {/* Status Toast */}
        {toast && (
          <div
            className={`fixed top-4 left-1/2 -translate-x-1/2 z-[70] max-w-sm w-[92vw] px-4 py-3 rounded-2xl border shadow-2xl backdrop-blur-md text-xs font-semibold flex items-center gap-2 ${
              toast.type === 'success'
                ? 'bg-emerald-950/95 border-emerald-400/50 text-emerald-200'
                : 'bg-rose-950/95 border-rose-400/50 text-rose-200'
            }`}
          >
            {toast.type === 'success' ? (
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            )}
            <span className="flex-1">{toast.message}</span>
            <button type="button" onClick={() => setToast(null)} className="opacity-70 hover:opacity-100">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Upload Failed Banner (clear reason + Retry + Delete!) */}
        {errorMoments.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-rose-500/12 border border-rose-500/40 space-y-2.5">
            <div className="flex items-start justify-between gap-2 text-xs">
              <span className="flex items-center gap-2 font-bold text-rose-200">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>Gagal mengirim {errorMoments.length} momen</span>
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={isRetryingUpload || isSyncingGlobal}
                  onClick={handleRetryUploads}
                  className="px-2.5 py-1 rounded-lg bg-gold-500 hover:bg-gold-400 disabled:opacity-50 text-navy-950 text-[11px] font-bold flex items-center gap-1 transition"
                >
                  {(isRetryingUpload || isSyncingGlobal) ? (
                    <>
                      <Loader2 className="w-3 h-3 animate-spin" />
                      <span>Mengirim...</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className="w-3 h-3" />
                      <span>Coba Lagi</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteMoment(errorMoments[0])}
                  className="p-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/40 text-rose-200 border border-rose-400/30 transition"
                  title="Hapus momen yang gagal"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <p className="text-[11px] text-rose-200/85 leading-relaxed">
              {uploadProgressMap[errorMoments[0].id]?.error || errorMoments[0].uploadError || 'Periksa koneksi internet atau pengaturan URL Apps Script di menu Admin.'}
            </p>
          </div>
        )}

        {/* Active Uploading / Pending Queue Banner (animated bar + elapsed timer + Delete!) */}
        {uploadingMoments.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-amber-500/12 border border-amber-500/35 space-y-2.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="flex items-center gap-2 font-semibold text-amber-200 min-w-0">
                {isOnline && (isSyncingGlobal || isRetryingUpload) ? (
                  <Loader2 className="w-4 h-4 text-gold-400 animate-spin shrink-0" />
                ) : (
                  <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <span className="truncate">
                  {!isOnline
                    ? `${uploadingMoments.length} momen menunggu sinyal`
                    : (isSyncingGlobal || isRetryingUpload)
                    ? `Mengirim ${uploadingMoments.length} momen... (${elapsedSeconds}d / 35d)`
                    : `${uploadingMoments.length} momen dalam antrean`}
                </span>
              </span>

              <div className="flex items-center gap-1.5 shrink-0">
                {isOnline && (
                  <button
                    type="button"
                    disabled={isRetryingUpload}
                    onClick={handleRetryUploads}
                    className="px-2.5 py-1 rounded-lg bg-gold-500 hover:bg-gold-400 disabled:opacity-60 text-navy-950 text-[11px] font-bold flex items-center gap-1 transition"
                  >
                    <RefreshCw className={`w-3 h-3 ${(isRetryingUpload || isSyncingGlobal) ? 'animate-spin' : ''}`} />
                    <span>{(isRetryingUpload || isSyncingGlobal) ? 'Kirim...' : 'Coba Lagi'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => handleDeleteMoment(uploadingMoments[0])}
                  className="p-1.5 rounded-lg bg-white/10 hover:bg-rose-500/40 text-amber-100 hover:text-white border border-white/15 transition"
                  title="Batalkan & hapus momen ini"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {isOnline && (isSyncingGlobal || isRetryingUpload) && (
              <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gold-400 transition-all duration-500"
                  style={{
                    width: `${Math.min(
                      95,
                      Math.max(
                        uploadProgressMap[uploadingMoments[0].id]?.progress || 0,
                        Math.round((elapsedSeconds / 35) * 100) + 12
                      )
                    )}%`,
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* Stats & Filter Pill */}
        <div className="bg-[#141720] border border-white/10 rounded-3xl px-4 py-3 flex items-center justify-between shadow-lg">
          <div className="flex-1 text-center">
            <p className="font-serif italic text-xl font-bold text-white leading-none">
              {String(totalVisibleCount).padStart(2, '0')}
            </p>
            <p className="text-[11px] text-white/55 mt-1">Momen</p>
          </div>
          <div className="w-px h-8 bg-white/10" />
          <div className="flex-1 text-center">
            <p className="font-serif italic text-xl font-bold text-white leading-none">
              {String(uniqueGuestsCount).padStart(2, '0')}
            </p>
            <p className="text-[11px] text-white/55 mt-1">Tamu</p>
          </div>
          <div className="w-px h-8 bg-white/10" />
          <button
            type="button"
            onClick={() => setSortBy((s) => (s === 'latest' ? 'popular' : 'latest'))}
            className="flex-1 flex flex-col items-center justify-center hover:opacity-80 transition"
          >
            <Sparkles className="w-5 h-5 text-gold-400" />
            <span className="text-[11px] text-white/75 mt-1 font-medium">
              {sortBy === 'latest' ? 'Terbaru ›' : 'Populer ›'}
            </span>
          </button>
        </div>

        {/* Empty State */}
        {visibleMoments.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <ImageIcon className="w-10 h-10 text-white/25 mx-auto stroke-[1.5]" />
            <p className="text-xs sm:text-sm text-white/45">
              Belum ada foto tersimpan. Yuk, abadikan foto pertama!
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {visibleMoments.map((item) => {
              const isMine = item.deviceId && item.deviceId === myDeviceId;
              const isPrivate = item.visibility === 'private';
              const isLiked = likedIds.has(item.id);
              const isVideoItem = item.type === 'video';

              return (
                <div
                  key={item.id}
                  onClick={() => setLightboxMoment(item)}
                  className="group relative rounded-2xl overflow-hidden bg-[#141720] border border-white/10 cursor-pointer shadow-lg aspect-[3/4.6] flex flex-col justify-end"
                >
                  <MomentMedia
                    item={item}
                    mode="card"
                    className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition duration-500"
                  />

                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-black/25 pointer-events-none" />

                  {/* Top Badges */}
                  <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between">
                    <span className="px-2 py-1 rounded-full bg-black/55 border border-white/15 backdrop-blur-sm text-[10px] font-bold text-white flex items-center gap-1">
                      {item.type === 'boomerang' ? (
                        <Repeat className="w-3 h-3 text-gold-400" />
                      ) : isVideoItem ? (
                        <Play className="w-3 h-3 text-gold-400 fill-gold-400" />
                      ) : item.layout === 'strip2' ? (
                        <Layers className="w-3 h-3 text-white" />
                      ) : (
                        <ImageIcon className="w-3 h-3 text-white" />
                      )}
                      {item.type === 'boomerang' ? 'Loop' : isVideoItem ? 'Video' : item.layout === 'strip2' ? '2' : '1'}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => handleToggleLike(item, e)}
                      className="flex items-center gap-1 px-2 py-1 rounded-full bg-black/55 border border-white/15 backdrop-blur-sm transition active:scale-90"
                    >
                      <Heart className={`w-3.5 h-3.5 ${isLiked ? 'text-rose-500 fill-rose-500' : 'text-white'}`} />
                      {(item.likes || 0) > 0 && (
                        <span className="text-[10px] font-bold text-white">{item.likes}</span>
                      )}
                    </button>
                  </div>

                  {/* Bottom Info + SHARE icon (replaces Download icon!) */}
                  <div className="relative z-10 p-2.5 flex items-end justify-between gap-1.5">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-xs font-bold text-white truncate">
                        {item.uploaderName}
                        {isMine && <span className="text-gold-400 font-semibold ml-1 text-[10px]">(Kamu)</span>}
                      </p>

                      {isPrivate && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-gold-500/20 border border-gold-400/50 text-gold-300 text-[9px] font-bold">
                          <Lock className="w-2.5 h-2.5" />
                          <span>Privat</span>
                        </span>
                      )}

                      {item.audioUrl || item.audioBlob ? (
                        <p className="text-[10px] text-gold-300 flex items-center gap-1 truncate">
                          <Volume2 className="w-3 h-3 shrink-0" />
                          <span>Ucapan suara</span>
                        </p>
                      ) : item.caption ? (
                        <p className="text-[10px] text-white/80 italic line-clamp-1">
                          &ldquo;{item.caption}&rdquo;
                        </p>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShareItem(item);
                      }}
                      className="w-8 h-8 rounded-full bg-white/15 hover:bg-gold-500 hover:text-navy-950 border border-white/20 flex items-center justify-center shrink-0 transition"
                      title="Bagikan / Unduh Momen"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <p className="text-[10px] text-center text-white/25 pt-6">
          {publicCount} momen publik • Ditenagai HeMa Wedding Live
        </p>
      </section>

      {/* Capture Flow Modal */}
      <CaptureFlowModal
        isOpen={isCaptureOpen}
        onClose={() => setIsCaptureOpen(false)}
        settings={settings}
        onMomentSaved={() => {
          loadMoments();
          setTimeout(() => galleryRef.current?.scrollIntoView({ behavior: 'smooth' }), 200);
        }}
      />

      {/* Fullscreen Lightbox */}
      {lightboxMoment && (
        <div
          className="fixed inset-0 z-50 bg-black/95 backdrop-blur-xl flex flex-col justify-between p-3 sm:p-6 h-[100dvh]"
          onTouchStart={(e) => { touchStartXRef.current = e.touches[0].clientX; }}
          onTouchEnd={(e) => {
            if (touchStartXRef.current === null) return;
            const diff = touchStartXRef.current - e.changedTouches[0].clientX;
            if (Math.abs(diff) > 45) {
              if (diff > 0) showNext();
              else showPrev();
            }
            touchStartXRef.current = null;
          }}
        >
          <div className="flex items-center justify-between">
            <span className="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-xs font-semibold">
              {currentIndex + 1} / {visibleMoments.length}
            </span>
            <button
              type="button"
              onClick={() => setLightboxMoment(null)}
              className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="relative flex-1 flex items-center justify-center my-3 min-h-0">
            {hasPrev && (
              <button
                type="button"
                onClick={showPrev}
                className="absolute left-1 sm:left-4 z-10 p-2 rounded-full bg-black/60 border border-white/20 text-white"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            <MomentMedia
              item={lightboxMoment}
              mode="lightbox"
              className="max-h-[58dvh] w-auto max-w-full rounded-2xl border border-white/15 bg-black object-contain"
            />

            {hasNext && (
              <button
                type="button"
                onClick={showNext}
                className="absolute right-1 sm:right-4 z-10 p-2 rounded-full bg-black/60 border border-white/20 text-white"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </div>

          <div className="w-full max-w-lg mx-auto bg-[#161513] border border-white/15 rounded-2xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-white truncate">{lightboxMoment.uploaderName}</span>
                  {lightboxMoment.visibility === 'private' && (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-gold-500/20 border border-gold-400/50 text-gold-300 text-[9px] font-bold">
                      <Lock className="w-2.5 h-2.5" /> Privat
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-white/50">
                  {new Date(lightboxMoment.timestamp).toLocaleString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {(!lightboxMoment.synced || lightboxMoment.deviceId === myDeviceId) && (
                  <button
                    type="button"
                    onClick={(e) => handleDeleteMoment(lightboxMoment, e)}
                    className="p-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/40 text-rose-300 border border-rose-400/30 transition"
                    title="Hapus Momen"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={(e) => handleToggleLike(lightboxMoment, e)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold"
                >
                  <Heart className={`w-4 h-4 ${likedIds.has(lightboxMoment.id) ? 'text-rose-500 fill-rose-500' : 'text-white'}`} />
                  <span>{lightboxMoment.likes || 0}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShareItem(lightboxMoment)}
                  className="p-2 rounded-xl bg-gold-500 hover:bg-gold-400 text-navy-950 transition"
                  title="Bagikan / Unduh"
                >
                  <Share2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            {lightboxMoment.caption && (
              <p className="text-xs sm:text-sm text-white/90 font-serif italic">
                &ldquo;{lightboxMoment.caption}&rdquo;
              </p>
            )}

            {(lightboxMoment.audioUrl || lightboxMoment.audioBlob) && (
              <AudioPlayer
                variant="dark"
                audioBlob={lightboxMoment.audioBlob}
                audioUrl={lightboxMoment.audioUrl}
                audioDuration={lightboxMoment.audioDuration || 15}
              />
            )}
          </div>
        </div>
      )}

      {/* ========== SHARE SHEET MODAL (WITH UNDUH / DOWNLOAD BUTTON!) ========== */}
      {shareItem && (
        <div
          className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-md flex items-end sm:items-center justify-center p-3"
          onClick={() => setShareItem(null)}
        >
          <div
            className="w-full max-w-sm bg-[#161513] border border-white/15 rounded-3xl p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2 border-b border-white/10">
              <div>
                <h4 className="font-serif font-bold text-base text-white">Bagikan Momen</h4>
                <p className="text-[11px] text-white/55 truncate max-w-[230px]">
                  Dari {shareItem.uploaderName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareItem(null)}
                className="p-1.5 rounded-full text-white/60 hover:text-white hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2.5">
              {/* Primary Action: Download / Unduh */}
              <button
                type="button"
                onClick={() => {
                  handleDownloadMoment(shareItem);
                  setShareItem(null);
                }}
                className="w-full py-3 px-4 rounded-2xl bg-gold-500 hover:bg-gold-400 text-navy-950 font-bold text-xs flex items-center justify-center gap-2 transition shadow-md"
              >
                <Download className="w-4 h-4" />
                <span>Unduh Momen ({shareItem.type === 'photo' ? 'JPG' : 'Video'})</span>
              </button>

              {/* Share to WhatsApp */}
              <button
                type="button"
                onClick={() => {
                  const url = getCleanCoupleUrl(settings);
                  const text = `Lihat momen dari ${shareItem.uploaderName} di pernikahan ${coupleTitle}${shareItem.caption ? `: "${shareItem.caption}"` : ''}\n${url}`;
                  window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank');
                  setShareItem(null);
                }}
                className="w-full py-3 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center justify-center gap-2 transition"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Kirim ke WhatsApp</span>
              </button>

              {/* Copy Link + Native Share */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(getCleanCoupleUrl(settings));
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  }}
                  className="py-2.5 px-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Tersalin!' : 'Salin Link'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    handleNativeShareMoment(shareItem);
                    setShareItem(null);
                  }}
                  className="py-2.5 px-3 rounded-2xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5"
                >
                  <Share2 className="w-3.5 h-3.5 text-gold-400" />
                  <span>Lainnya</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
