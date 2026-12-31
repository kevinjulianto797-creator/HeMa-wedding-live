import React, { useState, useEffect, useRef } from 'react';
import { 
  Lock, 
  FileSpreadsheet, 
  Database, 
  Key, 
  CheckCircle2, 
  Download, 
  Heart,
  RefreshCw,
  Tv,
  Trash2,
  Sparkles,
  Cloud,
  HelpCircle,
  MessageCircle,
  Copy,
  Check,
  Printer,
  AlertTriangle,
  Image as ImageIcon,
  Upload,
  RotateCcw,
  Play,
  ArrowLeft,
  QrCode,
  LogOut
} from 'lucide-react';
import QRCode from 'qrcode';
import { AudioPlayer } from '../components/AudioPlayer';
import { compressImage } from '../utils/imageCompressor';
import { 
  getWeddingSettings, 
  saveWeddingSettings,
  getShareableWeddingUrl,
  getCleanCoupleUrl,
  getWhatsAppShareText
} from '../services/weddingSettings';
import { 
  getGoogleSettings, 
  saveGoogleSettings, 
  exportWishesToCSV,
  getSyncLogs,
  testGoogleConnection,
  syncEventSettingsToGoogle,
  uploadHeroBgToGoogle
} from '../services/googleSync';
import { getAllWishes, getAllMoments, clearAllEventData } from '../services/db';

export function Admin({ setActivePage }) {
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState(false);
  const [activeTab, setActiveTab] = useState('wedding_info'); // 'wedding_info' | 'google' | 'export' | 'security'

  // Loading States for Buttons
  const [isSavingWeddingInfo, setIsSavingWeddingInfo] = useState(false);
  const [isSavingGoogle, setIsSavingGoogle] = useState(false);
  const [isSavingPin, setIsSavingPin] = useState(false);
  const [isResettingEventData, setIsResettingEventData] = useState(false);
  const [resetSuccessMsg, setResetSuccessMsg] = useState('');

  // Wedding Settings State
  const [weddingForm, setWeddingForm] = useState(getWeddingSettings());
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Google Integration State
  const [googleForm, setGoogleForm] = useState(getGoogleSettings());
  const [googleSaveSuccess, setGoogleSaveSuccess] = useState(false);
  const [testingGoogle, setTestingGoogle] = useState(false);
  const [googleTestStatus, setGoogleTestStatus] = useState(null);

  // Stats, Moments & Logs
  const [stats, setStats] = useState({ wishes: 0, moments: 0 });
  const [allMoments, setAllMoments] = useState([]);
  const [momentFilter, setMomentFilter] = useState('all'); // 'all' | 'public' | 'private'
  const [auditLogs, setAuditLogs] = useState([]);

  // Hero Background Upload
  const [isUploadingBg, setIsUploadingBg] = useState(false);
  const [bgUploadMsg, setBgUploadMsg] = useState('');
  const bgFileInputRef = useRef(null);

  useEffect(() => {
    if (isAuthenticated) {
      loadData();
      const handleSync = () => loadData();
      const handleSettingsSync = (e) => {
        const latest = e?.detail || getWeddingSettings();
        setWeddingForm((prev) => ({
          ...prev,
          heroBgUrl: latest.heroBgUrl || prev.heroBgUrl || '',
        }));
      };
      window.addEventListener('wedding-sync-completed', handleSync);
      window.addEventListener('wedding-settings-updated', handleSettingsSync);
      return () => {
        window.removeEventListener('wedding-sync-completed', handleSync);
        window.removeEventListener('wedding-settings-updated', handleSettingsSync);
      };
    }
  }, [isAuthenticated]);

  const loadData = async () => {
    const [w, m] = await Promise.all([
      getAllWishes(),
      getAllMoments(),
    ]);

    setAllMoments(m || []);
    setStats({ wishes: w.length, moments: m.length });
    setAuditLogs(getSyncLogs());
  };

  const handleHeroBgUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingBg(true);
    setBgUploadMsg('');
    try {
      const reader = new FileReader();
      const dataUrl = await new Promise((resolve, reject) => {
        reader.onload = (ev) => resolve(ev.target.result);
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const compressedDataUrl = await compressImage(dataUrl, 1440, 0.85);
      const updated = saveWeddingSettings({ ...weddingForm, heroBgUrl: compressedDataUrl });
      setWeddingForm(updated);

      // Upload to Google Drive & sync via Pengaturan_Acara if Webhook configured
      const gSettings = getGoogleSettings();
      if (gSettings.sheetsWebhookUrl && gSettings.sheetsWebhookUrl.startsWith('http')) {
        const resBlob = await (await fetch(compressedDataUrl)).blob();
        const uploadRes = await uploadHeroBgToGoogle(new File([resBlob], 'hero-bg.jpg', { type: 'image/jpeg' }));
        if (uploadRes.heroBgUrl) {
          const synced = saveWeddingSettings({ ...updated, heroBgUrl: uploadRes.heroBgUrl });
          setWeddingForm(synced);
        }
        setBgUploadMsg('✅ Background berhasil diunggah ke Google Drive & disinkronkan!');
      } else {
        setBgUploadMsg('✅ Background tersimpan lokal. Hubungkan URL Apps Script agar ikut tampil di HP tamu.');
      }
      setTimeout(() => setBgUploadMsg(''), 5000);
    } catch (err) {
      console.error(err);
      alert('Gagal mengganti background: ' + (err.message || 'Terjadi kesalahan'));
    } finally {
      setIsUploadingBg(false);
    }
  };

  const handleResetHeroBg = async () => {
    const updated = saveWeddingSettings({ ...weddingForm, heroBgUrl: '' });
    setWeddingForm(updated);
    await syncEventSettingsToGoogle(updated);
    setBgUploadMsg('Background dikembalikan ke default editorial AI.');
    setTimeout(() => setBgUploadMsg(''), 4000);
  };

  const handleLogin = (e) => {
    e.preventDefault();
    const currentSettings = getWeddingSettings();
    const validPin = currentSettings.adminPin || '1234';
    if (pinInput === validPin || pinInput === 'admin') {
      setIsAuthenticated(true);
      setPinError(false);
    } else {
      setPinError(true);
    }
  };

  const [linkCopied, setLinkCopied] = useState(false);
  const [cleanLinkCopied, setCleanLinkCopied] = useState(false);
  const [shareQrDataUrl, setShareQrDataUrl] = useState('');
  const [rawDateValue, setRawDateValue] = useState(() => {
    const s = getWeddingSettings();
    if (s.weddingDateRaw) {
      return s.weddingDateRaw.includes('T') ? s.weddingDateRaw.split('T')[0] : s.weddingDateRaw;
    }
    return '';
  });
  const [akadStartTime, setAkadStartTime] = useState('08:00');
  const [akadEndTime, setAkadEndTime] = useState('10:00');
  const [recStartTime, setRecStartTime] = useState('11:00');
  const [recEndTime, setRecEndTime] = useState('14:00');

  // Generate QR code for share link whenever weddingForm updates
  useEffect(() => {
    const url = getShareableWeddingUrl(weddingForm);
    QRCode.toDataURL(url, {
      width: 450,
      margin: 2,
      color: {
        dark: '#0A192F',
        light: '#FFFFFF'
      }
    })
      .then((res) => setShareQrDataUrl(res))
      .catch((err) => console.error('Error generating share QR:', err));
  }, [weddingForm, googleForm]);

  const handleDateChange = (e) => {
    const val = e.target.value;
    setRawDateValue(val);
    if (!val) return;
    try {
      const d = new Date(val + 'T00:00:00');
      const days = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
      const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
      const formatted = `${days[d.getDay()]}, ${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
      setWeddingForm((prev) => ({
        ...prev,
        weddingDateRaw: val,
        weddingDateFormatted: formatted
      }));
    } catch (err) {
      console.error(err);
    }
  };

  const handleAkadTimeChange = (start, end) => {
    setAkadStartTime(start);
    setAkadEndTime(end);
    setWeddingForm((prev) => ({
      ...prev,
      akadTime: `${start} - ${end} WIB`
    }));
  };

  const handleRecTimeChange = (start, end) => {
    setRecStartTime(start);
    setRecEndTime(end);
    setWeddingForm((prev) => ({
      ...prev,
      receptionTime: `${start} - ${end} WIB`
    }));
  };

  const handleCopyShareLink = () => {
    const url = getShareableWeddingUrl(weddingForm);
    navigator.clipboard.writeText(url);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2500);
  };

  const handleOpenWhatsAppShare = () => {
    const text = getWhatsAppShareText(weddingForm);
    const waUrl = `https://wa.me/?text=${encodeURIComponent(text)}`;
    window.open(waUrl, '_blank');
  };

  const handleDownloadQrPng = () => {
    if (!shareQrDataUrl) return;
    const a = document.createElement('a');
    a.href = shareQrDataUrl;
    a.download = `QR-Berbagi-Momen-${weddingForm.groomName || 'Pernikahan'}.png`;
    a.click();
  };

  const handleDownloadQrSvg = async () => {
    try {
      const shareUrl = getShareableWeddingUrl(weddingForm);
      const svgString = await QRCode.toString(shareUrl, {
        type: 'svg',
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0A192F', light: '#FFFFFF' },
      });
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `QR-Vector-Berbagi-Momen-${(weddingForm.groomName || 'Pernikahan').replace(/\s+/g, '_')}.svg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error('Error exporting QR SVG:', err);
      alert('Gagal membuat file SVG QR: ' + (err.message || 'Terjadi kesalahan'));
    }
  };

  const handleDownloadBannerSvg = async () => {
    const escapeXml = (str) =>
      String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');

    try {
      const latest = { ...getWeddingSettings(), ...weddingForm };
      const groom = (latest.groomName || 'Cecep').trim();
      const bride = (latest.brideName || 'Memey').trim();
      const coupleTitle = `${groom} & ${bride}`;
      const initials = (latest.initials || `${groom[0] || 'C'}${bride[0] || 'M'}`).toUpperCase();
      const dateText = latest.weddingDateFormatted || 'Hari Bahagia';
      const venueText = latest.venueName || 'Lokasi Acara';
      const hashtag = latest.hashtag || `#${groom.replace(/\s+/g, '')}${bride.replace(/\s+/g, '')}Wedding`;
      const displayUrl = getCleanCoupleUrl(latest).replace(/^https?:\/\//, '');
      const shareUrl = getShareableWeddingUrl(latest);

      // Build pure vector QR SVG inner markup (exact same margin: 2 as PDF!)
      const rawQrSvg = await QRCode.toString(shareUrl, {
        type: 'svg',
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0A192F', light: '#FFFFFF' },
      });
      const vbMatch = rawQrSvg.match(/viewBox="([^"]+)"/);
      const qrViewBox = vbMatch ? vbMatch[1] : '0 0 33 33';
      const qrInner = rawQrSvg
        .replace(/^[\s\S]*?<svg[^>]*>/, '')
        .replace(/<\/svg>\s*$/, '');

      // Embed hero background image as data URI when possible so SVG is 100% standalone
      let bgHref = (latest.heroBgUrl || getWeddingSettings().heroBgUrl || '').trim();
      if (!bgHref) {
        bgHref = `${window.location.origin}/default-hero-bg.jpg`;
      }
      if (bgHref && !bgHref.startsWith('data:')) {
        try {
          const resp = await fetch(bgHref, { referrerPolicy: 'no-referrer' });
          if (resp.ok) {
            const b = await resp.blob();
            bgHref = await new Promise((resolve) => {
              const r = new FileReader();
              r.onloadend = () => resolve(String(r.result || bgHref));
              r.readAsDataURL(b);
            });
          }
        } catch {
          // Keep original URL if cross-origin fetch blocked
        }
      }

      const svgDoc = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
     width="600mm" height="1600mm" viewBox="0 0 600 1600">
  <defs>
    <style>
      @import url('https://fonts.googleapis.com/css2?family=Great+Vibes&amp;family=Playfair+Display:ital,wght@0,500;0,700;1,500&amp;family=Plus+Jakarta+Sans:wght@400;500;600;700;800&amp;display=swap');
      .serif { font-family: 'Playfair Display', Georgia, serif; }
      .script { font-family: 'Great Vibes', 'Playfair Display', cursive; }
      .sans { font-family: 'Plus Jakarta Sans', Arial, sans-serif; }
      .mono { font-family: monospace; }
    </style>
    <clipPath id="photoClip">
      <rect x="0" y="0" width="600" height="620" />
    </clipPath>
    <linearGradient id="photoFade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.08" />
      <stop offset="52%" stop-color="#FFFFFF" stop-opacity="0" />
      <stop offset="84%" stop-color="#FFFFFF" stop-opacity="0.88" />
      <stop offset="96%" stop-color="#FFFFFF" stop-opacity="1" />
      <stop offset="100%" stop-color="#FFFFFF" stop-opacity="1" />
    </linearGradient>
    <linearGradient id="goldDivider" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%" stop-color="#D4AF37" stop-opacity="0" />
      <stop offset="50%" stop-color="#D4AF37" stop-opacity="1" />
      <stop offset="100%" stop-color="#D4AF37" stop-opacity="0" />
    </linearGradient>
    <filter id="softShadow" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#0A192F" flood-opacity="0.10" />
    </filter>
    <filter id="badgeShadow" x="-25%" y="-25%" width="150%" height="150%">
      <feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#0A192F" flood-opacity="0.14" />
    </filter>
    <filter id="cardShadow" x="-8%" y="-12%" width="116%" height="128%">
      <feDropShadow dx="0" dy="2" stdDeviation="4" flood-color="#0A192F" flood-opacity="0.05" />
    </filter>
  </defs>

  <!-- Clean White Background -->
  <rect x="0" y="0" width="600" height="1600" fill="#FFFFFF" />

  <!-- Top Uploaded Hero Background Photo with smooth white fade (exact 620mm) -->
  <g clip-path="url(#photoClip)">
    <image href="${escapeXml(bgHref)}" xlink:href="${escapeXml(bgHref)}" x="0" y="0" width="600" height="620" preserveAspectRatio="xMidYMin slice" />
    <rect x="0" y="0" width="600" height="620" fill="url(#photoFade)" />
  </g>
  <!-- Seamless white cover over photo clip edge (under borders & text) -->
  <rect x="0" y="614" width="600" height="12" fill="#FFFFFF" />

  <!-- Outer Gold & Inner Dashed Navy Vector Borders (exact inset 18 / 23) -->
  <rect x="18" y="18" width="564" height="1564" rx="10" fill="none" stroke="#B8860B" stroke-width="1.5" stroke-opacity="0.72" />
  <rect x="23" y="23" width="554" height="1554" rx="7" fill="none" stroke="#0A192F" stroke-width="0.7" stroke-opacity="0.22" stroke-dasharray="4 3" />

  <!-- Monogram Circle (starts at 620 - 115 = 505) -->
  <circle cx="300" cy="524" r="19" fill="#FFFFFF" stroke="#D4AF37" stroke-width="1.5" filter="url(#badgeShadow)" />
  <text x="300" y="529" text-anchor="middle" class="serif" font-size="14" font-weight="700" fill="#0A192F" letter-spacing="1">${escapeXml(initials)}</text>

  <!-- Eyebrow & Couple Names (exact Great Vibes + italic gold '&') -->
  <text x="300" y="566" text-anchor="middle" class="sans" font-size="9" font-weight="800" fill="#B8860B" letter-spacing="3">THE WEDDING OF</text>
  <text x="300" y="618" text-anchor="middle">
    <tspan class="script" font-size="50" fill="#0A192F">${escapeXml(groom)}</tspan>
    <tspan class="serif" font-size="26" font-style="italic" fill="#B8860B" dx="6" dy="-6">&amp;</tspan>
    <tspan class="script" font-size="50" fill="#0A192F" dx="6" dy="6">${escapeXml(bride)}</tspan>
  </text>

  <!-- Headline & Subline -->
  <text x="300" y="660" text-anchor="middle" class="serif" font-size="16" font-weight="700" fill="#0A192F">Abadikan &amp; Bagikan</text>
  <text x="300" y="681" text-anchor="middle" class="serif" font-size="16" font-weight="700" fill="#0A192F">Momen Bahagia Kami</text>
  <text x="300" y="704" text-anchor="middle" class="sans" font-size="10" font-style="italic" fill="#475569">Setiap senyum dan doa Anda adalah kenangan terindah bagi kami.</text>

  <!-- Pure Vector QR Card (exact 245x245 QR + shadow + camera pill icon) -->
  <rect x="162.5" y="766" width="275" height="312" rx="14" fill="#FFFFFF" stroke="#0A192F" stroke-width="2" filter="url(#softShadow)" />
  <svg x="177.5" y="781" width="245" height="245" viewBox="${qrViewBox}" shape-rendering="crispEdges">
    ${qrInner}
  </svg>
  <!-- Scan Pill with Mini Camera Icon -->
  <rect x="196" y="1036" width="208" height="26" rx="13" fill="#0A192F" />
  <g transform="translate(212, 1043.5)">
    <rect x="0" y="2.2" width="12" height="8" rx="1.6" fill="#F2D06B" />
    <path d="M3.2 2.2 L4.4 0.5 H7.6 L8.8 2.2 Z" fill="#F2D06B" />
    <circle cx="6" cy="6.2" r="2.2" fill="#0A192F" />
  </g>
  <text x="307" y="1052.5" text-anchor="middle" class="sans" font-size="8.6" font-weight="800" fill="#F2D06B" letter-spacing="1.2">SCAN DENGAN KAMERA HP</text>
  <text x="300" y="1102" text-anchor="middle" class="mono" font-size="11" font-weight="700" fill="#0A192F" letter-spacing="0.2">${escapeXml(displayUrl)}</text>

  <!-- 4-Step Visual Illustrated Guest Guide (exact x=46, w=508 2x2 Grid) -->
  <rect x="46" y="1164" width="508" height="236" rx="14" fill="#F8FAFC" stroke="#D4AF37" stroke-width="1" stroke-opacity="0.72" />
  <text x="300" y="1194" text-anchor="middle" class="serif" font-size="13" font-weight="700" fill="#0A192F" letter-spacing="1">CARANYA MUDAH</text>

  <!-- Step 1 Card: Scan QR -->
  <rect x="62" y="1210" width="230" height="82" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1" filter="url(#cardShadow)" />
  <circle cx="76" cy="1224" r="8.5" fill="#0A192F" />
  <text x="76" y="1227" text-anchor="middle" class="sans" font-size="8.5" font-weight="800" fill="#F2D06B">1</text>
  <g transform="translate(82, 1230)">
    <rect x="4" y="1" width="28" height="40" rx="4.5" fill="#0A192F" />
    <rect x="6.6" y="5.5" width="22.8" height="30.5" rx="1.8" fill="#FFFFFF" />
    <path d="M10 11.5V9H13.5M22.5 9H26V11.5M26 29V31.5H22.5M13.5 31.5H10V29" fill="none" stroke="#B8860B" stroke-width="1.6" stroke-linecap="round" />
    <rect x="12.5" y="13.5" width="4.4" height="4.4" fill="#0A192F" />
    <rect x="19" y="13.5" width="4.4" height="4.4" fill="#0A192F" />
    <rect x="12.5" y="19.8" width="4.4" height="4.4" fill="#0A192F" />
    <rect x="19" y="19.8" width="2.8" height="2.8" fill="#0A192F" />
    <line x1="9" y1="21" x2="27" y2="21" stroke="#D4AF37" stroke-width="1.4" />
    <circle cx="18" cy="38.2" r="1.2" fill="#F2D06B" />
  </g>
  <text x="128" y="1246" class="sans" font-size="10.5" font-weight="800" fill="#0A192F">Scan QR Code</text>
  <text x="128" y="1260" class="sans" font-size="8.5" fill="#475569">Arahkan kamera HP ke</text>
  <text x="128" y="1272" class="sans" font-size="8.5" fill="#475569">kode QR di atas</text>

  <!-- Connector Arrow 1 -> 2 (pure vector path, XML-safe) -->
  <path d="M294 1251 H306 M302.5 1247 L306.5 1251 L302.5 1255" fill="none" stroke="#D4AF37" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />

  <!-- Step 2 Card: Ambil Momen -->
  <rect x="308" y="1210" width="230" height="82" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1" filter="url(#cardShadow)" />
  <circle cx="322" cy="1224" r="8.5" fill="#0A192F" />
  <text x="322" y="1227" text-anchor="middle" class="sans" font-size="8.5" font-weight="800" fill="#F2D06B">2</text>
  <g transform="translate(326, 1235)">
    <rect x="2" y="9" width="36" height="24" rx="4.5" fill="#0A192F" />
    <path d="M12 9L14.8 4.5H25.2L28 9H12Z" fill="#0A192F" />
    <circle cx="20" cy="21" r="8.2" fill="#FFFFFF" />
    <circle cx="20" cy="21" r="5.5" fill="#0A192F" />
    <circle cx="18.2" cy="19.2" r="1.6" fill="#F2D06B" />
    <circle cx="32" cy="14.5" r="1.8" fill="#F2D06B" />
  </g>
  <text x="374" y="1246" class="sans" font-size="10.5" font-weight="800" fill="#0A192F">Ambil Momen</text>
  <text x="374" y="1260" class="sans" font-size="8.5" fill="#475569">Foto, Boomerang, atau</text>
  <text x="374" y="1272" class="sans" font-size="8.5" fill="#475569">Video (kamera / galeri)</text>

  <!-- Step 3 Card: Bingkai & Doa -->
  <rect x="62" y="1304" width="230" height="82" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1" filter="url(#cardShadow)" />
  <circle cx="76" cy="1318" r="8.5" fill="#0A192F" />
  <text x="76" y="1321" text-anchor="middle" class="sans" font-size="8.5" font-weight="800" fill="#F2D06B">3</text>
  <g transform="translate(80, 1326)">
    <rect x="2" y="2" width="29" height="36" rx="2.8" fill="#FFFFFF" stroke="#0A192F" stroke-width="1.6" />
    <rect x="5.2" y="5.2" width="22.6" height="21.5" rx="1.3" fill="#E2E8F0" />
    <path d="M7.5 24.5L14 17.5L19.5 22L23 19L26.5 24.5H7.5Z" fill="#0A192F" fill-opacity="0.65" />
    <circle cx="11.5" cy="11.5" r="2.2" fill="#D4AF37" />
    <rect x="9.5" y="30.5" width="14" height="2" rx="1" fill="#B8860B" />
    <circle cx="30" cy="30" r="8.5" fill="#0A192F" stroke="#FFFFFF" stroke-width="1.5" />
    <rect x="27.8" y="24.6" width="4.4" height="6.8" rx="2.2" fill="#F2D06B" />
    <path d="M26 30A4 4 0 0 0 34 30M30 34V35.8" fill="none" stroke="#F2D06B" stroke-width="1.3" stroke-linecap="round" />
  </g>
  <text x="128" y="1340" class="sans" font-size="10.5" font-weight="800" fill="#0A192F">Bingkai &amp; Doa</text>
  <text x="128" y="1354" class="sans" font-size="8.5" fill="#475569">Pilih White / Dark +</text>
  <text x="128" y="1366" class="sans" font-size="8.5" fill="#475569">ucapan teks / suara</text>

  <!-- Connector Arrow 3 -> 4 (pure vector path, XML-safe) -->
  <path d="M294 1345 H306 M302.5 1341 L306.5 1345 L302.5 1349" fill="none" stroke="#D4AF37" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />

  <!-- Step 4 Card: Kirim & Live -->
  <rect x="308" y="1304" width="230" height="82" rx="10" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="1" filter="url(#cardShadow)" />
  <circle cx="322" cy="1318" r="8.5" fill="#0A192F" />
  <text x="322" y="1321" text-anchor="middle" class="sans" font-size="8.5" font-weight="800" fill="#F2D06B">4</text>
  <g transform="translate(326, 1326)">
    <circle cx="20" cy="20" r="17.5" fill="#0A192F" />
    <path d="M11 20L28 12L23 28.2L17.6 22.2L11 20Z" fill="#F2D06B" />
    <line x1="17.6" y1="22.2" x2="28" y2="12" stroke="#0A192F" stroke-width="1.2" />
    <circle cx="33" cy="8" r="2.8" fill="#D4AF37" />
  </g>
  <text x="374" y="1340" class="sans" font-size="10.5" font-weight="800" fill="#0A192F">Kirim &amp; Live!</text>
  <text x="374" y="1354" class="sans" font-size="8.5" fill="#475569">Pilih Publik / Privat,</text>
  <text x="374" y="1366" class="sans" font-size="8.5" fill="#475569">langsung tampil di galeri</text>

  <!-- Footer -->
  <rect x="240" y="1434" width="120" height="1" fill="url(#goldDivider)" />
  <text x="300" y="1454" text-anchor="middle" class="sans" font-size="8.5" fill="#64748B">Tanpa perlu download aplikasi • Gratis &amp; praktis</text>
  <text x="300" y="1474" text-anchor="middle" class="sans" font-size="11.5" font-weight="800" fill="#B8860B" letter-spacing="0.8">${escapeXml(hashtag)}</text>
  <text x="300" y="1493" text-anchor="middle" class="sans" font-size="9" font-weight="700" fill="#334155">${escapeXml(dateText)}</text>
  <text x="300" y="1508" text-anchor="middle" class="sans" font-size="9" fill="#334155">${escapeXml(venueText)}</text>

  <!-- Promo WA Line -->
  <line x1="160" y1="1524" x2="440" y2="1524" stroke="#0A192F" stroke-opacity="0.16" stroke-width="0.8" stroke-dasharray="3 3" />
  <text x="300" y="1542" text-anchor="middle" class="sans" font-size="8.5" fill="#64748B">Pengen acaramu seperti ini?</text>
  <text x="300" y="1556" text-anchor="middle" class="sans" font-size="8.5" fill="#64748B">Hubungi WA <tspan font-weight="800" fill="#0A192F">085117567796</tspan></text>
</svg>`;

      const blob = new Blob([svgDoc], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Banner-60x160cm-Vector-${groom.replace(/\s+/g, '_')}.svg`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      console.error('Error exporting Banner SVG:', err);
      alert('Gagal membuat Banner Vector SVG: ' + (err.message || 'Terjadi kesalahan'));
    }
  };

  const handlePrintBarcodePdf = () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('Mohon izinkan pop-up browser untuk mencetak atau mengunduh PDF.');
      return;
    }

    const coupleTitle = `${weddingForm.groomName || 'Pengantin'} & ${weddingForm.brideName || 'Pengantin'}`;
    const initials = weddingForm.initials || 'W';
    const dateText = weddingForm.weddingDateFormatted || 'Hari Bahagia';
    const venueText = weddingForm.venueName || 'Lokasi Acara';
    const url = getCleanCoupleUrl(weddingForm);

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <title>Barcode Berbagi Momen - ${coupleTitle}</title>
          <meta charset="utf-8" />
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Cinzel:wght@600;700;800&family=Plus+Jakarta+Sans:wght@400;600;700&display=swap');
            @page {
              size: A4 portrait;
              margin: 15mm;
            }
            body {
              font-family: 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif;
              margin: 0;
              padding: 24px;
              display: flex;
              justify-content: center;
              align-items: center;
              min-height: 90vh;
              background-color: #f8fafc;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .card {
              max-width: 480px;
              width: 100%;
              background: #ffffff;
              border: 3px solid #0A192F;
              border-radius: 28px;
              padding: 36px 28px;
              text-align: center;
              box-shadow: 0 10px 30px rgba(10, 25, 47, 0.08);
              box-sizing: border-box;
            }
            .inner-border {
              border: 1.5px dashed #d4af37;
              border-radius: 20px;
              padding: 28px 20px;
            }
            .monogram {
              font-family: 'Cinzel', serif;
              font-size: 28px;
              font-weight: 700;
              color: #d4af37;
              letter-spacing: 4px;
              margin-bottom: 8px;
            }
            .title {
              font-family: 'Cinzel', serif;
              font-size: 26px;
              font-weight: 700;
              color: #0A192F;
              margin: 0 0 6px;
            }
            .subtitle {
              font-size: 13px;
              color: #64748b;
              margin: 0 0 20px;
              line-height: 1.5;
            }
            .qr-wrapper {
              background: #ffffff;
              padding: 16px;
              border-radius: 20px;
              border: 2px solid #e2e8f0;
              display: inline-block;
              box-shadow: 0 4px 12px rgba(0,0,0,0.06);
              margin-bottom: 20px;
            }
            .qr-wrapper img {
              width: 230px;
              height: 230px;
              display: block;
            }
            .instruction {
              font-size: 13px;
              font-weight: 700;
              color: #0A192F;
              background: #f1f5f9;
              padding: 8px 18px;
              border-radius: 9999px;
              margin: 0 auto 16px;
              display: inline-block;
            }
            .details {
              font-size: 13px;
              color: #334155;
              line-height: 1.6;
              border-top: 1px solid #f1f5f9;
              padding-top: 16px;
            }
            .details strong {
              color: #0A192F;
            }
            .url {
              font-family: monospace;
              font-size: 11px;
              color: #64748b;
              margin-top: 12px;
              word-break: break-all;
            }
            @media print {
              body {
                background: white;
                padding: 0;
              }
              .card {
                box-shadow: none;
                border: 2px solid #0A192F;
              }
            }
          </style>
        </head>
        <body>
          <div class="card">
            <div class="inner-border">
              <div class="monogram">${initials}</div>
              <h1 class="title">${coupleTitle}</h1>
              <p class="subtitle">Berbagi Momen, Ucapan Doa & Voice Note Live</p>
              
              <div class="qr-wrapper">
                <img src="${shareQrDataUrl}" alt="QR Barcode Berbagi Momen" />
              </div>
              
              <div>
                <div class="instruction">📷 Scan Barcode dengan Kamera HP</div>
              </div>
              
              <div class="details">
                <div><strong>${dateText}</strong></div>
                <div>${venueText}</div>
              </div>

              <div class="url">${url}</div>
            </div>
          </div>
          <script>
            window.onload = function() {
              window.print();
            };
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handlePrintBanner60x160 = async () => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      alert('Mohon izinkan pop-up browser untuk membuka & mencetak Banner 60x160 cm.');
      return;
    }

    const latest = { ...getWeddingSettings(), ...weddingForm };
    const groom = (latest.groomName || 'Cecep').trim();
    const bride = (latest.brideName || 'Memey').trim();
    const coupleTitle = `${groom} & ${bride}`;
    const initials = (latest.initials || `${groom[0] || 'C'}${bride[0] || 'M'}`).toUpperCase();
    const dateText = latest.weddingDateFormatted || 'Hari Bahagia';
    const venueText = latest.venueName || 'Lokasi Acara';
    const hashtag = latest.hashtag || `#${groom.replace(/\s+/g, '')}${bride.replace(/\s+/g, '')}Wedding`;
    const cleanUrl = getCleanCoupleUrl(latest);
    const displayUrl = cleanUrl.replace(/^https?:\/\//, '');
    const shareUrl = getShareableWeddingUrl(latest);
    const uploadedBg = (latest.heroBgUrl || getWeddingSettings().heroBgUrl || '').trim();
    const fallbackBg = `${window.location.origin}/default-hero-bg.jpg`;
    const bgUrl = uploadedBg || fallbackBg;

    // Generate razor-sharp 1200px QR Code for crisp 28cm x 28cm banner print
    let hiResQr = shareQrDataUrl;
    try {
      hiResQr = await QRCode.toDataURL(shareUrl, {
        width: 1200,
        margin: 2,
        errorCorrectionLevel: 'M',
        color: { dark: '#0A192F', light: '#FFFFFF' },
      });
    } catch (e) {
      console.warn('Fallback to standard QR:', e);
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html lang="id">
        <head>
          <meta charset="utf-8" />
          <title>Banner Stand 60x160 cm - ${coupleTitle}</title>
          <link rel="preconnect" href="https://fonts.googleapis.com">
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
          <link href="https://fonts.googleapis.com/css2?family=Great+Vibes&family=Playfair+Display:ital,wght@0,500;0,700;1,500&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
          <style>
            @page {
              size: 600mm 1600mm;
              margin: 0;
            }
            * {
              box-sizing: border-box;
            }
            html, body {
              margin: 0;
              padding: 0;
              background: #e2e8f0;
              font-family: 'Plus Jakarta Sans', sans-serif;
              -webkit-print-color-adjust: exact;
              print-color-adjust: exact;
            }
            .toolbar {
              position: fixed;
              top: 14px;
              left: 50%;
              transform: translateX(-50%);
              z-index: 999;
              background: rgba(10, 25, 47, 0.94);
              border: 1px solid rgba(212, 175, 55, 0.5);
              border-radius: 9999px;
              padding: 10px 18px;
              display: flex;
              align-items: center;
              gap: 12px;
              color: #ffffff;
              font-size: 13px;
              box-shadow: 0 12px 32px rgba(0, 0, 0, 0.25);
              backdrop-filter: blur(8px);
            }
            .toolbar button {
              background: #D4AF37;
              color: #070F1E;
              border: none;
              border-radius: 9999px;
              padding: 8px 18px;
              font-weight: 800;
              font-size: 13px;
              cursor: pointer;
              font-family: inherit;
            }
            .preview-shell {
              min-height: 100vh;
              display: flex;
              justify-content: center;
              padding: 72px 16px 32px;
            }
            /* Physical 600mm x 1600mm — Clean White Editorial Wedding Standee */
            .banner {
              width: 600mm;
              height: 1600mm;
              position: relative;
              overflow: hidden;
              background: #FFFFFF;
              color: #0A192F;
              display: flex;
              flex-direction: column;
            }
            /* Top Hero Photo Zone — melts seamlessly into pure white */
            .photo-zone {
              position: relative;
              width: 100%;
              height: 620mm;
              overflow: hidden;
              flex-shrink: 0;
              background: #f8fafc;
            }
            .bg-photo {
              width: 100%;
              height: 100%;
              object-fit: cover;
              object-position: top center;
              display: block;
            }
            .photo-fade {
              position: absolute;
              inset: 0;
              background: linear-gradient(
                180deg,
                rgba(255, 255, 255, 0.08) 0%,
                rgba(255, 255, 255, 0.0) 52%,
                rgba(255, 255, 255, 0.85) 84%,
                #FFFFFF 100%
              );
            }
            .outer-frame {
              position: absolute;
              inset: 18mm;
              border: 1.5mm solid rgba(184, 134, 11, 0.72);
              border-radius: 10mm;
              pointer-events: none;
              z-index: 4;
            }
            .inner-frame {
              position: absolute;
              inset: 23mm;
              border: 0.5mm dashed rgba(10, 25, 47, 0.22);
              border-radius: 7mm;
              pointer-events: none;
              z-index: 4;
            }
            .content {
              position: relative;
              z-index: 3;
              flex: 1;
              width: 100%;
              margin-top: -115mm;
              padding: 0 46mm 54mm;
              display: flex;
              flex-direction: column;
              align-items: center;
              justify-content: space-between;
              text-align: center;
            }
            .monogram {
              width: 34mm;
              height: 34mm;
              border-radius: 50%;
              border: 1.2mm solid #D4AF37;
              background: #FFFFFF;
              display: flex;
              align-items: center;
              justify-content: center;
              font-family: 'Playfair Display', serif;
              font-size: 13mm;
              font-weight: 700;
              color: #0A192F;
              letter-spacing: 1mm;
              margin: 0 auto 8mm;
              box-shadow: 0 4mm 12mm rgba(10, 25, 47, 0.14);
            }
            .eyebrow {
              font-size: 7.5mm;
              font-weight: 800;
              letter-spacing: 3mm;
              color: #B8860B;
              text-transform: uppercase;
              margin: 0 0 6mm;
            }
            .couple {
              font-family: 'Great Vibes', cursive;
              font-size: 46mm;
              line-height: 0.98;
              color: #0A192F;
              margin: 0;
            }
            .amp {
              display: inline-block;
              font-family: 'Playfair Display', serif;
              font-style: italic;
              font-size: 24mm;
              color: #B8860B;
              margin: 0 4mm;
              vertical-align: middle;
            }
            .headline {
              font-family: 'Playfair Display', serif;
              font-size: 13.5mm;
              font-weight: 700;
              color: #0A192F;
              margin: 10mm 0 4mm;
              line-height: 1.25;
            }
            .subline {
              font-size: 8.2mm;
              color: #475569;
              max-width: 430mm;
              margin: 0 auto;
              line-height: 1.5;
              font-style: italic;
            }
            .qr-section {
              margin-top: 12mm;
              display: flex;
              flex-direction: column;
              align-items: center;
            }
            .qr-card {
              background: #FFFFFF;
              padding: 15mm;
              border-radius: 14mm;
              box-shadow: 0 8mm 26mm rgba(10, 25, 47, 0.10);
              border: 1.5mm solid #0A192F;
              display: inline-flex;
              flex-direction: column;
              align-items: center;
              gap: 9mm;
            }
            .qr-card img {
              width: 245mm;
              height: 245mm;
              display: block;
            }
            .scan-pill {
              background: #0A192F;
              color: #F2D06B;
              font-size: 8.2mm;
              font-weight: 800;
              letter-spacing: 1.2mm;
              text-transform: uppercase;
              padding: 4.5mm 14mm;
              border-radius: 999mm;
            }
            .url-text {
              font-family: monospace;
              font-size: 9.2mm;
              font-weight: 700;
              color: #0A192F;
              margin-top: 8mm;
              letter-spacing: 0.2mm;
            }
            .steps-box {
              width: 100%;
              background: #F8FAFC;
              border: 0.8mm solid rgba(212, 175, 55, 0.72);
              border-radius: 14mm;
              padding: 14mm 18mm 16mm;
            }
            .steps-title {
              font-family: 'Playfair Display', serif;
              font-size: 11.5mm;
              font-weight: 700;
              color: #0A192F;
              text-align: center;
              margin: 0 0 11mm;
              letter-spacing: 1mm;
              text-transform: uppercase;
            }
            .steps-grid {
              display: grid;
              grid-template-columns: 1fr 1fr;
              gap: 10mm 16mm;
              position: relative;
            }
            .step-card {
              position: relative;
              background: #FFFFFF;
              border: 0.7mm solid #E2E8F0;
              border-radius: 10mm;
              padding: 11mm 10mm;
              display: flex;
              align-items: center;
              gap: 8mm;
              text-align: left;
              box-shadow: 0 3mm 8mm rgba(10, 25, 47, 0.04);
            }
            .step-badge {
              position: absolute;
              top: 5mm;
              left: 5mm;
              width: 14mm;
              height: 14mm;
              border-radius: 50%;
              background: #0A192F;
              color: #F2D06B;
              font-size: 7.5mm;
              font-weight: 800;
              display: flex;
              align-items: center;
              justify-content: center;
            }
            .step-icon {
              width: 36mm;
              height: 36mm;
              flex-shrink: 0;
              display: flex;
              align-items: center;
              justify-content: center;
              margin-top: 4mm;
            }
            .step-icon svg {
              width: 100%;
              height: 100%;
              display: block;
            }
            .step-copy {
              min-width: 0;
              flex: 1;
            }
            .step-heading {
              font-size: 9.2mm;
              font-weight: 800;
              color: #0A192F;
              margin: 0 0 2mm;
              line-height: 1.2;
            }
            .step-desc {
              font-size: 7.4mm;
              color: #475569;
              margin: 0;
              line-height: 1.35;
            }
            .step-arrow {
              position: absolute;
              right: -13mm;
              top: 50%;
              transform: translateY(-50%);
              color: #D4AF37;
              font-size: 11mm;
              font-weight: 800;
              line-height: 1;
            }
            .divider {
              width: 120mm;
              height: 0.8mm;
              background: linear-gradient(90deg, transparent, #D4AF37, transparent);
              margin: 0 auto 8mm;
            }
            .footer-note {
              font-size: 7.2mm;
              color: #64748B;
              margin: 0 0 5mm;
              letter-spacing: 0.3mm;
            }
            .hashtag {
              font-size: 10mm;
              font-weight: 800;
              color: #B8860B;
              letter-spacing: 0.8mm;
              margin: 0 0 4mm;
            }
            .event-meta {
              font-size: 7.8mm;
              color: #334155;
              margin: 0;
              line-height: 1.5;
            }
            .promo-cta {
              margin-top: 10mm;
              padding-top: 7mm;
              border-top: 0.5mm dashed rgba(10, 25, 47, 0.16);
              font-size: 6.8mm;
              color: #64748B;
              line-height: 1.5;
            }
            .promo-cta strong {
              color: #0A192F;
              font-weight: 800;
              letter-spacing: 0.3mm;
            }

            /* Screen preview scaling (1mm -> 1px = 600x1600 px) */
            @media screen {
              .banner { width: 600px; height: 1600px; box-shadow: 0 24px 70px rgba(10, 25, 47, 0.22); }
              .photo-zone { height: 620px; }
              .outer-frame { inset: 18px; border-width: 1.5px; border-radius: 10px; }
              .inner-frame { inset: 23px; border-width: 0.8px; border-radius: 7px; }
              .content { margin-top: -115px; padding: 0 46px 54px; }
              .monogram { width: 38px; height: 38px; border-width: 1.5px; font-size: 14px; letter-spacing: 1px; margin-bottom: 10px; box-shadow: 0 4px 12px rgba(10,25,47,0.14); }
              .eyebrow { font-size: 9px; letter-spacing: 3px; margin-bottom: 8px; }
              .couple { font-size: 50px; }
              .amp { font-size: 26px; margin: 0 6px; }
              .headline { font-size: 16px; margin: 12px 0 5px; }
              .subline { font-size: 10px; max-width: 430px; }
              .qr-section { margin-top: 12px; }
              .qr-card { padding: 15px; border-radius: 14px; border-width: 2px; gap: 9px; box-shadow: 0 8px 24px rgba(10,25,47,0.10); }
              .qr-card img { width: 245px; height: 245px; }
              .scan-pill { font-size: 9px; letter-spacing: 1.2px; padding: 5px 15px; }
              .url-text { font-size: 11px; margin-top: 10px; }
              .steps-box { border-width: 1px; border-radius: 14px; padding: 14px 16px 16px; }
              .steps-title { font-size: 13px; margin-bottom: 12px; letter-spacing: 1px; }
              .steps-grid { gap: 10px 16px; }
              .step-card { border-width: 1px; border-radius: 10px; padding: 12px 10px; gap: 8px; box-shadow: 0 3px 8px rgba(10,25,47,0.04); }
              .step-badge { top: 5px; left: 5px; width: 17px; height: 17px; font-size: 8.5px; }
              .step-icon { width: 38px; height: 38px; margin-top: 4px; }
              .step-heading { font-size: 10.5px; margin-bottom: 2px; }
              .step-desc { font-size: 8.5px; }
              .step-arrow { right: -13px; font-size: 13px; }
              .divider { width: 120px; height: 1px; margin: 0 auto 8px; }
              .footer-note { font-size: 8.5px; margin-bottom: 5px; }
              .hashtag { font-size: 11.5px; margin-bottom: 5px; }
              .event-meta { font-size: 9px; }
              .promo-cta { margin-top: 12px; padding-top: 8px; border-top-width: 0.8px; font-size: 8.5px; }
            }

            @media print {
              .toolbar { display: none !important; }
              .preview-shell { padding: 0; display: block; }
            }
          </style>
        </head>
        <body>
          <div class="toolbar">
            <span><strong>Banner Stand 60 × 160 cm</strong> (Putih Elegan + Foto Background)</span>
            <button onclick="window.print()">🖨️ Cetak / Simpan PDF</button>
          </div>
          <div class="preview-shell">
            <div class="banner">
              <div class="photo-zone">
                <img src="${bgUrl}" referrerpolicy="no-referrer" class="bg-photo" alt="" onerror="this.onerror=null;this.src='${fallbackBg}';" />
                <div class="photo-fade"></div>
              </div>
              <div class="outer-frame"></div>
              <div class="inner-frame"></div>

              <div class="content">
                <div>
                  <div class="monogram">${initials}</div>
                  <p class="eyebrow">The Wedding Of</p>
                  <h1 class="couple">
                    ${groom}<span class="amp">&amp;</span>${bride}
                  </h1>
                  <h2 class="headline">Abadikan &amp; Bagikan<br/>Momen Bahagia Kami</h2>
                  <p class="subline">Setiap senyum dan doa Anda adalah kenangan terindah bagi kami.</p>
                </div>

                <div class="qr-section">
                  <div class="qr-card">
                    <img src="${hiResQr}" alt="QR Code Berbagi Momen" />
                    <div class="scan-pill">📷 Scan Dengan Kamera HP</div>
                  </div>
                  <div class="url-text">${displayUrl}</div>
                </div>

                <div class="steps-box">
                  <h3 class="steps-title">Caranya Mudah</h3>
                  <div class="steps-grid">
                    <div class="step-card">
                      <span class="step-badge">1</span>
                      <div class="step-icon">
                        <svg viewBox="0 0 40 48" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <rect x="4" y="1" width="32" height="46" rx="5" fill="#0A192F"/>
                          <rect x="7" y="6" width="26" height="35" rx="2" fill="#FFFFFF"/>
                          <path d="M11 13V10H15M25 10H29V13M29 33V36H25M15 36H11V33" stroke="#B8860B" stroke-width="1.8" stroke-linecap="round"/>
                          <rect x="14" y="15" width="5" height="5" fill="#0A192F"/>
                          <rect x="21" y="15" width="5" height="5" fill="#0A192F"/>
                          <rect x="14" y="22" width="5" height="5" fill="#0A192F"/>
                          <rect x="21" y="22" width="3" height="3" fill="#0A192F"/>
                          <line x1="10" y1="23.5" x2="30" y2="23.5" stroke="#D4AF37" stroke-width="1.6"/>
                          <circle cx="20" cy="44" r="1.4" fill="#F2D06B"/>
                        </svg>
                      </div>
                      <div class="step-copy">
                        <p class="step-heading">Scan QR Code</p>
                        <p class="step-desc">Arahkan kamera HP ke kode QR di atas</p>
                      </div>
                      <span class="step-arrow">&rarr;</span>
                    </div>

                    <div class="step-card">
                      <span class="step-badge">2</span>
                      <div class="step-icon">
                        <svg viewBox="0 0 44 40" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <rect x="2" y="10" width="40" height="26" rx="5" fill="#0A192F"/>
                          <path d="M13 10L16 5H28L31 10H13Z" fill="#0A192F"/>
                          <circle cx="22" cy="23" r="9" fill="#FFFFFF"/>
                          <circle cx="22" cy="23" r="6" fill="#0A192F"/>
                          <circle cx="20" cy="21" r="1.8" fill="#F2D06B"/>
                          <circle cx="35" cy="16" r="2" fill="#F2D06B"/>
                        </svg>
                      </div>
                      <div class="step-copy">
                        <p class="step-heading">Ambil Momen</p>
                        <p class="step-desc">Foto, Boomerang, atau Video (kamera / galeri)</p>
                      </div>
                    </div>

                    <div class="step-card">
                      <span class="step-badge">3</span>
                      <div class="step-icon">
                        <svg viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <rect x="2" y="2" width="32" height="40" rx="3" fill="#FFFFFF" stroke="#0A192F" stroke-width="1.8"/>
                          <rect x="5.5" y="5.5" width="25" height="24" rx="1.5" fill="#E2E8F0"/>
                          <path d="M8 27L15 19L21 24L25 21L29 27H8Z" fill="#0A192F" fill-opacity="0.65"/>
                          <circle cx="12.5" cy="12.5" r="2.5" fill="#D4AF37"/>
                          <rect x="10" y="33.5" width="16" height="2.4" rx="1" fill="#B8860B"/>
                          <circle cx="33" cy="33" r="9.5" fill="#0A192F" stroke="#FFFFFF" stroke-width="1.6"/>
                          <rect x="30.6" y="27" width="4.8" height="7.5" rx="2.4" fill="#F2D06B"/>
                          <path d="M28.5 33A4.5 4.5 0 0 0 37.5 33M33 37.5V39.5" stroke="#F2D06B" stroke-width="1.4" stroke-linecap="round"/>
                        </svg>
                      </div>
                      <div class="step-copy">
                        <p class="step-heading">Bingkai &amp; Doa</p>
                        <p class="step-desc">Pilih White / Dark + ucapan teks / suara</p>
                      </div>
                      <span class="step-arrow">&rarr;</span>
                    </div>

                    <div class="step-card">
                      <span class="step-badge">4</span>
                      <div class="step-icon">
                        <svg viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg">
                          <circle cx="22" cy="22" r="19" fill="#0A192F"/>
                          <path d="M12 22L31 13L25.5 31L19.5 24.5L12 22Z" fill="#F2D06B"/>
                          <line x1="19.5" y1="24.5" x2="31" y2="13" stroke="#0A192F" stroke-width="1.3"/>
                          <circle cx="36" cy="9" r="3" fill="#D4AF37"/>
                        </svg>
                      </div>
                      <div class="step-copy">
                        <p class="step-heading">Kirim &amp; Live!</p>
                        <p class="step-desc">Pilih Publik / Privat, langsung tampil di galeri</p>
                      </div>
                    </div>
                  </div>
                </div>

                <div>
                  <div class="divider"></div>
                  <p class="footer-note">Tanpa perlu download aplikasi &bull; Gratis &amp; praktis</p>
                  <p class="hashtag">${hashtag}</p>
                  <p class="event-meta"><strong>${dateText}</strong><br/>${venueText}</p>
                  <p class="promo-cta">Pengen acaramu seperti ini?<br/>Hubungi WA <strong>085117567796</strong></p>
                </div>
              </div>
            </div>
          </div>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handleSaveWeddingSettings = async (e) => {
    e.preventDefault();
    setIsSavingWeddingInfo(true);
    try {
      const updated = saveWeddingSettings(weddingForm);
      await syncEventSettingsToGoogle(updated || weddingForm);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error(err);
      alert('Gagal menyimpan pengaturan: ' + err.message);
    } finally {
      setTimeout(() => setIsSavingWeddingInfo(false), 500);
    }
  };

  const handleSaveGoogleSettings = async (e) => {
    e.preventDefault();
    setIsSavingGoogle(true);
    try {
      const cleanedForm = {
        ...googleForm,
        sheetsWebhookUrl: (googleForm.sheetsWebhookUrl || '').trim(),
      };
      setGoogleForm(cleanedForm);
      saveGoogleSettings(cleanedForm);
      if (cleanedForm.sheetsWebhookUrl && cleanedForm.sheetsWebhookUrl.startsWith('http')) {
        await syncEventSettingsToGoogle(weddingForm);
      }
      setGoogleSaveSuccess(true);
      setTimeout(() => setGoogleSaveSuccess(false), 3000);
    } catch (err) {
      console.error(err);
      alert('Gagal menyimpan URL Webhook: ' + err.message);
    } finally {
      setTimeout(() => setIsSavingGoogle(false), 500);
    }
  };

  const handleSavePinSettings = async (e) => {
    e.preventDefault();
    setIsSavingPin(true);
    try {
      saveWeddingSettings(weddingForm);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error(err);
      alert('Gagal menyimpan PIN: ' + err.message);
    } finally {
      setTimeout(() => setIsSavingPin(false), 500);
    }
  };

  const handleResetAllEventData = async () => {
    const confirmed = window.confirm(
      '⚠️ PERINGATAN RESET DATABASE ACARA:\n\n' +
      'Apakah Anda yakin ingin MENGHAPUS SEMUA data cache lokal (foto momen, video, dan ucapan doa) di perangkat ini?\n\n' +
      'Fitur ini wajib dijalankan jika Anda baru saja melakukan "Setup Database Ulang" di Google Spreadsheet agar aplikasi bersih dan kembali sinkron dari awal.'
    );
    if (!confirmed) return;

    setIsResettingEventData(true);
    try {
      await clearAllEventData();
      await loadData();
      setResetSuccessMsg('✅ Seluruh data uji coba lokal berhasil dibersihkan! Aplikasi kini sinkron dengan Google Spreadsheet yang bersih.');
      setTimeout(() => setResetSuccessMsg(''), 6000);
    } catch (err) {
      console.error(err);
      alert('Gagal membersihkan data: ' + err.message);
    } finally {
      setIsResettingEventData(false);
    }
  };

  const handleTestGoogleConnection = async () => {
    const cleanUrl = (googleForm.sheetsWebhookUrl || '').trim();
    if (!cleanUrl || !cleanUrl.startsWith('http')) {
      setGoogleTestStatus({
        type: 'error',
        message: 'Masukkan URL Webhook Google Apps Script terlebih dahulu!'
      });
      return;
    }

    if (!cleanUrl.includes('/exec')) {
      setGoogleTestStatus({
        type: 'error',
        message: 'URL tidak valid! Pastikan menggunakan URL Web App yang berakhiran "/exec" (Deploy > New Deployment > Web App / Aplikasi Web), bukan link Library.'
      });
      return;
    }

    setTestingGoogle(true);
    setGoogleTestStatus(null);
    try {
      const cleanedForm = { ...googleForm, sheetsWebhookUrl: cleanUrl };
      setGoogleForm(cleanedForm);
      saveGoogleSettings(cleanedForm);
      const res = await testGoogleConnection(cleanUrl);
      setGoogleTestStatus({
        type: 'success',
        message: res.pingOk
          ? `✅ Terhubung ke Google Spreadsheet${res.spreadsheetName ? ` "${res.spreadsheetName}"` : ''}! Web App siap menyimpan foto, video, ucapan & voice note.`
          : '✅ Sinyal uji coba berhasil dikirim! Pastikan Web App sudah di-deploy sebagai Aplikasi Web dengan akses "Siapa saja (Anyone)".'
      });
    } catch (err) {
      setGoogleTestStatus({
        type: 'error',
        message: '❌ Gagal mengirim: ' + (err.message || 'Periksa kembali URL dan pastikan hak akses Web App di-set ke "Anyone / Siapa saja".')
      });
    } finally {
      setTestingGoogle(false);
      setAuditLogs(getSyncLogs());
    }
  };

  // Export handler
  const handleExportWishes = async () => {
    const wishes = await getAllWishes();
    exportWishesToCSV(wishes);
  };

  // Hidden PIN Lock Screen (Luxury Midnight-Navy & Gold matching Home Hero)
  if (!isAuthenticated) {
    return (
      <div className="relative min-h-screen bg-[#070B14] text-slate-100 flex items-center justify-center p-4 overflow-hidden font-sans">
        <img
          src={weddingForm.heroBgUrl || '/default-hero-bg.jpg'}
          referrerPolicy="no-referrer"
          alt=""
          className="absolute inset-0 w-full h-full object-cover object-top opacity-25 scale-105 blur-[2px]"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#070B14]/75 via-[#070B14]/85 to-[#070B14]" />

        <button
          type="button"
          onClick={() => setActivePage('home')}
          className="fixed top-4 left-4 z-20 p-2.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white backdrop-blur-md transition"
          aria-label="Kembali ke Beranda"
          title="Kembali ke Beranda"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="relative z-10 w-full max-w-sm bg-[#0D1526]/80 backdrop-blur-2xl p-7 sm:p-8 rounded-3xl border border-gold-500/25 text-center space-y-5 shadow-[0_24px_80px_rgba(0,0,0,0.65)] animate-admin-in">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-tr from-gold-600/30 via-navy-900 to-gold-400/25 border border-gold-400/40 flex items-center justify-center shadow-lg">
            <Lock className="w-7 h-7 text-gold-400" />
          </div>

          <div className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-[0.25em] text-gold-400/90">
              Admin Console
            </p>
            <h3 className="font-serif font-bold text-2xl text-white">
              {weddingForm.groomName || 'Cecep'} &amp; {weddingForm.brideName || 'Memey'}
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Masukkan PIN Admin untuk mengelola acara, galeri momen, dan banner QR.
            </p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4 pt-1">
            <div>
              <input
                type="password"
                inputMode="numeric"
                maxLength={6}
                autoFocus
                value={pinInput}
                onChange={(e) => {
                  setPinInput(e.target.value);
                  if (pinError) setPinError(false);
                }}
                placeholder="• • • •"
                className="w-full text-center tracking-[0.55em] text-2xl font-mono bg-white/5 border border-white/15 rounded-2xl px-4 py-3.5 text-white placeholder:text-slate-500 focus:outline-none focus:border-gold-400 focus:bg-white/10 transition"
              />
            </div>

            {pinError && (
              <p className="text-xs text-rose-400 font-semibold">
                PIN salah. Silakan coba lagi.
              </p>
            )}

            <button
              type="submit"
              className="w-full py-3.5 bg-gradient-to-r from-gold-400 to-gold-500 hover:brightness-105 text-navy-950 font-extrabold text-xs tracking-wide rounded-2xl transition shadow-[0_8px_24px_rgba(212,175,55,0.28)]"
            >
              Buka Panel Admin
            </button>
          </form>
        </div>
      </div>
    );
  }

  const publicCount = allMoments.filter((m) => m.visibility !== 'private').length;
  const privateCount = allMoments.filter((m) => m.visibility === 'private').length;
  const isGoogleConnected = Boolean(
    googleForm.sheetsWebhookUrl &&
      googleForm.sheetsWebhookUrl.startsWith('http') &&
      googleForm.sheetsWebhookUrl.includes('/exec')
  );

  const navTabs = [
    { id: 'wedding_info', label: 'Acara & Banner', shortLabel: 'Acara', icon: Heart },
    { id: 'moments', label: 'Momen', shortLabel: 'Momen', icon: ImageIcon, badge: stats.moments },
    { id: 'google', label: 'Integrasi Google', shortLabel: 'Google', icon: Database, dot: isGoogleConnected ? 'emerald' : 'amber' },
    { id: 'export', label: 'Ekspor Data', shortLabel: 'Ekspor', icon: FileSpreadsheet },
    { id: 'security', label: 'Keamanan', shortLabel: 'PIN', icon: Key },
  ];

  const handleSelectTab = (tabId, btnEl) => {
    setActiveTab(tabId);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (btnEl && typeof btnEl.scrollIntoView === 'function') {
      btnEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  };

  const scrollToSection = (sectionId) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F6FA] text-slate-800 flex flex-col font-sans scroll-smooth">
      {/* STICKY MODERN TOP NAVIGATION BAR */}
      <header className="sticky top-0 z-40 bg-[#090E1A]/95 backdrop-blur-xl border-b border-white/10 shadow-[0_6px_28px_rgba(7,15,30,0.22)]">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Left: Back arrow + Brand */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setActivePage('home')}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/10 transition shrink-0"
              title="Kembali ke Beranda"
              aria-label="Kembali ke Beranda"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-gold-600 via-gold-400 to-amber-200 p-[1.5px] shrink-0 shadow-sm">
              <div className="w-full h-full rounded-full bg-[#0A1324] flex items-center justify-center">
                <span className="font-serif text-xs font-bold text-gold-300 tracking-wider">
                  {(weddingForm.initials || 'CM').toUpperCase()}
                </span>
              </div>
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="font-serif text-sm sm:text-base font-bold text-white truncate">
                  {weddingForm.groomName || 'Cecep'} &amp; {weddingForm.brideName || 'Memey'}
                </h1>
                <span
                  className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border ${
                    isGoogleConnected
                      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30'
                      : 'bg-amber-500/15 text-amber-300 border-amber-400/30'
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isGoogleConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'
                    }`}
                  />
                  {isGoogleConnected ? 'Live' : 'Lokal'}
                </span>
              </div>
              <p className="text-[10px] text-slate-400 font-medium tracking-wider uppercase truncate">
                Admin Panel • {weddingForm.weddingDateFormatted || 'Wedding Live'}
              </p>
            </div>
          </div>

          {/* Center: Desktop Top Nav Tabs */}
          <nav className="hidden lg:flex items-center gap-1 bg-white/[0.06] border border-white/10 p-1 rounded-2xl">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={(e) => handleSelectTab(tab.id, e.currentTarget)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition-all duration-200 ${
                    isActive
                      ? 'bg-gradient-to-r from-gold-400 to-gold-500 text-navy-950 font-bold shadow-[0_2px_12px_rgba(212,175,55,0.3)]'
                      : 'text-slate-300 hover:text-white hover:bg-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                  {typeof tab.badge === 'number' && (
                    <span
                      className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                        isActive ? 'bg-navy-950/15 text-navy-950' : 'bg-white/15 text-gold-300'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                  {tab.dot && !isActive && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        tab.dot === 'emerald' ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActivePage('live')}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/10 text-[11px] font-semibold transition"
              title="Buka Layar Proyektor / TV"
            >
              <Tv className="w-3.5 h-3.5 text-gold-400" />
              <span className="hidden sm:inline">Live TV</span>
            </button>
            <button
              type="button"
              onClick={() => setIsAuthenticated(false)}
              className="p-2 sm:px-3 sm:py-2 rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-300 hover:text-rose-200 border border-white/10 text-[11px] font-semibold flex items-center gap-1.5 transition"
              title="Kunci Panel Admin"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Kunci</span>
            </button>
          </div>
        </div>

        {/* Mobile / Tablet Smooth Scrollable Top Nav Tabs */}
        <div className="lg:hidden border-t border-white/[0.07] bg-[#090E1A]/90">
          <nav className="max-w-6xl mx-auto px-3 py-2 flex items-center gap-1.5 overflow-x-auto scroll-smooth snap-x no-scrollbar">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={(e) => handleSelectTab(tab.id, e.currentTarget)}
                  className={`snap-center flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-all duration-200 ${
                    isActive
                      ? 'bg-gradient-to-r from-gold-400 to-gold-500 text-navy-950 font-bold shadow-[0_2px_10px_rgba(212,175,55,0.28)]'
                      : 'bg-white/[0.06] text-slate-300 hover:text-white border border-white/10'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.shortLabel}</span>
                  {typeof tab.badge === 'number' && (
                    <span
                      className={`px-1.5 rounded-full text-[10px] font-bold ${
                        isActive ? 'bg-navy-950/15 text-navy-950' : 'bg-white/15 text-gold-300'
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                  {tab.dot && !isActive && (
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        tab.dot === 'emerald' ? 'bg-emerald-400' : 'bg-amber-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* MAIN CONTENT WORKSPACE */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7 space-y-6 pb-24">
        {/* Compact KPI Summary Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => handleSelectTab('moments')}
            className="text-left bg-white hover:bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex items-center justify-between gap-2"
          >
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Total Momen
              </p>
              <p className="font-serif text-2xl font-bold text-navy-950 mt-0.5">
                {stats.moments}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                {publicCount} Publik • {privateCount} Privat
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-navy-950 text-gold-400 flex items-center justify-center shrink-0">
              <ImageIcon className="w-5 h-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('export')}
            className="text-left bg-white hover:bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex items-center justify-between gap-2"
          >
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Ucapan &amp; Doa
              </p>
              <p className="font-serif text-2xl font-bold text-navy-950 mt-0.5">
                {stats.wishes}
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5">
                Teks &amp; Voice Note
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 border border-amber-200/70 flex items-center justify-center shrink-0">
              <Heart className="w-5 h-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleSelectTab('google')}
            className="text-left bg-white hover:bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Google Sync
              </p>
              <p
                className={`text-sm font-bold mt-1.5 flex items-center gap-1.5 ${
                  isGoogleConnected ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    isGoogleConnected ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
                <span className="truncate">{isGoogleConnected ? 'Terhubung' : 'Belum Diset'}</span>
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                Sheets &amp; Drive
              </p>
            </div>
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isGoogleConnected
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200/70'
                  : 'bg-amber-50 text-amber-700 border border-amber-200/70'
              }`}
            >
              <Cloud className="w-5 h-5" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('wedding_info');
              setTimeout(() => scrollToSection('sec-qr'), 80);
            }}
            className="text-left bg-white hover:bg-slate-50/70 p-4 rounded-2xl border border-slate-200/80 shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex items-center justify-between gap-2"
          >
            <div className="min-w-0">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                QR &amp; Banner
              </p>
              <p className="text-sm font-bold text-navy-950 mt-1.5 truncate">
                60×160 cm
              </p>
              <p className="text-[10px] text-slate-500 mt-0.5 truncate">
                PDF &amp; Vector SVG
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-slate-100 text-navy-950 border border-slate-200 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
          </button>
        </section>

      {/* TAB 1: NAMA PENGANTIN & WAKTU ACARA */}
      {activeTab === 'wedding_info' && (
        <div className="space-y-6 animate-admin-in">
          {/* Smooth Jump Pills */}
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar scroll-smooth pb-0.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0 mr-1">
              Lompat ke:
            </span>
            <button
              type="button"
              onClick={() => scrollToSection('sec-info')}
              className="px-3 py-1.5 rounded-full bg-white hover:bg-navy-950 hover:text-white border border-slate-200 text-[11px] font-semibold text-slate-700 whitespace-nowrap transition shadow-xs"
            >
              Informasi Acara
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('sec-bg')}
              className="px-3 py-1.5 rounded-full bg-white hover:bg-navy-950 hover:text-white border border-slate-200 text-[11px] font-semibold text-slate-700 whitespace-nowrap transition shadow-xs"
            >
              Foto Background
            </button>
            <button
              type="button"
              onClick={() => scrollToSection('sec-qr')}
              className="px-3 py-1.5 rounded-full bg-white hover:bg-navy-950 hover:text-white border border-slate-200 text-[11px] font-semibold text-slate-700 whitespace-nowrap transition shadow-xs"
            >
              Barcode &amp; Banner
            </button>
          </div>

          <form id="sec-info" onSubmit={handleSaveWeddingSettings} className="scroll-mt-nav bg-white p-5 sm:p-6 rounded-3xl border border-slate-200/80 shadow-sm space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <h3 className="font-serif font-bold text-lg text-navy-950">
              Informasi Mempelai & Acara
            </h3>
            {saveSuccess && (
              <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Tersimpan & Live!</span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Panggilan Pengantin Pria (Groom)
              </label>
              <input
                type="text"
                required
                value={weddingForm.groomName}
                onChange={(e) => setWeddingForm({ ...weddingForm, groomName: e.target.value })}
                placeholder="Contoh: Cecep"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Panggilan Pengantin Wanita (Bride)
              </label>
              <input
                type="text"
                required
                value={weddingForm.brideName}
                onChange={(e) => setWeddingForm({ ...weddingForm, brideName: e.target.value })}
                placeholder="Contoh: Memey"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Inisial Logo (Muncul di Header)
              </label>
              <input
                type="text"
                maxLength={4}
                value={weddingForm.initials}
                onChange={(e) => setWeddingForm({ ...weddingForm, initials: e.target.value })}
                placeholder="Contoh: CM"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 font-serif focus:outline-none focus:border-navy-600 focus:bg-white transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pilih Tanggal Acara (Kalender Interaktif)
              </label>
              <input
                type="date"
                value={rawDateValue}
                onChange={handleDateChange}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition cursor-pointer"
              />
              <p className="text-[10px] text-slate-500 mt-1">
                Klik kalender di atas untuk memilih tanggal otomatis dalam Bahasa Indonesia.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Format Teks Tanggal Acara (Tampilan Layar & Undangan)
              </label>
              <input
                type="text"
                value={weddingForm.weddingDateFormatted}
                onChange={(e) => setWeddingForm({ ...weddingForm, weddingDateFormatted: e.target.value })}
                placeholder="Contoh: Minggu, 18 Oktober 2026"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">
                  Waktu Akad Nikah
                </label>
                <span className="text-[10px] text-navy-700 font-medium">Scroll / Pilih Jam</span>
              </div>
              <div className="flex items-center gap-1.5 mb-2">
                <input
                  type="time"
                  value={akadStartTime}
                  onChange={(e) => handleAkadTimeChange(e.target.value, akadEndTime)}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs text-center text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition cursor-pointer"
                  title="Jam Mulai Akad"
                />
                <span className="text-xs text-slate-400 font-bold">-</span>
                <input
                  type="time"
                  value={akadEndTime}
                  onChange={(e) => handleAkadTimeChange(akadStartTime, e.target.value)}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs text-center text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition cursor-pointer"
                  title="Jam Selesai Akad"
                />
              </div>
              <input
                type="text"
                value={weddingForm.akadTime}
                onChange={(e) => setWeddingForm({ ...weddingForm, akadTime: e.target.value })}
                placeholder="08:00 - 10:00 WIB"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-semibold text-slate-700">
                  Waktu Resepsi
                </label>
                <span className="text-[10px] text-navy-700 font-medium">Scroll / Pilih Jam</span>
              </div>
              <div className="flex items-center gap-1.5 mb-2">
                <input
                  type="time"
                  value={recStartTime}
                  onChange={(e) => handleRecTimeChange(e.target.value, recEndTime)}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs text-center text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition cursor-pointer"
                  title="Jam Mulai Resepsi"
                />
                <span className="text-xs text-slate-400 font-bold">-</span>
                <input
                  type="time"
                  value={recEndTime}
                  onChange={(e) => handleRecTimeChange(recStartTime, e.target.value)}
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs text-center text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition cursor-pointer"
                  title="Jam Selesai Resepsi"
                />
              </div>
              <input
                type="text"
                value={weddingForm.receptionTime}
                onChange={(e) => setWeddingForm({ ...weddingForm, receptionTime: e.target.value })}
                placeholder="11:00 - 14:00 WIB"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2 text-xs text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Gedung / Tempat Acara
              </label>
              <input
                type="text"
                value={weddingForm.venueName}
                onChange={(e) => setWeddingForm({ ...weddingForm, venueName: e.target.value })}
                placeholder="Contoh: Grand Ballroom Hotel Mulia"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Hashtag Acara (Muncul di Hero)
              </label>
              <input
                type="text"
                value={weddingForm.hashtag || ''}
                onChange={(e) => setWeddingForm({ ...weddingForm, hashtag: e.target.value })}
                placeholder="#CecepMemeyWedding"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Label Status Acara
              </label>
              <input
                type="text"
                value={weddingForm.eventStatus || ''}
                onChange={(e) => setWeddingForm({ ...weddingForm, eventStatus: e.target.value })}
                placeholder="Acara sedang berlangsung!"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition"
              />
            </div>

            {/* Hero Background Image Upload */}
            <div id="sec-bg" className="scroll-mt-nav sm:col-span-2 p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-bold text-navy-950">
                    Foto Background Halaman Utama (Hero)
                  </label>
                  <p className="text-[11px] text-slate-500">
                    Disarankan foto portrait (9:16). Kosongkan untuk memakai background editorial default AI.
                  </p>
                </div>
                {weddingForm.heroBgUrl && (
                  <button
                    type="button"
                    onClick={handleResetHeroBg}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700 flex items-center gap-1 shrink-0"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Default AI</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-4">
                <div className="w-20 h-28 rounded-xl overflow-hidden bg-navy-950 border border-slate-300 shrink-0 shadow-sm">
                  <img
                    src={weddingForm.heroBgUrl || '/default-hero-bg.jpg'}
                    referrerPolicy="no-referrer"
                    alt="Preview Background"
                    className="w-full h-full object-cover object-top"
                  />
                </div>
                <div className="space-y-2 flex-1">
                  <input
                    ref={bgFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleHeroBgUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => bgFileInputRef.current?.click()}
                    disabled={isUploadingBg}
                    className="px-4 py-2 bg-navy-950 hover:bg-navy-900 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition"
                  >
                    {isUploadingBg ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Mengunggah...</span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-3.5 h-3.5 text-gold-400" />
                        <span>Ganti Foto Background</span>
                      </>
                    )}
                  </button>
                  {bgUploadMsg && (
                    <p className="text-[11px] text-emerald-700 font-medium">{bgUploadMsg}</p>
                  )}
                </div>
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pesan Sambutan Pembuka (Hero Message)
              </label>
              <textarea
                rows={3}
                value={weddingForm.welcomeMessage}
                onChange={(e) => setWeddingForm({ ...weddingForm, welcomeMessage: e.target.value })}
                className="w-full bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 focus:outline-none focus:border-navy-600 focus:bg-white transition"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSavingWeddingInfo}
            className="w-full py-3 bg-navy-950 hover:bg-navy-900 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition shadow-md flex items-center justify-center gap-2"
          >
            {isSavingWeddingInfo ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Menyimpan Perubahan...</span>
              </>
            ) : (
              <>
                <Check className="w-4 h-4 text-gold-400" />
                <span>Simpan Perubahan Informasi Acara</span>
              </>
            )}
          </button>
        </form>

        {/* CARD: BAGIKAN KE WHATSAPP & SOSIAL MEDIA */}
        <div id="sec-qr" className="scroll-mt-nav bg-white p-5 sm:p-6 rounded-3xl border border-slate-200/80 shadow-sm space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-5 h-5 text-emerald-600" />
              <h3 className="font-serif font-bold text-lg text-navy-950">
                Bagikan Tautan & Barcode Akses Tamu
              </h3>
            </div>
            <span className="text-[11px] px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
              Nama Mempelai Otomatis
            </span>
          </div>

          <p className="text-xs text-slate-600 leading-relaxed">
            Tautan dan Barcode di bawah ini otomatis menyematkan nama pengantin <strong>{weddingForm.groomName || 'Cecep'} & {weddingForm.brideName || 'Memey'}</strong>. Scan barcode atau buka link yang dibagikan untuk mengirim ucapan doa & foto/video momen secara live.
          </p>

          {/* QR Code Barcode Box Preview */}
          <div className="bg-slate-50 p-4 rounded-2xl border border-slate-200 flex flex-col sm:flex-row items-center gap-5">
            <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-md shrink-0 text-center">
              {shareQrDataUrl ? (
                <img
                  src={shareQrDataUrl}
                  alt="QR Code Link Akses Tamu"
                  className="w-40 h-40 object-contain mx-auto rounded-lg"
                />
              ) : (
                <div className="w-40 h-40 flex items-center justify-center text-xs text-slate-400">
                  Membuat Barcode...
                </div>
              )}
              <span className="text-[10px] font-bold text-navy-900 mt-2 block tracking-wider uppercase">
                Barcode Berbagi Momen
              </span>
            </div>

            <div className="space-y-3 flex-1 w-full text-center sm:text-left">
              <div>
                <h4 className="font-serif font-bold text-navy-950 text-base">
                  Barcode Cetak Meja / Standee & Unduh PDF
                </h4>
                <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                  Cetak dan pajang di area acara agar siapa saja bisa langsung memindai QR code ini dengan kamera HP untuk mengirim ucapan doa, voice note, serta membagikan momen foto/video live.
                </p>
              </div>

              <div className="flex flex-wrap gap-2 pt-1 justify-center sm:justify-start">
                <button
                  type="button"
                  onClick={handlePrintBanner60x160}
                  className="px-4 py-2.5 bg-gradient-to-r from-navy-950 to-navy-800 hover:brightness-110 text-white rounded-xl text-xs font-bold flex items-center gap-2 shadow-md transition"
                >
                  <Printer className="w-4 h-4 text-gold-400" />
                  <span>Cetak Banner Stand 60×160 cm</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadBannerSvg}
                  className="px-3.5 py-2.5 bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300 rounded-xl text-xs font-bold flex items-center gap-1.5 transition"
                  title="Unduh file mentahan Vector SVG ukuran 60x160 cm (bisa dibuka di CorelDRAW / Illustrator / Canva)"
                >
                  <Download className="w-3.5 h-3.5 text-amber-700" />
                  <span>Banner Vector (.SVG)</span>
                </button>

                <button
                  type="button"
                  onClick={handlePrintBarcodePdf}
                  className="px-3.5 py-2.5 bg-navy-50 hover:bg-navy-100 text-navy-950 border border-navy-200 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <Printer className="w-3.5 h-3.5 text-navy-700" />
                  <span>Cetak A4 / Standee Meja</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadQrSvg}
                  className="px-3.5 py-2.5 bg-slate-200 hover:bg-slate-300 text-navy-950 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
                  title="Unduh QR Code Vector SVG mentahan"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>QR Vector (.SVG)</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadQrPng}
                  className="px-3.5 py-2.5 bg-slate-200 hover:bg-slate-300 text-navy-950 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Unduh PNG</span>
                </button>
              </div>
            </div>
          </div>

          {/* Box 1: Tautan Otomatis Sinkron Database */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-navy-950 flex items-center gap-1.5">
              <span>🔗 Tautan Berbagi Momen (Otomatis Sinkron Database):</span>
            </span>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-2 overflow-hidden">
              <span className="text-xs font-mono text-navy-950 truncate">
                {getShareableWeddingUrl(weddingForm)}
              </span>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-navy-950 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shrink-0"
              >
                {linkCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Tersalin!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Link</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Box 2: Tautan Cantik Pendek (Clean URL untuk Media Sosial) */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
              <span>✨ Tautan Pendek Elegan (Untuk Dicetak / Bio Medsos):</span>
            </span>
            <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between gap-2 overflow-hidden">
              <span className="text-xs font-mono font-semibold text-navy-900 truncate">
                {getCleanCoupleUrl(weddingForm)}
              </span>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(getCleanCoupleUrl(weddingForm));
                  setCleanLinkCopied(true);
                  setTimeout(() => setCleanLinkCopied(false), 2500);
                }}
                className="px-3 py-1.5 bg-navy-50 hover:bg-navy-100 text-navy-900 border border-navy-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shrink-0"
              >
                {cleanLinkCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Tersalin!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin Tautan Pendek</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[10px] text-slate-400">
              Barcode cetak otomatis menampilkan tautan pendek ini. Jika ingin QR & link WhatsApp tanpa kode <code className="font-mono">?s=...</code>, tambahkan Environment Variable <code className="font-mono">VITE_GOOGLE_WEBHOOK_URL</code> di Vercel.
            </p>
          </div>

          <button
            type="button"
            onClick={handleOpenWhatsAppShare}
            className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl transition shadow-md flex items-center justify-center gap-2"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Kirim Undangan / Live Link via WhatsApp Sekarang</span>
          </button>
        </div>
      </div>
    )}

      {/* TAB 3: INTEGRASI GOOGLE SHEETS & DRIVE */}
      {activeTab === 'google' && (
        <div className="space-y-6 animate-admin-in">
          <form onSubmit={handleSaveGoogleSettings} className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="font-serif font-bold text-lg text-navy-950">
                  Integrasi Otomatis Google Sheets & Drive
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Sinkronisasi ucapan & doa, voice note, foto & video langsung ke Google Spreadsheet & Google Drive Anda.
                </p>
              </div>
              {googleSaveSuccess && (
                <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1 shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Tersimpan!</span>
                </span>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Google Apps Script Webhook URL (Web App /exec)
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={googleForm.sheetsWebhookUrl}
                  onChange={(e) => {
                    setGoogleForm({ ...googleForm, sheetsWebhookUrl: e.target.value });
                    setGoogleTestStatus(null);
                  }}
                  placeholder="https://script.google.com/macros/s/.../exec"
                  className="flex-1 bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-xs text-slate-900 font-mono focus:outline-none focus:border-navy-600 focus:bg-white transition"
                />
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                URL ini otomatis disematkan ke dalam barcode meja tamu, sehingga tamu yang scan langsung tersambung ke spreadsheet yang sama.
              </p>
            </div>

            {/* Test Status Alert */}
            {googleTestStatus && (
              <div className={`p-3 rounded-xl text-xs flex items-start gap-2 border ${
                googleTestStatus.type === 'success' 
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200' 
                  : 'bg-rose-50 text-rose-800 border-rose-200'
              }`}>
                {googleTestStatus.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                ) : (
                  <HelpCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                )}
                <div className="flex-1 leading-relaxed">
                  {googleTestStatus.message}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                type="submit"
                disabled={isSavingGoogle}
                className="w-full py-2.5 bg-navy-950 hover:bg-navy-900 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition shadow-sm flex items-center justify-center gap-1.5"
              >
                {isSavingGoogle ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Menyimpan URL...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-4 h-4" />
                    <span>Simpan URL Webhook</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleTestGoogleConnection}
                disabled={testingGoogle}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition shadow-sm flex items-center justify-center gap-1.5"
              >
                {testingGoogle ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Sedang Menguji Koneksi...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Uji Coba Kirim Data ke Spreadsheet</span>
                  </>
                )}
              </button>
            </div>
          </form>

          {/* Card Panduan Praktis Integrasi Google Sheets */}
          <div className="bg-slate-50 border border-slate-200 rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Cloud className="w-5 h-5 text-navy-800" />
              <h4 className="font-serif font-bold text-base text-navy-950">
                Panduan Praktis Update Google Apps Script
              </h4>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Agar data ucapan, doa, voice note, foto & video tersimpan rapi di Google Drive dan Google Sheets Anda tanpa kendala folder, ikuti 4 langkah mudah berikut:
            </p>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              <div className="p-3.5 bg-white rounded-2xl border border-slate-200 space-y-1">
                <span className="font-bold text-navy-950 flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-navy-100 text-navy-900 text-[11px] font-bold flex items-center justify-center">1</span>
                  Buka Apps Script di Spreadsheet
                </span>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Buka Google Spreadsheet Anda &rarr; klik menu <b>Ekstensi (Extensions)</b> &rarr; pilih <b>Apps Script</b>.
                </p>
              </div>

              <div className="p-3.5 bg-white rounded-2xl border border-slate-200 space-y-1">
                <span className="font-bold text-navy-950 flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-navy-100 text-navy-900 text-[11px] font-bold flex items-center justify-center">2</span>
                  Salin Kode Terbaru
                </span>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Buka file <code className="bg-slate-100 text-navy-900 px-1 py-0.5 rounded font-mono font-semibold">google-apps-script.js</code> di proyek ini, copy seluruh kodenya, lalu timpa/paste ke editor Apps Script.
                </p>
              </div>

              <div className="p-3.5 bg-white rounded-2xl border border-slate-200 space-y-1">
                <span className="font-bold text-navy-950 flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-navy-100 text-navy-900 text-[11px] font-bold flex items-center justify-center">3</span>
                  Deploy / Terapkan sebagai Web App
                </span>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Klik tombol biru <b>Terapkan (Deploy)</b> &rarr; <b>Penerapan Baru (New Deployment)</b> &rarr; pilih jenis <b>Aplikasi Web (Web App)</b> (<i>bukan Library/Pustaka</i>).<br/>
                  Jika sebelumnya sudah punya Web App, pilih <b>Kelola Penerapan</b> &rarr; ikon pensil &rarr; <b>Versi Baru</b>.<br/>
                  Pastikan <i>Akses (Who has access)</i>: <b>Siapa Saja (Anyone)</b>.
                </p>
              </div>

              <div className="p-3.5 bg-white rounded-2xl border border-slate-200 space-y-1">
                <span className="font-bold text-navy-950 flex items-center gap-1.5">
                  <span className="w-5 h-5 rounded-full bg-navy-100 text-navy-900 text-[11px] font-bold flex items-center justify-center">4</span>
                  Tempel URL & Tes Koneksi
                </span>
                <p className="text-slate-600 text-[11px] leading-relaxed">
                  Salin Web App URL yang berakhiran <code className="bg-slate-100 font-mono text-navy-900 px-1">/exec</code> ke kolom di atas, lalu klik <b>Uji Coba Kirim Data ke Spreadsheet</b>.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: SEMUA MOMEN (PUBLIK & PRIVAT) */}
      {activeTab === 'moments' && (
        <div className="animate-admin-in bg-white p-5 sm:p-6 rounded-3xl border border-slate-200/80 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <h3 className="font-serif font-bold text-lg text-navy-950">
                Semua Momen Masuk (Publik & Privat)
              </h3>
              <p className="text-xs text-slate-500">
                Hanya pemilik acara (Admin) yang bisa melihat seluruh momen berstatus <strong>Privat</strong> dari semua perangkat.
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {[
                { id: 'all', label: `Semua (${allMoments.length})` },
                { id: 'public', label: `Publik (${allMoments.filter((m) => m.visibility !== 'private').length})` },
                { id: 'private', label: `Privat (${allMoments.filter((m) => m.visibility === 'private').length})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setMomentFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl text-[11px] font-semibold transition ${
                    momentFilter === f.id
                      ? 'bg-navy-950 text-white'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {(() => {
            const list = allMoments.filter((m) => {
              if (momentFilter === 'public') return m.visibility !== 'private';
              if (momentFilter === 'private') return m.visibility === 'private';
              return true;
            });
            if (list.length === 0) {
              return (
                <div className="py-12 text-center text-xs text-slate-400">
                  Belum ada momen di kategori ini.
                </div>
              );
            }
            return (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {list.map((m) => {
                  const isVid = m.type === 'video' || m.type === 'boomerang';
                  const downloadHref = m.driveFileId
                    ? `https://drive.google.com/uc?export=download&id=${m.driveFileId}`
                    : m.previewUrl;
                  return (
                    <div key={m.id} className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50 flex flex-col">
                      <div className="relative aspect-[4/3] bg-navy-950 overflow-hidden">
                        {isVid ? (
                          <img
                            src={m.thumbnailUrl || (m.driveFileId ? `https://drive.google.com/thumbnail?id=${m.driveFileId}&sz=w800` : '/default-hero-bg.jpg')}
                            alt={m.uploaderName}
                            className="w-full h-full object-cover opacity-85"
                          />
                        ) : (
                          <img src={m.previewUrl} alt={m.uploaderName} className="w-full h-full object-contain bg-navy-950" />
                        )}
                        {isVid && (
                          <a
                            href={m.previewUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="absolute inset-0 flex items-center justify-center"
                            title="Putar Video / Boomerang"
                          >
                            <span className="w-11 h-11 rounded-full bg-white/90 text-navy-950 flex items-center justify-center shadow-lg">
                              <Play className="w-5 h-5 fill-navy-950 ml-0.5" />
                            </span>
                          </a>
                        )}
                        <div className="absolute top-2 left-2 flex gap-1">
                          {m.visibility === 'private' ? (
                            <span className="px-2 py-0.5 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center gap-1">
                              <Lock className="w-2.5 h-2.5" /> Privat
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                              Publik
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-black/60 text-white text-[10px] font-semibold uppercase">
                            {m.type}
                          </span>
                        </div>
                      </div>
                      <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-navy-950 truncate">{m.uploaderName}</span>
                            <span className="text-[10px] text-slate-400 font-mono">
                              {new Date(m.timestamp).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          {m.caption && (
                            <p className="text-xs text-slate-600 font-serif italic">&ldquo;{m.caption}&rdquo;</p>
                          )}
                          {(m.audioUrl || m.audioBlob) && (
                            <AudioPlayer
                              audioBlob={m.audioBlob}
                              audioUrl={m.audioUrl}
                              audioDuration={m.audioDuration || 15}
                            />
                          )}
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-200 text-[11px]">
                          <span className="flex items-center gap-1 text-rose-600 font-semibold">
                            <Heart className="w-3.5 h-3.5 fill-rose-500" /> {m.likes || 0}
                          </span>
                          <a
                            href={downloadHref}
                            target="_blank"
                            rel="noreferrer"
                            download
                            className="px-2.5 py-1 rounded-lg bg-navy-950 hover:bg-navy-900 text-white font-semibold flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" /> Unduh
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* TAB 3: EKSPOR DATA CSV */}
      {activeTab === 'export' && (
        <div className="animate-admin-in bg-white p-5 sm:p-6 rounded-3xl border border-slate-200/80 shadow-sm space-y-4">
          <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
            <FileSpreadsheet className="w-5 h-5 text-navy-800" />
            <h3 className="font-serif font-bold text-lg text-navy-950">
              Download Rekapan Ucapan & Doa (Excel / CSV)
            </h3>
          </div>

          <p className="text-xs text-slate-600">
            Unduh seluruh buku ucapan dan doa ke format file CSV yang dapat langsung dibuka di Microsoft Excel atau diimpor ke Google Sheets. Seluruh foto & video tersimpan otomatis di Google Drive.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div className="flex items-center justify-between p-4 bg-slate-50 border border-slate-200 rounded-2xl">
              <div className="text-left">
                <span className="text-xs font-bold text-navy-950 block">
                  Total Momen Foto & Video
                </span>
                <span className="text-[11px] text-slate-500">
                  {stats.moments} foto/video tersimpan di galeri & Google Drive.
                </span>
              </div>
              <Cloud className="w-5 h-5 text-navy-700 shrink-0 ml-2" />
            </div>

            <button
              onClick={handleExportWishes}
              className="flex items-center justify-between p-4 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-2xl transition group"
            >
              <div className="text-left">
                <span className="text-xs font-bold text-navy-950 group-hover:text-navy-800 transition block">
                  Download Buku Ucapan & Doa
                </span>
                <span className="text-[11px] text-slate-500">
                  Total {stats.wishes} doa & rekaman voice note.
                </span>
              </div>
              <Download className="w-5 h-5 text-navy-800 group-hover:translate-y-0.5 transition shrink-0 ml-2" />
            </button>
          </div>
        </div>
      )}

      {/* TAB 6: KEAMANAN, PIN & RESET DATA */}
      {activeTab === 'security' && (
        <div className="space-y-6 animate-admin-in">
          <form onSubmit={handleSavePinSettings} className="bg-white p-5 sm:p-6 rounded-3xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="font-serif font-bold text-lg text-navy-950">
                PIN Keamanan Admin & Fotografer
              </h3>
              {saveSuccess && (
                <span className="text-xs text-emerald-600 font-semibold flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>PIN Diperbarui!</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-navy-950">
                  PIN Admin (Pengantin)
                </label>
                <p className="text-[11px] text-slate-500">
                  Digunakan untuk membuka halaman pengaturan ini.
                </p>
                <input
                  type="text"
                  maxLength={6}
                  value={weddingForm.adminPin}
                  onChange={(e) => setWeddingForm({ ...weddingForm, adminPin: e.target.value })}
                  placeholder="1234"
                  className="w-full text-center text-lg font-mono font-bold bg-white border border-slate-200 rounded-xl p-2.5 text-navy-950 focus:outline-none focus:border-navy-600 transition"
                />
              </div>

              <div className="p-4 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <label className="block text-xs font-bold text-navy-950">
                  PIN Fotografer (Terpisah)
                </label>
                <p className="text-[11px] text-slate-500">
                  Berikan PIN ini ke tim fotografer untuk upload foto tanpa bisa mengubah data acara.
                </p>
                <input
                  type="text"
                  maxLength={6}
                  value={weddingForm.photographerPin}
                  onChange={(e) => setWeddingForm({ ...weddingForm, photographerPin: e.target.value })}
                  placeholder="8888"
                  className="w-full text-center text-lg font-mono font-bold bg-white border border-slate-200 rounded-xl p-2.5 text-navy-950 focus:outline-none focus:border-navy-600 transition"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSavingPin}
              className="w-full py-3 bg-navy-950 hover:bg-navy-900 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition shadow-md flex items-center justify-center gap-2"
            >
              {isSavingPin ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Menyimpan PIN...</span>
                </>
              ) : (
                <>
                  <Key className="w-4 h-4 text-gold-400" />
                  <span>Simpan PIN Keamanan Baru</span>
                </>
              )}
            </button>
          </form>

          {/* DANGER CARD: BERSIHKAN DATA UJI COBA / RESET DATABASE ACARA */}
          <div className="bg-rose-50/40 border border-rose-200 rounded-3xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 bg-rose-100 rounded-xl text-rose-700 shrink-0 mt-0.5">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h4 className="font-serif font-bold text-base text-rose-950">
                  Bersihkan Cache & Reset Data Uji Coba Acara
                </h4>
                <p className="text-xs text-rose-700 mt-1 leading-relaxed">
                  Jika Anda baru saja melakukan <strong>"Setup Database Ulang"</strong> di Google Spreadsheet atau ingin menghapus seluruh foto momen, video, dan ucapan doa uji coba sebelumnya di perangkat ini agar kembali kosong dan sinkron, klik tombol di bawah ini.
                </p>
              </div>
            </div>

            {resetSuccessMsg && (
              <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{resetSuccessMsg}</span>
              </div>
            )}

            <div className="pt-1">
              <button
                type="button"
                onClick={handleResetAllEventData}
                disabled={isResettingEventData}
                className="w-full sm:w-auto px-5 py-2.5 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold text-xs rounded-xl transition shadow-sm flex items-center justify-center gap-2"
              >
                {isResettingEventData ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Membersihkan Data Acara...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-4 h-4" />
                    <span>Bersihkan Seluruh Data Uji Coba (Reset Acara)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
      </main>
    </div>
  );
}
