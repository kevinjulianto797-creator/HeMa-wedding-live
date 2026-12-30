// Google Sheets & Drive Sync Service Bridge (Base64 + Direct Resumable Upload)

const SETTINGS_KEY = 'hema_google_settings';
const ENV_WEBHOOK_URL = (import.meta.env?.VITE_GOOGLE_WEBHOOK_URL || '').trim();
const RESUMABLE_CHUNK_SIZE = 5 * 1024 * 1024; // 5 MB (multiple of 256 KB, required by Google Drive)
const UPLOAD_TIMEOUT_MS = 35000; // 35s strict timeout for standard uploads
const PULL_TIMEOUT_MS = 15000; // 15s strict timeout for cloud polling

async function fetchWithTimeout(url, options = {}, timeoutMs = UPLOAD_TIMEOUT_MS, label = 'Permintaan') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error(`Waktu ${label} habis (${Math.round(timeoutMs / 1000)} detik). Periksa sinyal atau versi Web App Apps Script.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

async function parseAppsScriptPostResponse(res) {
  const text = await res.text().catch(() => '');
  if (!text) return { status: 'success' };
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // HTML response usually means wrong URL, permissions not "Anyone", or login page
    if (text.includes('ServiceLogin') || text.includes('accounts.google.com')) {
      throw new Error('Akses Apps Script ditolak. Pastikan "Who has access" diset ke "Siapa saja (Anyone)".');
    }
    throw new Error('Balasan Google Apps Script tidak valid. Pastikan memakai URL Web App (/exec).');
  }
  if (json.status === 'unknown_action') {
    throw new Error('Kode Apps Script versi lama. Salin ulang google-apps-script.js lalu Deploy Versi Baru.');
  }
  if (json.status === 'error') {
    throw new Error(json.message || 'Google Apps Script mengembalikan error.');
  }
  return json;
}

export function hasEnvGoogleWebhook() {
  return Boolean(ENV_WEBHOOK_URL && ENV_WEBHOOK_URL.startsWith('http'));
}

export function getGoogleSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      sheetsWebhookUrl: (parsed.sheetsWebhookUrl || ENV_WEBHOOK_URL || '').trim(),
      driveFolderId: parsed.driveFolderId || '',
      autoSyncToDrive: parsed.autoSyncToDrive ?? true,
      lastSyncTimestamp: parsed.lastSyncTimestamp || null,
    };
  } catch {
    return {
      sheetsWebhookUrl: ENV_WEBHOOK_URL || '',
      driveFolderId: '',
      autoSyncToDrive: true,
      lastSyncTimestamp: null,
    };
  }
}

export function saveGoogleSettings(settings) {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// 1. Sync Wish standalone (kept for legacy Wishes page)
export async function syncWishToGoogle(wish) {
  const settings = getGoogleSettings();
  if (!settings.sheetsWebhookUrl || !settings.sheetsWebhookUrl.startsWith('http')) {
    throw new Error('URL Webhook Google Apps Script belum dikonfigurasi.');
  }

  let audioBase64 = null;
  if (wish.audioBlob instanceof Blob) {
    try {
      audioBase64 = await blobToBase64(wish.audioBlob);
    } catch (err) {
      console.warn('Error converting audio blob:', err);
    }
  }

  const payload = {
    action: 'NEW_WISH',
    timestamp: wish.timestamp,
    senderName: wish.senderName,
    relationship: wish.relationship,
    type: wish.type,
    message: wish.message,
    audioDuration: wish.audioDuration,
    audioBase64,
  };

  const res = await fetchWithTimeout(
    settings.sheetsWebhookUrl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    },
    UPLOAD_TIMEOUT_MS,
    'kirim ucapan'
  );
  await parseAppsScriptPostResponse(res);

  addAuditLog('WISH', `Ucapan dari ${wish.senderName} disinkronkan.`);
  return { success: true };
}

// 2. Sync Moment (Framed Photo / Boomerang / Small Video) via Base64
export async function syncMediaToGoogle(moment) {
  const settings = getGoogleSettings();
  if (!settings.sheetsWebhookUrl || !settings.sheetsWebhookUrl.startsWith('http')) {
    throw new Error('URL Webhook Google Apps Script belum dikonfigurasi.');
  }

  let fileBase64 = null;
  if (moment.fileBlob instanceof Blob) {
    fileBase64 = await blobToBase64(moment.fileBlob);
  } else if (moment.previewUrl && moment.previewUrl.startsWith('data:')) {
    fileBase64 = moment.previewUrl.split(',')[1];
  }

  let audioBase64 = null;
  let audioMimeType = '';
  if (moment.audioBlob instanceof Blob) {
    try {
      audioBase64 = await blobToBase64(moment.audioBlob);
      audioMimeType = moment.audioBlob.type || 'audio/webm';
    } catch (err) {
      console.warn('Error converting voice wish blob:', err);
    }
  } else if (moment.audioUrl && moment.audioUrl.startsWith('data:')) {
    const parts = moment.audioUrl.split(',');
    const mimeMatch = parts[0].match(/data:([^;]+)/);
    audioMimeType = mimeMatch ? mimeMatch[1] : 'audio/webm';
    audioBase64 = parts[1] || null;
  }

  const mimeType = moment.mimeType || (
    moment.type === 'photo' ? 'image/jpeg' : (moment.fileBlob?.type || 'video/mp4')
  );

  const payload = {
    action: 'UPLOAD_MEDIA',
    momentId: moment.momentId || moment.id,
    timestamp: moment.timestamp,
    uploaderName: moment.uploaderName,
    uploaderRole: moment.uploaderRole || 'guest',
    type: moment.type || 'photo',
    category: moment.category || 'Momen Bahagia',
    caption: moment.caption || '',
    layout: moment.layout || 'polaroid',
    frameTheme: moment.frameTheme || 'dark',
    visibility: moment.visibility || 'public',
    deviceId: moment.deviceId || '',
    likes: Number(moment.likes || 0),
    fileBase64,
    mimeType,
    audioBase64,
    audioMimeType,
    audioDuration: Number(moment.audioDuration || 0),
  };

  const res = await fetchWithTimeout(
    settings.sheetsWebhookUrl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    },
    UPLOAD_TIMEOUT_MS,
    'upload momen'
  );
  const json = await parseAppsScriptPostResponse(res);

  addAuditLog('MEDIA', `Momen (${moment.type}) dari ${moment.uploaderName} berhasil disimpan di Google Drive.`);
  return {
    success: true,
    driveUrl: json.driveUrl || '',
    fileId: json.fileId || '',
    audioDriveUrl: json.audioDriveUrl || '',
  };
}

// 3. Direct Google Drive Resumable Upload (for large videos up to 5 min)
export async function initResumableUpload(moment) {
  const settings = getGoogleSettings();
  if (!settings.sheetsWebhookUrl || !settings.sheetsWebhookUrl.startsWith('http')) {
    throw new Error('URL Webhook Google Apps Script belum dikonfigurasi.');
  }

  const file = moment.fileBlob;
  if (!(file instanceof Blob)) {
    throw new Error('File video lokal tidak ditemukan untuk di-upload.');
  }

  const ext = (file.type || '').includes('webm') ? '.webm' : ((file.type || '').includes('quicktime') ? '.mov' : '.mp4');
  const safeName = (moment.uploaderName || 'Anonim').replace(/[^a-zA-Z0-9]/g, '_').slice(0, 20);
  const fileName = moment.fileName || `VIDEO_${safeName}_${Date.now()}${ext}`;
  const mimeType = moment.mimeType || file.type || 'video/mp4';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const sep = settings.sheetsWebhookUrl.includes('?') ? '&' : '?';
  const params = new URLSearchParams({
    action: 'INIT_RESUMABLE_UPLOAD',
    fileName,
    mimeType,
    fileSize: String(file.size),
    origin,
    uploaderRole: moment.uploaderRole || 'guest',
  });

  const res = await fetch(`${settings.sheetsWebhookUrl}${sep}${params.toString()}`, {
    method: 'GET',
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} saat membuat sesi upload Google Drive.`);
  }
  const json = await res.json();
  if (json.status !== 'success' || !json.uploadUrl) {
    throw new Error(json.message || 'Apps Script gagal mengembalikan URL sesi Google Drive.');
  }
  return { uploadUrl: json.uploadUrl, fileName, mimeType };
}

// Upload video Blob in resumable 5 MB chunks directly to Google Drive
export async function uploadVideoResumable(moment, { onProgress, onSessionUpdate } = {}) {
  const file = moment.fileBlob;
  if (!(file instanceof Blob)) {
    throw new Error('File video tidak tersedia di memori perangkat.');
  }

  let uploadUrl = moment.resumableUploadUrl || '';
  let offset = Number(moment.uploadOffset || 0);
  const totalSize = file.size;
  const mimeType = moment.mimeType || file.type || 'video/mp4';

  // Init session if missing
  if (!uploadUrl) {
    const session = await initResumableUpload(moment);
    uploadUrl = session.uploadUrl;
    offset = 0;
    if (onSessionUpdate) {
      await onSessionUpdate({ resumableUploadUrl: uploadUrl, uploadOffset: 0, fileName: session.fileName, mimeType: session.mimeType });
    }
  } else {
    // Query Drive for the actual last received byte (resume safely after reconnect!)
    try {
      const probe = await fetch(uploadUrl, {
        method: 'PUT',
        headers: { 'Content-Range': `bytes */${totalSize}` },
      });
      if (probe.status === 200 || probe.status === 201) {
        const doneJson = await probe.json();
        return { fileId: doneJson.id, uploadUrl };
      }
      if (probe.status === 308) {
        const rangeHeader = probe.headers.get('Range');
        if (rangeHeader) {
          const match = rangeHeader.match(/bytes=0-(\d+)/);
          if (match) offset = Number(match[1]) + 1;
        }
      } else if (probe.status === 404 || probe.status === 410) {
        // Expired session -> restart fresh
        const session = await initResumableUpload(moment);
        uploadUrl = session.uploadUrl;
        offset = 0;
        if (onSessionUpdate) {
          await onSessionUpdate({ resumableUploadUrl: uploadUrl, uploadOffset: 0 });
        }
      }
    } catch (probeErr) {
      console.warn('Resume probe warning, continuing from saved offset:', probeErr);
    }
  }

  // Upload chunks sequentially until complete
  while (offset < totalSize) {
    const end = Math.min(offset + RESUMABLE_CHUNK_SIZE, totalSize);
    const chunk = file.slice(offset, end);

    const res = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': mimeType,
        'Content-Range': `bytes ${offset}-${end - 1}/${totalSize}`,
      },
      body: chunk,
    });

    if (res.status === 200 || res.status === 201) {
      const data = await res.json();
      if (onProgress) onProgress(100);
      return { fileId: data.id, uploadUrl };
    }

    if (res.status === 308) {
      const rangeHeader = res.headers.get('Range');
      if (rangeHeader) {
        const match = rangeHeader.match(/bytes=0-(\d+)/);
        offset = match ? Number(match[1]) + 1 : end;
      } else {
        offset = end;
      }
      const pct = Math.min(99, Math.round((offset / totalSize) * 100));
      if (onSessionUpdate) {
        await onSessionUpdate({ resumableUploadUrl: uploadUrl, uploadOffset: offset, uploadProgress: pct });
      }
      if (onProgress) onProgress(pct);
    } else if (res.status === 404 || res.status === 410) {
      // Session expired mid-way -> reset URL so caller/next retry re-inits
      if (onSessionUpdate) {
        await onSessionUpdate({ resumableUploadUrl: '', uploadOffset: 0, uploadProgress: 0 });
      }
      throw new Error('Sesi upload Google Drive kedaluwarsa, akan dimulai ulang saat sinkron berikutnya.');
    } else {
      throw new Error(`Upload potongan gagal (HTTP ${res.status}). Akan dilanjutkan otomatis saat sinyal stabil.`);
    }
  }

  throw new Error('Upload selesai namun Google Drive tidak mengembalikan ID file.');
}

export async function completeResumableUpload(moment, fileId) {
  const settings = getGoogleSettings();
  if (!settings.sheetsWebhookUrl || !settings.sheetsWebhookUrl.startsWith('http')) {
    throw new Error('URL Webhook Google Apps Script belum dikonfigurasi.');
  }

  let audioBase64 = null;
  let audioMimeType = '';
  if (moment.audioBlob instanceof Blob) {
    try {
      audioBase64 = await blobToBase64(moment.audioBlob);
      audioMimeType = moment.audioBlob.type || 'audio/webm';
    } catch {}
  } else if (moment.audioUrl && moment.audioUrl.startsWith('data:')) {
    const parts = moment.audioUrl.split(',');
    const mimeMatch = parts[0].match(/data:([^;]+)/);
    audioMimeType = mimeMatch ? mimeMatch[1] : 'audio/webm';
    audioBase64 = parts[1] || null;
  }

  const payload = {
    action: 'COMPLETE_MEDIA_UPLOAD',
    fileId,
    momentId: moment.momentId || moment.id,
    timestamp: moment.timestamp,
    uploaderName: moment.uploaderName,
    uploaderRole: moment.uploaderRole || 'guest',
    category: moment.category || 'Video Momen',
    caption: moment.caption || '',
    type: moment.type || 'video',
    layout: moment.layout || 'single',
    frameTheme: moment.frameTheme || 'dark',
    visibility: moment.visibility || 'public',
    deviceId: moment.deviceId || '',
    audioBase64,
    audioMimeType,
    audioDuration: Number(moment.audioDuration || 0),
  };

  const res = await fetchWithTimeout(
    settings.sheetsWebhookUrl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    },
    20000,
    'konfirmasi upload video'
  );
  const json = await parseAppsScriptPostResponse(res);

  addAuditLog('VIDEO', `Video "${moment.uploaderName}" berhasil di-upload ke Google Drive.`);
  return {
    success: true,
    driveUrl: json.driveUrl || `https://drive.google.com/file/d/${fileId}/preview`,
    fileId,
    audioDriveUrl: json.audioDriveUrl || '',
  };
}

// 4. Sync Like Count to Google Sheet
export async function syncMomentLikeToGoogle(momentId, delta = 1) {
  const settings = getGoogleSettings();
  if (!settings.sheetsWebhookUrl || !settings.sheetsWebhookUrl.startsWith('http') || !momentId) {
    return { success: false };
  }
  try {
    const sep = settings.sheetsWebhookUrl.includes('?') ? '&' : '?';
    const res = await fetch(`${settings.sheetsWebhookUrl}${sep}action=TOGGLE_LIKE&momentId=${encodeURIComponent(momentId)}&delta=${delta}`);
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('Like sync warning:', err);
  }
  return { success: false };
}

// 5. Upload Hero Background Image from Admin
export async function uploadHeroBgToGoogle(file) {
  const settings = getGoogleSettings();
  if (!settings.sheetsWebhookUrl || !settings.sheetsWebhookUrl.startsWith('http')) {
    throw new Error('URL Webhook Google Apps Script belum dikonfigurasi di tab Integrasi Google.');
  }

  const fileBase64 = await blobToBase64(file);
  const payload = {
    action: 'UPLOAD_HERO_BG',
    fileBase64,
    mimeType: file.type || 'image/jpeg',
  };

  const res = await fetchWithTimeout(
    settings.sheetsWebhookUrl,
    {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
    },
    UPLOAD_TIMEOUT_MS,
    'upload foto background'
  );
  const json = await parseAppsScriptPostResponse(res);

  addAuditLog('SETTINGS', 'Foto background hero diunggah ke Google Drive.');
  return { success: true, heroBgUrl: json.heroBgUrl || '' };
}

// Helper: Audit Log
function addAuditLog(type, message) {
  try {
    const logs = JSON.parse(localStorage.getItem('hema_sync_logs') || '[]');
    logs.unshift({
      id: Date.now(),
      type,
      message,
      timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    });
    localStorage.setItem('hema_sync_logs', JSON.stringify(logs.slice(0, 50)));
  } catch (e) {
    console.error(e);
  }
}

export function getSyncLogs() {
  try {
    return JSON.parse(localStorage.getItem('hema_sync_logs') || '[]');
  } catch {
    return [];
  }
}

// 6. Export Wishes to CSV
export function exportWishesToCSV(wishes) {
  const headers = ['ID', 'Nama Pengirim', 'Hubungan/Visibilitas', 'Tipe', 'Durasi VN (detik)', 'Isi Pesan/Doa', 'Waktu Kirim', 'Status Sync'];
  const rows = wishes.map((w) => [
    `"${w.id || ''}"`,
    `"${w.senderName || ''}"`,
    `"${w.relationship || ''}"`,
    `"${w.type === 'voice' ? 'Voice Note' : 'Teks'}"`,
    w.audioDuration || 0,
    `"${(w.message || '').replace(/"/g, '""')}"`,
    `"${w.timestamp ? new Date(w.timestamp).toLocaleString('id-ID') : '-'}"`,
    `"${w.synced ? 'Tersinkronisasi' : 'Lokal/Offline'}"`,
  ]);

  const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `Buku_Ucapan_HeMa_Wedding_${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// 7. Pull Cloud Data (2-Way Realtime Synchronization)
export async function pullCloudData() {
  const settings = getGoogleSettings();
  if (!settings.sheetsWebhookUrl || !settings.sheetsWebhookUrl.startsWith('http')) {
    return null;
  }

  try {
    const sep = settings.sheetsWebhookUrl.includes('?') ? '&' : '?';
    const res = await fetchWithTimeout(
      `${settings.sheetsWebhookUrl}${sep}action=GET_ALL`,
      { method: 'GET' },
      PULL_TIMEOUT_MS,
      'sinkron data'
    );
    if (!res.ok) return null;
    return await res.json();
  } catch (err) {
    console.warn('Error pulling cloud data from Google Apps Script:', err);
    return null;
  }
}

// 8. Test Koneksi Webhook Google Spreadsheet
export async function testGoogleConnection(url) {
  const settings = getGoogleSettings();
  const targetUrl = (url || settings.sheetsWebhookUrl || '').trim();
  if (!targetUrl || !targetUrl.startsWith('http')) {
    throw new Error('URL Webhook Google Apps Script belum diisi.');
  }
  if (!targetUrl.includes('/exec')) {
    throw new Error('URL harus berupa Web App URL yang berakhiran "/exec" (bukan link Library atau editor Apps Script).');
  }

  let pingOk = false;
  let spreadsheetName = '';
  try {
    const sep = targetUrl.includes('?') ? '&' : '?';
    const pingRes = await fetch(`${targetUrl}${sep}action=PING`, { method: 'GET' });
    if (pingRes.ok) {
      const pingJson = await pingRes.json().catch(() => null);
      if (pingJson && pingJson.status === 'success') {
        pingOk = true;
        spreadsheetName = pingJson.spreadsheetName || '';
      }
    }
  } catch (err) {
    console.warn('PING check warning, proceeding with POST test:', err);
  }

  await fetch(targetUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ action: 'TEST_CONNECTION', timestamp: new Date().toISOString() }),
    mode: 'no-cors',
  });

  addAuditLog('TEST', `Tes koneksi ke Google Sheets${spreadsheetName ? ` (${spreadsheetName})` : ''} berhasil!`);
  return { success: true, pingOk, spreadsheetName };
}

// 9. Sync Event Settings (Pengantin, Tanggal, Venue, Hashtag, Hero BG, dll.)
export async function syncEventSettingsToGoogle(eventSettings) {
  const settings = getGoogleSettings();
  if (!settings.sheetsWebhookUrl || !settings.sheetsWebhookUrl.startsWith('http')) {
    return { success: false, message: 'URL Webhook belum diisi' };
  }

  const payload = {
    action: 'SAVE_EVENT_SETTINGS',
    settings: {
      groomName: eventSettings.groomName || 'Pengantin Pria',
      brideName: eventSettings.brideName || 'Pengantin Wanita',
      coupleTitle: eventSettings.coupleTitle || `${eventSettings.groomName || ''} & ${eventSettings.brideName || ''}`,
      initials: eventSettings.initials || 'W',
      hashtag: eventSettings.hashtag || '',
      eventStatus: eventSettings.eventStatus || 'Acara sedang berlangsung!',
      heroBgUrl: eventSettings.heroBgUrl || '',
      weddingDateFormatted: eventSettings.weddingDateFormatted || '',
      weddingDateRaw: eventSettings.weddingDateRaw || '',
      venueName: eventSettings.venueName || '',
      venueAddress: eventSettings.venueAddress || '',
      akadTime: eventSettings.akadTime || '',
      receptionTime: eventSettings.receptionTime || '',
      welcomeMessage: eventSettings.welcomeMessage || '',
    },
  };

  try {
    await fetch(settings.sheetsWebhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      mode: 'no-cors',
    });
    addAuditLog('SETTINGS', `Informasi acara (${payload.settings.coupleTitle}) disinkronkan ke Google Spreadsheet.`);
    return { success: true };
  } catch (err) {
    console.warn('Gagal sync event settings to Google:', err);
    return { success: false, error: err };
  }
}
