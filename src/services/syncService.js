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
} from './googleSync';
import { getWeddingSettings, saveWeddingSettings } from './weddingSettings';

const RESUMABLE_THRESHOLD_BYTES = 12 * 1024 * 1024; // >= 12 MB uses Direct Google Drive Resumable Upload

class SyncService {
  constructor() {
    this.isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true;
    this.isSyncing = false;
    this.listeners = new Set();

    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => {
        this.isOnline = true;
        this.notifyListeners();
        console.log('📡 [SyncService] Online kembali! Melanjutkan antrean upload...');
        this.syncAll();
      });

      window.addEventListener('offline', () => {
        this.isOnline = false;
        this.notifyListeners();
      });

      // Auto-sync on launch so pending uploads resume automatically when user re-opens web
      if (this.isOnline) {
        setTimeout(() => this.syncAll(), 2000);
      }

      window.addEventListener('wedding-settings-updated', () => {
        if (this.isOnline) this.pullFromCloud();
      });

      window.addEventListener('wedding-url-webhook-detected', () => {
        if (this.isOnline) this.pullFromCloud();
      });

      // Realtime polling every 6 seconds
      setInterval(() => {
        if (this.isOnline && !this.isSyncing) {
          this.pullFromCloud();
        }
      }, 6000);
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
    const fileSize = item.fileBlob?.size || item.fileSize || 0;
    const isLargeVideo = item.type === 'video' && item.fileBlob instanceof Blob && fileSize >= RESUMABLE_THRESHOLD_BYTES;

    if (isLargeVideo) {
      await updateMomentFields(item.id, { uploadStatus: 'uploading' });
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
      });
      this.emitProgress(item.id, 100, 'synced');
      return;
    }

    // Standard Base64 upload (framed photo / boomerang / small video < 12MB)
    await updateMomentFields(item.id, { uploadStatus: 'uploading' });
    this.emitProgress(item.id, 30, 'uploading');
    await syncMediaToGoogle(item);
    await markMomentSynced(item.id, { clearBlob: item.type === 'video' });
    this.emitProgress(item.id, 100, 'synced');
  }

  async syncAll() {
    if (this.isSyncing || !this.isOnline) return;

    this.isSyncing = true;
    this.notifyListeners();

    try {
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
      for (const item of pendingMoments) {
        try {
          await this.syncMoment(item);
        } catch (errMedia) {
          console.warn('Gagal sync media, akan dicoba lagi otomatis:', errMedia);
          await updateMomentFields(item.id, { uploadStatus: 'pending' });
          this.emitProgress(item.id, item.uploadProgress || 0, 'pending', errMedia?.message || 'Menunggu sinyal stabil');
        }
      }

      await this.pullFromCloud();
      window.dispatchEvent(new CustomEvent('wedding-sync-completed'));
    } catch (error) {
      console.error('❌ [SyncService] Gagal saat sinkronisasi:', error);
    } finally {
      this.isSyncing = false;
      this.notifyListeners();
    }
  }

  async pullFromCloud() {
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
    }
  }
}

export const syncService = new SyncService();
