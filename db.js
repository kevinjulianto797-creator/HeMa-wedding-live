import { openDB } from 'idb';

const DB_NAME = 'hema_wedding_offline_db';
const DB_VERSION = 1;

export async function initDB() {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db) {
      // 1. Store for wishes (legacy / summary export)
      if (!db.objectStoreNames.contains('wishes')) {
        const wishStore = db.createObjectStore('wishes', { keyPath: 'id' });
        wishStore.createIndex('synced', 'synced');
        wishStore.createIndex('timestamp', 'timestamp');
      }

      // 2. Store for moments (framed photos, boomerang, videos + embedded wish & privacy)
      if (!db.objectStoreNames.contains('moments')) {
        const momentStore = db.createObjectStore('moments', { keyPath: 'id' });
        momentStore.createIndex('synced', 'synced');
        momentStore.createIndex('timestamp', 'timestamp');
      }

      // 3. Store for general app state
      if (!db.objectStoreNames.contains('app_state')) {
        db.createObjectStore('app_state', { keyPath: 'key' });
      }
    },
  });
}

// --- WISHES OPERATIONS (kept for compatibility / export) ---
export async function saveWish(wish) {
  const db = await initDB();
  const item = {
    id: wish.id || `wsh_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
    senderName: wish.senderName || 'Anonim',
    relationship: wish.relationship || 'Tamu Acara',
    message: wish.message || '',
    type: wish.type || 'text',
    audioBlob: wish.audioBlob || null,
    audioUrl: wish.audioUrl || null,
    audioDuration: wish.audioDuration || 0,
    timestamp: wish.timestamp || new Date().toISOString(),
    synced: wish.synced ?? false,
  };
  await db.put('wishes', item);
  return item;
}

export async function getPendingWishes() {
  const db = await initDB();
  const tx = db.transaction('wishes', 'readonly');
  return tx.store.index('synced').getAll(false);
}

export async function getAllWishes() {
  const db = await initDB();
  const all = await db.getAll('wishes');
  return all.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
}

export async function markWishSynced(id) {
  const db = await initDB();
  const item = await db.get('wishes', id);
  if (item) {
    item.synced = true;
    await db.put('wishes', item);
  }
}

// --- MOMENTS (FRAMED PHOTOS, BOOMERANG, VIDEOS) ---
export async function saveMoment(moment) {
  const db = await initDB();
  const momentId = moment.momentId || moment.id || `mmt_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
  const item = {
    id: momentId,
    momentId,
    caption: moment.caption || '',
    uploaderName: moment.uploaderName || 'Anonim',
    uploaderRole: moment.uploaderRole || 'guest',
    type: moment.type || 'photo', // 'photo' | 'boomerang' | 'video'
    category: moment.category || 'Momen Bahagia',
    layout: moment.layout || (moment.type === 'photo' ? 'polaroid' : 'single'), // 'polaroid' | 'strip2' | 'single'
    frameTheme: moment.frameTheme || 'dark', // 'white' | 'dark' | 'none'
    filterEffect: moment.filterEffect || 'original',
    visibility: moment.visibility === 'private' ? 'private' : 'public',
    deviceId: moment.deviceId || '',
    fileBlob: moment.fileBlob || null,
    fileName: moment.fileName || '',
    mimeType: moment.mimeType || (moment.type === 'photo' ? 'image/jpeg' : 'video/mp4'),
    fileSize: moment.fileSize || (moment.fileBlob?.size || 0),
    previewUrl: moment.previewUrl || '',
    thumbnailUrl: moment.thumbnailUrl || '',
    driveFileId: moment.driveFileId || '',
    // Attached wish (voice note)
    audioBlob: moment.audioBlob || null,
    audioUrl: moment.audioUrl || null,
    audioDuration: moment.audioDuration || 0,
    // Resumable upload state
    resumableUploadUrl: moment.resumableUploadUrl || '',
    uploadOffset: Number(moment.uploadOffset || 0),
    uploadProgress: Number(moment.uploadProgress || 0),
    uploadStatus: moment.uploadStatus || (moment.synced ? 'synced' : 'pending'), // 'pending' | 'uploading' | 'error' | 'synced'
    uploadError: moment.uploadError || '',
    likes: Number(moment.likes || 0),
    timestamp: moment.timestamp || new Date().toISOString(),
    synced: moment.synced ?? false,
  };
  await db.put('moments', item);
  return item;
}

export async function updateMomentFields(id, patch) {
  const db = await initDB();
  const existing = await db.get('moments', id);
  if (!existing) return null;
  const updated = { ...existing, ...patch };
  await db.put('moments', updated);
  return updated;
}

export async function getPendingMoments() {
  const db = await initDB();
  const tx = db.transaction('moments', 'readonly');
  return tx.store.index('synced').getAll(false);
}

export async function getAllMoments() {
  const db = await initDB();
  const all = await db.getAll('moments');
  return all.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
}

export async function markMomentSynced(id, extra = {}) {
  const db = await initDB();
  const item = await db.get('moments', id);
  if (item) {
    item.synced = true;
    item.uploadStatus = 'synced';
    item.uploadProgress = 100;
    item.uploadError = '';
    item.resumableUploadUrl = '';
    item.uploadOffset = 0;
    // Free large local binary blob once safely uploaded to Google Drive!
    if (extra.clearBlob) {
      item.fileBlob = null;
      item.audioBlob = null;
    }
    if (extra.driveUrl) {
      item.previewUrl = extra.driveUrl;
    }
    if (extra.driveFileId) {
      item.driveFileId = extra.driveFileId;
    }
    if (extra.audioDriveUrl && extra.audioDriveUrl !== '-' && !item.audioUrl) {
      item.audioUrl = extra.audioDriveUrl;
    }
    await db.put('moments', item);
    return item;
  }
  return null;
}

export async function updateMomentLikes(id, increment = 1) {
  const db = await initDB();
  const item = await db.get('moments', id);
  if (item) {
    item.likes = Math.max(0, Number(item.likes || 0) + increment);
    await db.put('moments', item);
    return item.likes;
  }
  return 0;
}

// --- APP STATE ---
export async function setAppState(key, value) {
  const db = await initDB();
  await db.put('app_state', { key, value });
}

export async function getAppState(key) {
  const db = await initDB();
  const record = await db.get('app_state', key);
  return record ? record.value : null;
}

// --- CLOUD MERGE OPERATIONS (2-Way Realtime Sync) ---
export async function mergeCloudMoments(cloudMoments) {
  if (!Array.isArray(cloudMoments)) return 0;
  const db = await initDB();
  const localMoments = await db.getAll('moments');

  // Keep any local unsynced/pending/uploading moments untouched
  const pendingLocal = localMoments.filter((m) => m.synced === false);
  const pendingIds = new Set(pendingLocal.map((m) => m.momentId || m.id));

  const localMap = new Map();
  for (const lm of localMoments) {
    if (lm.momentId) localMap.set(lm.momentId, lm);
    if (lm.id) localMap.set(lm.id, lm);
    if (lm.previewUrl) localMap.set(lm.previewUrl, lm);
  }

  const cloudMap = new Map();
  for (const cm of cloudMoments) {
    const mId = cm.momentId || cm.id || `mmt_cloud_${cm.timestamp}_${cm.uploaderName}`;
    if (pendingIds.has(mId)) continue;

    const existingLocal = localMap.get(mId) || localMap.get(cm.previewUrl);
    const keepLocalPreview =
      existingLocal?.previewUrl &&
      (existingLocal.previewUrl.startsWith('data:') || existingLocal.previewUrl.startsWith('blob:'));

    cloudMap.set(mId, {
      id: mId,
      momentId: mId,
      caption: cm.caption || '',
      uploaderName: cm.uploaderName || 'Anonim',
      uploaderRole: cm.uploaderRole || 'guest',
      type: cm.type || existingLocal?.type || 'photo',
      category: cm.category || 'Momen Bahagia',
      layout: cm.layout || existingLocal?.layout || (cm.type === 'photo' ? 'polaroid' : 'single'),
      frameTheme: cm.frameTheme || existingLocal?.frameTheme || 'dark',
      visibility: cm.visibility === 'private' ? 'private' : 'public',
      deviceId: cm.deviceId || existingLocal?.deviceId || '',
      previewUrl: keepLocalPreview ? existingLocal.previewUrl : (cm.previewUrl || existingLocal?.previewUrl || ''),
      thumbnailUrl: cm.thumbnailUrl || existingLocal?.thumbnailUrl || '',
      driveFileId: cm.driveFileId || existingLocal?.driveFileId || '',
      fileBlob: null,
      audioBlob: existingLocal?.audioBlob || null,
      audioUrl: cm.audioUrl || existingLocal?.audioUrl || null,
      audioDuration: Number(cm.audioDuration || existingLocal?.audioDuration || 0),
      likes: Number(cm.likes ?? existingLocal?.likes ?? 0),
      timestamp: cm.timestamp || new Date().toISOString(),
      uploadProgress: 100,
      uploadStatus: 'synced',
      synced: true,
    });
  }

  const tx = db.transaction('moments', 'readwrite');
  await tx.store.clear();
  for (const pm of pendingLocal) {
    await tx.store.put(pm);
  }
  for (const cm of cloudMap.values()) {
    await tx.store.put(cm);
  }
  await tx.done;

  return cloudMap.size;
}

export async function mergeCloudWishes(cloudWishes) {
  if (!Array.isArray(cloudWishes)) return 0;
  const db = await initDB();
  const localWishes = await db.getAll('wishes');
  const pendingLocal = localWishes.filter((w) => w.synced === false);

  const cloudMap = new Map();
  for (const cw of cloudWishes) {
    const key = cw.id || `${cw.timestamp}_${cw.senderName}`;
    cloudMap.set(key, {
      id: key,
      senderName: cw.senderName || 'Anonim',
      relationship: cw.relationship || 'Tamu Acara',
      message: cw.message || '',
      type: cw.type || (cw.audioUrl ? 'voice' : 'text'),
      audioBlob: null,
      audioUrl: cw.audioUrl || null,
      audioDuration: Number(cw.audioDuration || 0),
      timestamp: cw.timestamp || new Date().toISOString(),
      synced: true,
    });
  }

  const tx = db.transaction('wishes', 'readwrite');
  await tx.store.clear();
  for (const pw of pendingLocal) {
    await tx.store.put(pw);
  }
  for (const cw of cloudMap.values()) {
    await tx.store.put(cw);
  }
  await tx.done;

  return cloudMap.size;
}

// Reset / Bersihkan seluruh data lokal
export async function clearAllEventData() {
  const db = await initDB();
  const tx = db.transaction(['moments', 'wishes', 'app_state'], 'readwrite');
  await tx.objectStore('moments').clear();
  await tx.objectStore('wishes').clear();
  await tx.objectStore('app_state').clear();
  await tx.done;

  localStorage.removeItem('hema_moment_quota');
  localStorage.removeItem('hema_guest_upload_quota');
  localStorage.removeItem('hema_sync_logs');
  localStorage.removeItem('hema_liked_moments');

  window.dispatchEvent(new CustomEvent('wedding-sync-completed'));
  return true;
}

export async function deleteMomentById(id) {
  const db = await initDB();
  await db.delete('moments', id);
  window.dispatchEvent(new CustomEvent('wedding-sync-completed'));
  return true;
}

export async function clearPendingDrafts() {
  const db = await initDB();
  const moments = await db.getAll('moments');
  const wishes = await db.getAll('wishes');

  const tx = db.transaction(['moments', 'wishes'], 'readwrite');
  for (const m of moments) {
    if (m.synced === false) await tx.objectStore('moments').delete(m.id);
  }
  for (const w of wishes) {
    if (w.synced === false) await tx.objectStore('wishes').delete(w.id);
  }
  await tx.done;

  window.dispatchEvent(new CustomEvent('wedding-sync-completed'));
  return true;
}
