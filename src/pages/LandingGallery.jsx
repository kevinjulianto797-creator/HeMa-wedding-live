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
} from 'lucide-react';
import { CaptureFlowModal } from '../components/CaptureFlowModal';
import { AudioPlayer } from '../components/AudioPlayer';
import { getWeddingSettings, getWhatsAppShareText } from '../services/weddingSettings';
import { getAllMoments, updateMomentLikes } from '../services/db';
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

const getDriveEmbedUrl = (url) => {
  if (!url) return '';
  const match = url.match(/[-\w]{25,}/);
  return match ? `https://drive.google.com/file/d/${match[0]}/preview` : url;
};

const getDriveThumbUrl = (url) => {
  if (!url) return '';
  const match = url.match(/[-\w]{25,}/);
  return match ? `https://drive.google.com/thumbnail?id=${match[0]}&sz=w800` : '';
};

export function LandingGallery({ setActivePage }) {
  const [settings, setSettings] = useState(getWeddingSettings());
  const [moments, setMoments] = useState([]);
  const [sortBy, setSortBy] = useState('latest'); // 'latest' | 'popular'
  const [isCaptureOpen, setIsCaptureOpen] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOnline, setIsOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [likedIds, setLikedIds] = useState(() => getLikedMomentIds());
  const [lightboxMoment, setLightboxMoment] = useState(null);
  const [uploadProgressMap, setUploadProgressMap] = useState({});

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
      const { momentId, progress, status } = e.detail || {};
      if (!momentId) return;
      setUploadProgressMap((prev) => {
        if (status === 'synced') {
          const next = { ...prev };
          delete next[momentId];
          return next;
        }
        return { ...prev, [momentId]: { progress: progress || 0, status } };
      });
    };

    const unsubscribe = syncService.subscribe((status) => {
      setIsOnline(status.isOnline);
    });

    window.addEventListener('wedding-settings-updated', handleSettingsUpdate);
    window.addEventListener('wedding-sync-completed', handleSyncComplete);
    window.addEventListener('wedding-upload-progress', handleProgress);

    return () => {
      unsubscribe();
      window.removeEventListener('wedding-settings-updated', handleSettingsUpdate);
      window.removeEventListener('wedding-sync-completed', handleSyncComplete);
      window.removeEventListener('wedding-upload-progress', handleProgress);
    };
  }, []);

  const loadMoments = async () => {
    try {
      const all = await getAllMoments();
      setMoments(all || []);
    } catch (e) {
      console.error('Error loading moments:', e);
    }
  };

  // Visibility rule: show all PUBLIC moments + user's OWN PRIVATE moments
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
  const coupleTitle = settings.coupleTitle || `${settings.groomName || 'Cecep'} & ${settings.brideName || 'Memey'}`;
  const groom = settings.groomName || 'Cecep';
  const bride = settings.brideName || 'Memey';
  const heroBg = settings.heroBgUrl || '/default-hero-bg.jpg';
  const hashtag = settings.hashtag || `#${groom.replace(/\s+/g, '')}${bride.replace(/\s+/g, '')}Wedding`;
  const eventStatus = settings.eventStatus || 'Acara sedang berlangsung!';

  // Hidden 5-tap admin access on couple name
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

  const handleShare = async () => {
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

  const handleDownload = (item, e) => {
    if (e) e.stopPropagation();
    const ext = item.type === 'photo' ? 'jpg' : 'mp4';
    const url = item.previewUrl;
    if (!url) return;
    if (isGoogleDriveUrl(url) && item.driveFileId) {
      window.open(`https://drive.google.com/uc?export=download&id=${item.driveFileId}`, '_blank');
      return;
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = `Momen_${(item.uploaderName || 'Wedding').replace(/\s+/g, '_')}.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Lightbox swipe navigation
  const currentIndex = lightboxMoment
    ? visibleMoments.findIndex((m) => m.id === lightboxMoment.id)
    : -1;
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex >= 0 && currentIndex < visibleMoments.length - 1;

  const showPrev = () => hasPrev && setLightboxMoment(visibleMoments[currentIndex - 1]);
  const showNext = () => hasNext && setLightboxMoment(visibleMoments[currentIndex + 1]);

  return (
    <div className="min-h-screen bg-[#090C14] text-white font-sans">
      {/* ========== HERO SECTION (GAMBAR 1 + BACKGROUND GAMBAR 7 / AI DEFAULT) ========== */}
      <section className="relative w-full min-h-[92dvh] flex flex-col justify-between overflow-hidden">
        {/* Background Photo */}
        <img
          src={heroBg}
          alt={coupleTitle}
          className="absolute inset-0 w-full h-full object-cover object-top"
          onError={(e) => {
            if (e.currentTarget.src !== window.location.origin + '/default-hero-bg.jpg') {
              e.currentTarget.src = '/default-hero-bg.jpg';
            }
          }}
        />
        {/* Luxury dark vignette gradient */}
        <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/35 to-[#090C14]" />

        {/* Top Bar */}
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

        {/* Center Couple Title & Details */}
        <div className="relative z-10 flex flex-col items-center text-center px-6 my-auto pt-8 select-none">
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

          {/* Status Pill */}
          <div className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-full bg-emerald-900/75 border border-emerald-400/35 backdrop-blur-md text-xs font-semibold text-emerald-200 shadow-lg">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>{eventStatus}</span>
          </div>
        </div>

        {/* Bottom CTA Buttons & Down Arrow */}
        <div className="relative z-10 flex flex-col items-center gap-5 pb-6 px-4">
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleShare}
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
            onClick={() => galleryRef.current?.scrollIntoView({ behavior: 'smooth' })}
            className="text-white/70 hover:text-white animate-bounce p-1"
            aria-label="Lihat galeri"
          >
            <ChevronDown className="w-6 h-6" />
          </button>
        </div>
      </section>

      {/* ========== GALLERY SECTION (GAMBAR 6) ========== */}
      <section ref={galleryRef} className="max-w-lg mx-auto px-4 pt-4 pb-16 space-y-5">
        {/* Pending Upload Queue Banner (auto-resume info) */}
        {pendingMoments.length > 0 && (
          <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 font-semibold text-amber-200">
                <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                <span>
                  {isOnline
                    ? `Mengirim ${pendingMoments.length} momen ke Google Drive...`
                    : `${pendingMoments.length} momen menunggu sinyal`}
                </span>
              </span>
              {isOnline && (
                <button
                  type="button"
                  onClick={() => syncService.syncAll()}
                  className="text-[11px] font-bold text-gold-400 underline"
                >
                  Coba Lagi
                </button>
              )}
            </div>
            {pendingMoments.map((pm) => {
              const info = uploadProgressMap[pm.id];
              const pct = info ? info.progress : pm.uploadProgress || 0;
              return pct > 0 ? (
                <div key={pm.id} className="space-y-1">
                  <div className="w-full h-1.5 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gold-400 transition-all duration-300"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-amber-200/80 font-mono">
                    {pm.uploaderName} • {pct}% terunggah
                  </p>
                </div>
              ) : null;
            })}
          </div>
        )}

        {/* Stats & Filter Pill (Gambar 6) */}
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

        {/* Empty State (Gambar 1) */}
        {visibleMoments.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <ImageIcon className="w-10 h-10 text-white/25 mx-auto stroke-[1.5]" />
            <p className="text-xs sm:text-sm text-white/45">
              Belum ada foto tersimpan. Yuk, abadikan foto pertama!
            </p>
          </div>
        ) : (
          /* Moments Grid (Gambar 6) */
          <div className="grid grid-cols-2 gap-3">
            {visibleMoments.map((item) => {
              const isMine = item.deviceId && item.deviceId === myDeviceId;
              const isPrivate = item.visibility === 'private';
              const isLiked = likedIds.has(item.id);
              const isVideo = item.type === 'video' || item.type === 'boomerang';

              return (
                <div
                  key={item.id}
                  onClick={() => setLightboxMoment(item)}
                  className="group relative rounded-2xl overflow-hidden bg-[#141720] border border-white/10 cursor-pointer shadow-lg aspect-[3/4.6] flex flex-col justify-end"
                >
                  {/* Media */}
                  {isVideo ? (
                    item.previewUrl && !isGoogleDriveUrl(item.previewUrl) ? (
                      <video
                        src={item.previewUrl}
                        autoPlay={item.type === 'boomerang'}
                        loop={item.type === 'boomerang'}
                        muted
                        playsInline
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={item.thumbnailUrl || getDriveThumbUrl(item.previewUrl) || '/default-hero-bg.jpg'}
                        alt={item.caption || item.uploaderName}
                        className="absolute inset-0 w-full h-full object-cover"
                        loading="lazy"
                      />
                    )
                  ) : (
                    <img
                      src={item.previewUrl}
                      alt={item.caption || item.uploaderName}
                      className="absolute inset-0 w-full h-full object-cover group-hover:scale-105 transition duration-500"
                      loading="lazy"
                    />
                  )}

                  {/* Dark bottom scrim */}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-black/25 pointer-events-none" />

                  {/* Top badges */}
                  <div className="absolute top-2.5 left-2.5 right-2.5 flex items-center justify-between">
                    <span className="px-2 py-1 rounded-full bg-black/55 border border-white/15 backdrop-blur-sm text-[10px] font-bold text-white flex items-center gap-1">
                      {item.type === 'boomerang' ? (
                        <Repeat className="w-3 h-3 text-gold-400" />
                      ) : item.type === 'video' ? (
                        <Play className="w-3 h-3 text-gold-400 fill-gold-400" />
                      ) : item.layout === 'strip2' ? (
                        <Layers className="w-3 h-3 text-white" />
                      ) : (
                        <ImageIcon className="w-3 h-3 text-white" />
                      )}
                      {item.type === 'boomerang' ? 'Loop' : item.type === 'video' ? 'Video' : item.layout === 'strip2' ? '2' : '1'}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => handleToggleLike(item, e)}
                      className="flex items-center gap-1 px-2 py-1 rounded-full bg-black/55 border border-white/15 backdrop-blur-sm transition active:scale-90"
                    >
                      <Heart
                        className={`w-3.5 h-3.5 ${
                          isLiked ? 'text-rose-500 fill-rose-500' : 'text-white'
                        }`}
                      />
                      {(item.likes || 0) > 0 && (
                        <span className="text-[10px] font-bold text-white">{item.likes}</span>
                      )}
                    </button>
                  </div>

                  {/* Center play indicator for Drive videos */}
                  {item.type === 'video' && isGoogleDriveUrl(item.previewUrl) && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                      <div className="w-10 h-10 rounded-full bg-black/60 border border-white/30 flex items-center justify-center backdrop-blur-sm">
                        <Play className="w-4 h-4 fill-white text-white ml-0.5" />
                      </div>
                    </div>
                  )}

                  {/* Bottom Info */}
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
                      onClick={(e) => handleDownload(item, e)}
                      className="w-7 h-7 rounded-full bg-white/15 hover:bg-gold-500 hover:text-navy-950 border border-white/20 flex items-center justify-center shrink-0 transition"
                      title="Unduh Momen"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Footer note */}
        <p className="text-[10px] text-center text-white/25 pt-6">
          {publicCount} momen publik • Ditenagai HeMa Wedding Live
        </p>
      </section>

      {/* Capture Flow Modal (Gambar 2 → 3 → 4 → 5) */}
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
          {/* Lightbox Top Bar */}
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

          {/* Lightbox Center Media */}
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

            {lightboxMoment.type === 'video' || lightboxMoment.type === 'boomerang' ? (
              isGoogleDriveUrl(lightboxMoment.previewUrl) ? (
                <div className="w-[94vw] max-w-2xl h-[55dvh] sm:h-[65dvh] rounded-2xl overflow-hidden bg-black border border-white/15">
                  <iframe
                    src={getDriveEmbedUrl(lightboxMoment.previewUrl)}
                    className="w-full h-full border-0"
                    allow="autoplay; encrypted-media; fullscreen"
                    allowFullScreen
                    title={lightboxMoment.uploaderName}
                  />
                </div>
              ) : (
                <video
                  src={lightboxMoment.previewUrl}
                  controls={lightboxMoment.type === 'video'}
                  autoPlay
                  loop={lightboxMoment.type === 'boomerang'}
                  playsInline
                  className="max-h-[58dvh] w-auto max-w-full rounded-2xl border border-white/15 bg-black object-contain"
                />
              )
            ) : (
              <img
                src={lightboxMoment.previewUrl}
                alt={lightboxMoment.uploaderName}
                className="max-h-[58dvh] w-auto max-w-full rounded-2xl border border-white/15 object-contain"
              />
            )}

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

          {/* Lightbox Bottom Wish Card */}
          <div className="w-full max-w-lg mx-auto bg-[#161513] border border-white/15 rounded-2xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-white truncate">
                    {lightboxMoment.uploaderName}
                  </span>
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
                <button
                  type="button"
                  onClick={(e) => handleToggleLike(lightboxMoment, e)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold"
                >
                  <Heart
                    className={`w-4 h-4 ${
                      likedIds.has(lightboxMoment.id) ? 'text-rose-500 fill-rose-500' : 'text-white'
                    }`}
                  />
                  <span>{lightboxMoment.likes || 0}</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => handleDownload(lightboxMoment, e)}
                  className="p-2 rounded-xl bg-gold-500 hover:bg-gold-400 text-navy-950 transition"
                  title="Unduh"
                >
                  <Download className="w-4 h-4" />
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
    </div>
  );
}
