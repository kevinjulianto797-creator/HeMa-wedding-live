// Wedding Settings Service

const SETTINGS_STORAGE_KEY = 'hema_wedding_settings';

export function formatWeddingDateDisplay(val) {
  if (!val) return 'Minggu, 18 Oktober 2026';
  const str = String(val).trim();
  // Jika sudah berformat nama hari & bulan Indonesia (tanpa huruf T / Z / ISO)
  if ((str.includes('Januari') || str.includes('Februari') || str.includes('Maret') || str.includes('April') || 
       str.includes('Mei') || str.includes('Juni') || str.includes('Juli') || str.includes('Agustus') || 
       str.includes('September') || str.includes('Oktober') || str.includes('November') || str.includes('Desember')) && 
      !str.includes('T') && !str.includes('Z')) {
    return str;
  }
  // Parsing jika berupa ISO string (contoh: 2027-01-02T17:00:00.000Z atau 2026-10-18)
  try {
    const d = new Date(str);
    if (!isNaN(d.getTime())) {
      const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
      const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      return `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
    }
  } catch (e) {
    console.warn('Error formatting wedding date:', e);
  }
  return str;
}

export const DEFAULT_WEDDING_SETTINGS = {
  groomName: 'Cecep',
  brideName: 'Memey',
  coupleTitle: 'Cecep & Memey',
  initials: 'CM',
  weddingDateFormatted: 'Minggu, 18 Oktober 2026',
  weddingDateRaw: '2026-10-18',
  venueName: 'Grand Ballroom Hotel Mulia',
  venueAddress: 'Jl. Asia Afrika Senayan, Gelora, Jakarta Pusat',
  akadTime: '08:00 - 10:00 WIB',
  receptionTime: '11:00 - 14:00 WIB',
  welcomeMessage: 'Bagikan momen terbaik dan doa restu terbaik Anda untuk hari bahagia kami.',
  hashtag: '#CecepMemeyWedding',
  eventStatus: 'Acara sedang berlangsung!',
  heroBgUrl: '',
  adminPin: '1234',
  photographerPin: '8888',
  enableGuestUpload: true,
  enableVoiceNote: true,
};

export function getWeddingSettings() {
  try {
    let settings = { ...DEFAULT_WEDDING_SETTINGS };
    const saved = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (saved) {
      settings = { ...settings, ...JSON.parse(saved) };
    }

    // Auto-detect & sync if opened with URL parameters, clean slug path, or hash
    if (typeof window !== 'undefined') {
      let hasChanges = false;
      const urlParams = new URLSearchParams(window.location.search || '');
      let coupleParam = urlParams.get('couple') || urlParams.get('mempelai');
      let venueParam = urlParams.get('venue') || urlParams.get('lokasi');
      let dateParam = urlParams.get('date') || urlParams.get('tgl');
      let akadParam = urlParams.get('akad');
      let recParam = urlParams.get('rec') || urlParams.get('resepsi');
      let initParam = urlParams.get('init');
      let sParam = urlParams.get('s');
      let wsParam = urlParams.get('ws') || urlParams.get('webhook');

      // 1. Cek parameter dari hash (contoh: #/Hendra&Maya?s=AKfy... atau #Hendra&Maya)
      if (window.location.hash) {
        const hashContent = window.location.hash.replace(/^#\/?/, '');
        const hashParts = hashContent.split('?');
        const hashPath = hashParts[0] ? decodeURIComponent(hashParts[0]).trim() : '';
        const hashQuery = hashParts[1] || '';

        if (hashQuery) {
          const hashParams = new URLSearchParams(hashQuery);
          if (!sParam) sParam = hashParams.get('s');
          if (!wsParam) wsParam = hashParams.get('ws') || hashParams.get('webhook');
          if (!coupleParam) coupleParam = hashParams.get('couple') || hashParams.get('mempelai');
        }

        const reservedPages = ['home', 'checkin', 'moments', 'wishes', 'admin', 'photographer', 'live'];
        if (hashPath && !reservedPages.includes(hashPath.toLowerCase())) {
          if (!coupleParam && (hashPath.includes('&') || hashPath.includes('-'))) {
            coupleParam = hashPath;
          }
        }
      }

      // 2. Cek parameter dari pathname (contoh: /Hendra&Maya)
      if (window.location.pathname && window.location.pathname !== '/' && !window.location.pathname.includes('index.html')) {
        const cleanPath = decodeURIComponent(window.location.pathname.replace(/^\//, '')).trim();
        const reservedPages = ['home', 'checkin', 'moments', 'wishes', 'admin', 'photographer', 'live'];
        if (cleanPath && !reservedPages.includes(cleanPath.toLowerCase())) {
          if (!coupleParam && (cleanPath.includes('&') || cleanPath.includes('-'))) {
            coupleParam = cleanPath;
          }
        }
      }

      // Parse nama pengantin
      if (coupleParam && coupleParam.trim()) {
        const separator = coupleParam.includes('&') ? '&' : '-';
        const parts = coupleParam.split(separator).map(s => s.trim());
        const groom = parts[0] || settings.groomName;
        const bride = parts[1] || settings.brideName;
        if (groom && bride) {
          settings.groomName = groom;
          settings.brideName = bride;
          settings.coupleTitle = `${groom} & ${bride}`;
          settings.initials = initParam || `${groom[0] || 'C'}${bride[0] || 'M'}`.toUpperCase();
          hasChanges = true;
        }
      }

      if (venueParam && venueParam.trim()) {
        settings.venueName = venueParam.trim();
        hasChanges = true;
      }

      if (dateParam && dateParam.trim()) {
        settings.weddingDateFormatted = dateParam.trim();
        hasChanges = true;
      }

      if (akadParam && akadParam.trim()) {
        settings.akadTime = akadParam.trim();
        hasChanges = true;
      }

      if (recParam && recParam.trim()) {
        settings.receptionTime = recParam.trim();
        hasChanges = true;
      }

      if (initParam && initParam.trim()) {
        settings.initials = initParam.trim().toUpperCase();
        hasChanges = true;
      }

      // Auto-sync Google Apps Script Webhook URL ke HP tamu
      let targetWebhookUrl = '';
      if (sParam && sParam.trim()) {
        const cleanS = sParam.trim();
        targetWebhookUrl = cleanS.startsWith('http') 
          ? cleanS 
          : `https://script.google.com/macros/s/${cleanS}/exec`;
      } else if (wsParam && wsParam.trim().startsWith('http')) {
        targetWebhookUrl = wsParam.trim();
      }

      if (targetWebhookUrl) {
        try {
          const rawGoogle = localStorage.getItem('hema_google_settings');
          const currentGoogle = rawGoogle ? JSON.parse(rawGoogle) : {};
          if (currentGoogle.sheetsWebhookUrl !== targetWebhookUrl) {
            localStorage.setItem('hema_google_settings', JSON.stringify({
              ...currentGoogle,
              sheetsWebhookUrl: targetWebhookUrl,
            }));
            window.dispatchEvent(new CustomEvent('wedding-url-webhook-detected'));
          }
        } catch (e) {
          console.warn('Error saving Google webhook from URL:', e);
        }
      }

      if (hasChanges) {
        localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      }
    }

    settings.weddingDateFormatted = formatWeddingDateDisplay(settings.weddingDateFormatted);
    return settings;
  } catch (err) {
    console.error('Error reading wedding settings:', err);
  }
  return DEFAULT_WEDDING_SETTINGS;
}

export function saveWeddingSettings(newSettings) {
  try {
    const groom = newSettings.groomName || 'Cecep';
    const bride = newSettings.brideName || 'Memey';
    const rawDate = newSettings.weddingDateFormatted || '';
    const formattedDate = formatWeddingDateDisplay(rawDate);
    const updated = {
      ...getWeddingSettings(),
      ...newSettings,
      groomName: groom,
      brideName: bride,
      coupleTitle: `${groom} & ${bride}`,
      initials: newSettings.initials || `${groom[0] || 'C'}${bride[0] || 'M'}`.toUpperCase(),
      weddingDateFormatted: formattedDate,
    };
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(updated));

    // Dynamic browser title & meta tags sync
    if (typeof document !== 'undefined') {
      document.title = `The Wedding of ${updated.coupleTitle} | Live Moments`;
      const metaOgTitle = document.querySelector('meta[property="og:title"]');
      if (metaOgTitle) metaOgTitle.setAttribute('content', `The Wedding of ${updated.coupleTitle} | Live Moments`);
      const metaTwTitle = document.querySelector('meta[name="twitter:title"]');
      if (metaTwTitle) metaTwTitle.setAttribute('content', `The Wedding of ${updated.coupleTitle} | Live Moments`);
    }

    window.dispatchEvent(new CustomEvent('wedding-settings-updated', { detail: updated }));
    return updated;
  } catch (err) {
    console.error('Error saving wedding settings:', err);
    return null;
  }
}

function buildCoupleSlug(settings) {
  const current = settings || getWeddingSettings();
  const groom = (current.groomName || 'Cecep').trim();
  const bride = (current.brideName || 'Memey').trim();
  const cleanPart = (name) => encodeURIComponent(name.replace(/\s+/g, '-'));
  return `${cleanPart(groom)}&${cleanPart(bride)}`;
}

// Tautan cantik pendek murni: https://wedding-live.hemanet.my.id/Groom&Bride
export function getCleanCoupleUrl(settings) {
  const current = settings || getWeddingSettings();
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://wedding-live.hemanet.my.id';
  return `${origin}/${buildCoupleSlug(current)}`;
}

// Tautan untuk scan QR & bagikan:
// - Jika VITE_GOOGLE_WEBHOOK_URL diset di Vercel -> pakai URL pendek murni (/Groom&Bride)
// - Jika belum diset -> sematkan ?s=ScriptId agar HP baru yang scan tetap otomatis tersambung ke Spreadsheet
export function getShareableWeddingUrl(settings) {
  const current = settings || getWeddingSettings();
  const baseUrl = getCleanCoupleUrl(current);
  const envWebhook = (import.meta.env?.VITE_GOOGLE_WEBHOOK_URL || '').trim();
  if (envWebhook && envWebhook.startsWith('http')) {
    return baseUrl;
  }

  let scriptId = '';
  try {
    const rawGoogle = localStorage.getItem('hema_google_settings');
    if (rawGoogle) {
      const parsedGoogle = JSON.parse(rawGoogle);
      const url = (parsedGoogle.sheetsWebhookUrl || '').trim();
      const match = url.match(/\/s\/([a-zA-Z0-9_-]+)\/exec/);
      if (match && match[1]) {
        scriptId = match[1];
      } else if (url.startsWith('http')) {
        scriptId = url;
      }
    }
  } catch (e) {
    console.warn(e);
  }

  if (scriptId) {
    const paramKey = scriptId.startsWith('http') ? 'ws' : 's';
    return `${baseUrl}?${paramKey}=${encodeURIComponent(scriptId)}`;
  }
  return baseUrl;
}

export function getWhatsAppShareText(settings) {
  const current = settings || getWeddingSettings();
  const link = getShareableWeddingUrl(current);
  return `💍 The Wedding of ${current.coupleTitle || 'Cecep & Memey'} 💍\n\n` +
    `Live Momen & Doa Restu Pernikahan:\n` +
    `📸 Bagikan & Tonton Galeri Foto & Video Realtime\n` +
    `💌 Kirim Doa & Rekam Voice Note\n\n` +
    `Silakan buka tautan di bawah ini:\n${link}`;
}
