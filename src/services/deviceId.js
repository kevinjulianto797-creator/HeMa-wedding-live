// Device identity & per-guest quota helper (5 moments per device)
const DEVICE_ID_KEY = 'hema_device_id';
const QUOTA_KEY = 'hema_moment_quota';
const LIKED_KEY = 'hema_liked_moments';
export const MAX_MOMENTS_PER_GUEST = 5;

export function getDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY);
    if (!id) {
      id = `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return 'dev_anonymous';
  }
}

export function getUsedMomentsCount() {
  try {
    const val = parseInt(localStorage.getItem(QUOTA_KEY) || '0', 10);
    return isNaN(val) ? 0 : Math.max(0, val);
  } catch {
    return 0;
  }
}

export function getRemainingMomentsCount() {
  return Math.max(0, MAX_MOMENTS_PER_GUEST - getUsedMomentsCount());
}

export function incrementUsedMomentsCount() {
  try {
    const next = getUsedMomentsCount() + 1;
    localStorage.setItem(QUOTA_KEY, String(next));
    return Math.max(0, MAX_MOMENTS_PER_GUEST - next);
  } catch {
    return MAX_MOMENTS_PER_GUEST;
  }
}

export function getLikedMomentIds() {
  try {
    const raw = localStorage.getItem(LIKED_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

export function toggleLocalLikedMoment(momentId) {
  const set = getLikedMomentIds();
  let isNowLiked = false;
  if (set.has(momentId)) {
    set.delete(momentId);
    isNowLiked = false;
  } else {
    set.add(momentId);
    isNowLiked = true;
  }
  try {
    localStorage.setItem(LIKED_KEY, JSON.stringify(Array.from(set)));
  } catch {}
  return isNowLiked;
}
