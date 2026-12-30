import React, { useState, useEffect } from 'react';
import { Play } from 'lucide-react';

const isGoogleDriveUrl = (url) =>
  typeof url === 'string' &&
  (url.includes('drive.google.com') || url.includes('docs.google.com') || url.includes('googleusercontent.com'));

const getDriveThumbUrl = (url) => {
  if (!url) return '';
  const match = url.match(/[-\w]{25,}/);
  return match ? `https://drive.google.com/thumbnail?id=${match[0]}&sz=w800` : '';
};

const getDriveEmbedUrl = (url) => {
  if (!url) return '';
  const match = url.match(/[-\w]{25,}/);
  return match ? `https://drive.google.com/file/d/${match[0]}/preview` : url;
};

/**
 * Reliable media renderer that ALWAYS plays local Blob URLs freshly
 * (never breaks/shows black after IndexedDB save/reload!) and handles Drive media cleanly.
 */
export function MomentMedia({ item, mode = 'card', className = '' }) {
  const [blobUrl, setBlobUrl] = useState('');

  useEffect(() => {
    if (item?.fileBlob instanceof Blob) {
      const url = URL.createObjectURL(item.fileBlob);
      setBlobUrl(url);
      return () => URL.revokeObjectURL(url);
    }
    setBlobUrl('');
  }, [item?.fileBlob, item?.id]);

  if (!item) return null;

  const isVideo = item.type === 'video' || item.type === 'boomerang';
  const rawPreview = item.previewUrl || '';
  const resolvedSrc = blobUrl || (rawPreview && !rawPreview.startsWith('blob:') ? rawPreview : '') || rawPreview;
  const thumb = item.thumbnailUrl || (isGoogleDriveUrl(rawPreview) ? getDriveThumbUrl(rawPreview) : '');

  if (!isVideo) {
    return (
      <img
        src={resolvedSrc || thumb || '/default-hero-bg.jpg'}
        referrerPolicy="no-referrer"
        alt={item.caption || item.uploaderName}
        className={className}
        loading={mode === 'card' ? 'lazy' : 'eager'}
      />
    );
  }

  // Lightbox mode for Google Drive videos
  if (mode === 'lightbox' && !blobUrl && isGoogleDriveUrl(rawPreview)) {
    return (
      <div className="w-[94vw] max-w-2xl h-[55dvh] sm:h-[65dvh] rounded-2xl overflow-hidden bg-black border border-white/15">
        <iframe
          src={getDriveEmbedUrl(rawPreview)}
          className="w-full h-full border-0"
          allow="autoplay; encrypted-media; fullscreen"
          allowFullScreen
          title={item.uploaderName}
        />
      </div>
    );
  }

  // Local Blob (freshly recreated from IndexedDB) or direct URL
  if (blobUrl || (rawPreview && !isGoogleDriveUrl(rawPreview) && !rawPreview.startsWith('blob:'))) {
    return (
      <video
        src={blobUrl || rawPreview}
        poster={thumb || undefined}
        controls={mode === 'lightbox' && item.type === 'video'}
        autoPlay={item.type === 'boomerang' || mode === 'lightbox'}
        loop={item.type === 'boomerang'}
        muted={mode === 'card' || item.type === 'boomerang'}
        playsInline
        className={className}
      />
    );
  }

  // Card thumbnail fallback (Drive video / boomerang)
  return (
    <>
      <img
        src={thumb || '/default-hero-bg.jpg'}
        referrerPolicy="no-referrer"
        alt={item.caption || item.uploaderName}
        className={className}
        loading="lazy"
      />
      {item.type === 'video' && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-10 h-10 rounded-full bg-black/60 border border-white/30 flex items-center justify-center backdrop-blur-sm">
            <Play className="w-4 h-4 fill-white text-white ml-0.5" />
          </div>
        </div>
      )}
    </>
  );
}
