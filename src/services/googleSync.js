// Google Sheets & Drive Sync Service Bridge

const SETTINGS_KEY = 'hema_google_settings';
const ENV_WEBHOOK_URL = (import.meta.env?.VITE_GOOGLE_WEBHOOK_URL || '').trim();

export function hasEnvGoogleWebhook() {
  return Boolean(ENV_WEBHOOK_URL && ENV_WEBHOOK_URL.startsWith('http'));
}

export function getGoogleSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      sheetsWebhookUrl: parsed.sheetsWebhookUrl || ENV_WEBHOOK_URL || '', // URL Google Apps Script Webhook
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

// Convert Blob / File to Base64 String
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      // Result is data:mime;base64,XXXX -> split after comma
      const base64String = reader.result.split(',')[1];
      resolve(base64String);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// 1. Sync Wish & Voice Note to Google Sheet & Drive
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
      console.warn('Error converting audio blob to base64:', err);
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
    audioBase64: audioBase64, // Saved directly to Google Drive 03_Voice_Notes_Audio folder!
  };

  await fetch(settings.sheetsWebhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    mode: 'no-cors',
  });

  addAuditLog('WISH', `Ucapan dari ${wish.senderName} [${wish.type.toUpperCase()}] disinkronkan ke Sheet & Drive.`);
  return { success: true };
}

// 2. Sync Moment (Photo/Video) to Google Drive & Sheet
export async function syncMediaToGoogle(moment) {
  const settings = getGoogleSettings();
  if (!settings.sheetsWebhookUrl || !settings.sheetsWebhookUrl.startsWith('http')) {
    throw new Error('URL Webhook Google Apps Script belum dikonfigurasi.');
  }

  let fileBase64 = null;
  if (moment.fileBlob instanceof Blob) {
    try {
      fileBase64 = await blobToBase64(moment.fileBlob);
    } catch (err) {
      console.warn('Error converting media blob to base64:', err);
    }
  } else if (moment.previewUrl && moment.previewUrl.startsWith('data:')) {
    fileBase64 = moment.previewUrl.split(',')[1];
  }

  const payload = {
    action: 'UPLOAD_MEDIA',
    timestamp: moment.timestamp,
    uploaderName: moment.uploaderName,
    uploaderRole: moment.uploaderRole,
    type: moment.type,
    category: moment.category,
    caption: moment.caption,
    fileBase64: fileBase64, // Saved directly into Google Drive folder!
    mimeType: moment.type === 'video' ? 'video/mp4' : 'image/jpeg',
  };

  await fetch(settings.sheetsWebhookUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    mode: 'no-cors',
  });

  addAuditLog('MEDIA', `Media "${moment.caption || 'Foto Momen'}" di-upload oleh ${moment.uploaderName} ke Drive.`);
  return { success: true };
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

// 3. Instant 1-Click Export to CSV (Ucapan & Doa)
export function exportWishesToCSV(wishes) {
  const headers = ['ID', 'Nama Pengirim', 'Hubungan', 'Tipe', 'Durasi VN (detik)', 'Isi Pesan/Doa', 'Waktu Kirim', 'Status Sync'];
  const rows = wishes.map(w => [
    `"${w.id || ''}"`,
    `"${w.senderName || ''}"`,
    `"${w.relationship || ''}"`,
    `"${w.type === 'voice' ? 'Voice Note' : 'Teks'}"`,
    w.audioDuration || 0,
    `"${(w.message || '').replace(/"/g, '""')}"`,
    `"${w.timestamp ? new Date(w.timestamp).toLocaleString('id-ID') : '-'}"`,
    `"${w.synced ? 'Tersinkronisasi' : 'Lokal/Offline'}"`
  ]);

  const csvContent = 'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `Buku_Ucapan_HeMa_Wedding_${new Date().toISOString().slice(0,10)}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

// 4. Pull Cloud Data (2-Way Realtime Synchronization)
export async function pullCloudData() {
  const settings = getGoogleSettings();
  if (!settings.sheetsWebhookUrl || !settings.sheetsWebhookUrl.startsWith('http')) {
    return null;
  }

  try {
    const res = await fetch(`${settings.sheetsWebhookUrl}?action=GET_ALL`, {
      method: 'GET',
    });
    if (!res.ok) return null;
    const json = await res.json();
    return json;
  } catch (err) {
    console.warn('Error pulling cloud data from Google Apps Script:', err);
    return null;
  }
}

// 5. Test Koneksi Webhook Google Spreadsheet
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

  const payload = {
    action: 'TEST_CONNECTION',
    timestamp: new Date().toISOString(),
  };

  await fetch(targetUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(payload),
    mode: 'no-cors',
  });

  addAuditLog('TEST', `Tes koneksi ke Google Sheets${spreadsheetName ? ` (${spreadsheetName})` : ''} berhasil!`);
  return { success: true, pingOk, spreadsheetName };
}

// 6. Sync Event Settings (Pengantin, Tanggal, Venue, dll.) to Google Sheet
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
