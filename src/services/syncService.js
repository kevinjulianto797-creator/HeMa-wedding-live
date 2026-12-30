import {
  getPendingWishes,
  markWishSynced,
  getPendingMoments,
  markMomentSynced,
  updateMomentFields,
  mergeCloudMoments,
  mergeCloudWishes,
} from './db';
import {
  syncWishToGoogle,
  syncMediaToGoogle,
  uploadVideoResumable,
  completeResumableUpload,
  pullCloudData,
  getGoogleSettings,
} from './googleSync';
import { getWeddingSettings, saveWeddingSettings } from './weddingSettings';

const RESUMABLE_THRESHOLD_BYTES = 12 * 1024 * 1024; // >= 12 MB uses Direct Google Drive Resumable Upload
const STUCK_LOCK_MS = 45000; // Auto-release stuck upload lock after 45s

class SyncService {
  constructor() {
    this.isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    this.isSyncing = false;
    this.isPulling = false;
    this.syncStartedAt = 0;
    this.listeners = new Set();

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.isOnline = true;
        this.notifyListeners();
        this.syncAll();
      });

      window.addEventListener('offline', () => {
        this.isOnline = false;
        this.notifyListeners();
      });

      if (this.isOnline) {
        setTimeout(() => this.syncAll(), 1500);
      }

      window.addEventListener('wedding-settings-updated', () => {
        if (this.isOnline) this.pullFromCloud();
      });

      window.addEventListener('wedding-url-webhook-detected', () => {
        if (this.isOnline) this.pullFromCloud();
      });

      // Separate polling loop so GET_ALL never blocks uploads
      setInterval(() => {
        if (this.isOnline && !this.isPulling && !this.isSyncing) {
          this.pullFromCloud();
        }
      }, 7000);
    }
  }

  subscribe(callback) {
    this.listeners.add(callback);
    callback({ isOnline: this.isOnline, isSyncing: this.isSyncing });
    return () => this.listeners.delete(callback);
  }

  notifyListeners() {
    this.listeners.forEach((cb) =>
      cb({ isOnline: this.isOnline, isSyncing: this.isSyncing })
    );
  }

  emitProgress(momentId, progress, status = 'uploading', error = '') {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('wedding-upload-progress', {
          detail: { momentId, progress, status, error },
        })
      );
    }
  }

  emitToast(type, message) {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('wedding-upload-toast', {
          detail: { type, message },
        })
      );
    }
  }

  async getPendingCount() {
    try {
      const [wishes, moments] = await Promise.all([
        getPendingWishes(),
        getPendingMoments(),
      ]);
      return {
        wishes: wishes.length,
        moments: moments.length,
        total: wishes.length + moments.length,
      };
    } catch {
      return { wishes: 0, moments: 0, total: 0 };
    }
  }

  async syncMoment(item) {
    const gSettings = getGoogleSettings();
    if (!gSettings.sheetsWebhookUrl || !gSettings.sheetsWebhookUrl.startsWith('http')) {
      throw new Error('URL Apps Script belum diatur di menu Admin (Integrasi Google).');
    }

    const fileSize = item.fileBlob?.size || item.fileSize || 0;
    const isLargeVideo = item.type === 'video' && item.fileBlob instanceof Blob && fileSize >= RESUMABLE_THRESHOLD_BYTES;

    if (isLargeVideo) {
      await updateMomentFields(item.id, { uploadStatus: 'uploading', uploadError: '' });
      this.emitProgress(item.id, item.uploadProgress || 2, 'uploading');

      const { fileId } = await uploadVideoResumable(item, {
        onProgress: (pct) => {
          this.emitProgress(item.id, pct, 'uploading');
        },
        onSessionUpdate: async (sessionPatch) => {
          await updateMomentFields(item.id, sessionPatch);
        },
      });

      const done = await completeResumableUpload(item, fileId);
      await markMomentSynced(item.id, {
        clearBlob: true,
        driveUrl: done.driveUrl,
        driveFileId: fileId,
        audioDriveUrl: done.audioDriveUrl,
      });
      this.emitProgress(item.id, 100, 'synced');
      this.emitToast('success', 'Video berhasil terkirim ke Google Drive!');
      return;
    }

    // Standard upload (framed photo / boomerang / small video < 12MB)
    await updateMomentFields(item.id, { uploadStatus: 'uploading', uploadError: '' });
    this.emitProgress(item.id, 25, 'uploading');
    window.dispatchEvent(new CustomEvent('wedding-sync-completed'));

    const res = await syncMediaToGoogle(item);
    await markMomentSynced(item.id, {
      clearBlob: item.type === 'video',
      driveUrl: res.driveUrl || undefined,
      driveFileId: res.fileId || undefined,
      audioDriveUrl: res.audioDriveUrl || undefined,
    });
    this.emitProgress(item.id, 100, 'synced');
    this.emitToast('success', 'Momen berhasil terkirim ke Google Drive!');
  }

  async syncAll({ force = false } = {}) {
    if (!this.isOnline) {
      if (force) this.emitToast('error', 'Tidak ada koneksi internet. Momen tersimpan aman & akan dikirim saat online.');
      return;
    }

    // Release stuck lock if an old request somehow lingered beyond STUCK_LOCK_MS
    if (this.isSyncing) {
      if (force || Date.now() - this.syncStartedAt > STUCK_LOCK_MS) {
        this.isSyncing = false;
      } else {
        return;
      }
    }

    const gSettings = getGoogleSettings();
    const hasWebhook = Boolean(gSettings.sheetsWebhookUrl && gSettings.sheetsWebhookUrl.startsWith('http'));

    this.isSyncing = true;
    this.syncStartedAt = Date.now();
    this.notifyListeners();

    try {
      if (!hasWebhook) {
        const pendingMoments = await getPendingMoments();
        for (const item of pendingMoments) {
          const msg = 'URL Apps Script belum diatur di menu Admin (Integrasi Google).';
          await updateMomentFields(item.id, { uploadStatus: 'error', uploadError: msg });
          this.emitProgress(item.id, 0, 'error', msg);
        }
        if (force && pendingMoments.length > 0) {
          this.emitToast('error', 'URL Apps Script belum diatur di menu Admin.');
        }
        window.dispatchEvent(new CustomEvent('wedding-sync-completed'));
        return;
      }

      // 1. Legacy standalone wishes
      const pendingWishes = await getPendingWishes();
      for (const item of pendingWishes) {
        try {
          await syncWishToGoogle(item);
          await markWishSynced(item.id);
        } catch (errWish) {
          console.warn('Gagal sync ucapan:', errWish);
        }
      }

      // 2. Pending moments (framed photos, boomerang, & resumable videos)
      const pendingMoments = await getPendingMoments();
      let successCount = 0;
      let failCount = 0;
      for (const item of pendingMoments) {
        try {
          await this.syncMoment(item);
          successCount += 1;
          // Refresh UI immediately after each item finishes!
          window.dispatchEvent(new CustomEvent('wedding-sync-completed'));
        } catch (errMedia) {
          failCount += 1;
          const msg = errMedia?.message || 'Gagal mengunggah, coba lagi.';
          console.warn('Gagal sync media:', errMedia);
          await updateMomentFields(item.id, { uploadStatus: 'error', uploadError: msg });
          this.emitProgress(item.id, 0, 'error', msg);
          window.dispatchEvent(new CustomEvent('wedding-sync-completed'));
        }
      }

      if (force && pendingMoments.length > 0 && failCount > 0 && successCount === 0) {
        this.emitToast('error', 'Upload gagal. Lihat pesan merah di bawah untuk detail.');
      }

      window.dispatchEvent(new CustomEvent('wedding-sync-completed'));
    } catch (error) {
      console.error('❌ [SyncService] Gagal saat sinkronisasi:', error);
      if (force) {
        this.emitToast('error', `Gagal sinkron: ${error?.message || 'Kesalahan internal.'}`);
      }
    } finally {
      this.isSyncing = false;
      this.notifyListeners();
    }

    // Pull cloud updates asynchronously (does NOT hold upload lock!)
    this.pullFromCloud();
  }

  async pullFromCloud() {
    if (this.isPulling || !this.isOnline) return;
    this.isPulling = true;
    try {
      const cloudData = await pullCloudData();
      if (!cloudData || cloudData.status !== 'success') return;

      let hasNewData = false;

      if (cloudData.settings && typeof cloudData.settings === 'object') {
        const local = getWeddingSettings();
        const cs = cloudData.settings;
        if (
          cs.groomName &&
          (cs.groomName !== local.groomName ||
            cs.brideName !== local.brideName ||
            cs.weddingDateFormatted !== local.weddingDateFormatted ||
            cs.venueName !== local.venueName ||
            (cs.hashtag || '') !== (local.hashtag || '') ||
            (cs.eventStatus || '') !== (local.eventStatus || '') ||
            (cs.heroBgUrl || '') !== (local.heroBgUrl || ''))
        ) {
          saveWeddingSettings({ ...local, ...cs });
          hasNewData = true;
        }
      }

      if (Array.isArray(cloudData.moments)) {
        const addedMoments = await mergeCloudMoments(cloudData.moments);
        if (addedMoments >= 0) hasNewData = true;
      }

      if (Array.isArray(cloudData.wishes)) {
        const addedWishes = await mergeCloudWishes(cloudData.wishes);
        if (addedWishes > 0) hasNewData = true;
      }

      if (hasNewData) {
        window.dispatchEvent(new CustomEvent('wedding-sync-completed'));
      }
    } catch (e) {
      console.warn('SyncService pullFromCloud error:', e);
    } finally {
      this.isPulling = false;
    }
  }
}

export const syncService = new SyncService();
