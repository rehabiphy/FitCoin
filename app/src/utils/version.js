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
 * Determines whether the server's latest version is higher than the installed build.
 * Compares versionCode first; when equal, compares versionName numerically.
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
