import AppSetting from '../models/AppSetting.js';

const KEY = 'appVersion';
const CACHE_MS = 15000;
const DEFAULT_PACKAGE = 'com.rehabiphy.axiyo';

export const defaultPlayStoreUrl = (packageName = DEFAULT_PACKAGE) =>
  `https://play.google.com/store/apps/details?id=${packageName}`;

let cache = null; // { value, at }

/** Default app version configuration before the admin saves anything. */
export function defaultAppVersionConfig() {
  return {
    android: {
      versionCode: 1,
      versionName: '1.0.0',
      mandatory: false,
      playStoreUrl: defaultPlayStoreUrl(),
    },
  };
}

function merge(stored = {}) {
  const base = defaultAppVersionConfig();
  const android = stored.android || {};
  const url = typeof android.playStoreUrl === 'string' ? android.playStoreUrl.trim() : '';
  return {
    android: {
      versionCode: Number.isInteger(android.versionCode) && android.versionCode >= 1 ? android.versionCode : base.android.versionCode,
      versionName: typeof android.versionName === 'string' && android.versionName.trim() ? android.versionName.trim() : base.android.versionName,
      mandatory: typeof android.mandatory === 'boolean' ? android.mandatory : base.android.mandatory,
      playStoreUrl: url || base.android.playStoreUrl,
    },
  };
}

/**
 * Compares two versionName strings (e.g. "1.0.10" vs "1.0.2", or "1.0.3-beta" vs "1.0.3").
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareVersionNames(a, b) {
  const parse = raw => {
    const cleaned = String(raw || '').trim().replace(/^v/i, '');
    if (!cleaned) {
      return { core: [0], pre: [] };
    }
    const [coreStr, ...preParts] = cleaned.split('-');
    const core = coreStr.split('.').map(part => {
      const n = Number.parseInt(part, 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    });
    const preStr = preParts.join('-').trim();
    const pre = preStr ? preStr.split('.') : [];
    return { core, pre };
  };

  const va = parse(a);
  const vb = parse(b);
  const len = Math.max(va.core.length, vb.core.length);
  for (let i = 0; i < len; i += 1) {
    const na = va.core[i] || 0;
    const nb = vb.core[i] || 0;
    if (na > nb) return 1;
    if (na < nb) return -1;
  }

  // Stable release (no pre-release) > pre-release with same numeric core
  if (va.pre.length === 0 && vb.pre.length === 0) return 0;
  if (va.pre.length === 0) return 1;
  if (vb.pre.length === 0) return -1;

  const preLen = Math.max(va.pre.length, vb.pre.length);
  for (let i = 0; i < preLen; i += 1) {
    const pa = va.pre[i];
    const pb = vb.pre[i];
    if (pa === undefined) return -1;
    if (pb === undefined) return 1;
    const na = /^\d+$/.test(pa) ? Number(pa) : null;
    const nb = /^\d+$/.test(pb) ? Number(pb) : null;
    if (na !== null && nb !== null) {
      if (na > nb) return 1;
      if (na < nb) return -1;
    } else if (pa !== pb) {
      return pa > pb ? 1 : -1;
    }
  }
  return 0;
}

/**
 * Determines whether the target (admin-configured) version is newer than the app's installed build.
 * Compares versionCode first (Android's authoritative monotonic build integer); when equal, compares versionName.
 */
export function isUpdateAvailable(target, current = {}) {
  if (!target) {
    return false;
  }
  const targetCode = Number(target.versionCode);
  const currentCode = Number(current.versionCode);
  const hasValidTargetCode = Number.isInteger(targetCode) && targetCode >= 1;
  const hasValidCurrentCode = Number.isInteger(currentCode) && currentCode >= 1;

  if (hasValidTargetCode && hasValidCurrentCode) {
    if (targetCode > currentCode) return true;
    if (targetCode < currentCode) return false;
    // Same versionCode: fall through to compare versionName if provided
    if (current.versionName) {
      return compareVersionNames(target.versionName, current.versionName) > 0;
    }
    return false;
  }

  if (current.versionName) {
    return compareVersionNames(target.versionName, current.versionName) > 0;
  }
  return false;
}

export async function getAppVersionConfig() {
  if (cache && Date.now() - cache.at < CACHE_MS) {
    return cache.value;
  }
  const doc = await AppSetting.findOne({ key: KEY }).lean();
  const value = merge(doc?.value);
  cache = { value, at: Date.now() };
  return value;
}

export async function saveAppVersionConfig(payload, adminId) {
  const value = merge(payload);
  await AppSetting.findOneAndUpdate(
    { key: KEY },
    { $set: { value, updatedBy: adminId } },
    { upsert: true, setDefaultsOnInsert: true },
  );
  cache = { value, at: Date.now() };
  return value;
}

export async function appVersionMeta() {
  const doc = await AppSetting.findOne({ key: KEY }).select('updatedAt updatedBy').populate('updatedBy', 'name email').lean();
  return doc
    ? { updatedAt: doc.updatedAt, updatedBy: doc.updatedBy ? { name: doc.updatedBy.name, email: doc.updatedBy.email } : null }
    : null;
}

/** Public check used when the mobile app opens. */
export async function checkAppVersion({ platform = 'android', versionCode, versionName } = {}) {
  const config = await getAppVersionConfig();
  const target = config[platform] || config.android;
  const updateAvailable = isUpdateAvailable(target, { versionCode, versionName });
  return {
    platform,
    latest: {
      versionCode: target.versionCode,
      versionName: target.versionName,
    },
    current: {
      versionCode: Number.isInteger(versionCode) ? versionCode : null,
      versionName: versionName || null,
    },
    updateAvailable,
    mandatory: updateAvailable ? !!target.mandatory : false,
    playStoreUrl: target.playStoreUrl || defaultPlayStoreUrl(),
  };
}
