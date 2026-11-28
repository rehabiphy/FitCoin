import { NativeModules, Platform } from 'react-native';

/**
 * Reads the installed build's versionCode, versionName, and packageName dynamically
 * from the native Android PackageManager (never hardcoded in JS).
 */
const Native = Platform.OS === 'android' ? NativeModules.AxyioAppInfo : null;

export function getSyncVersionInfo() {
  // Constants come from getConstants() on some React Native setups and as plain properties on others
  const c = Native?.getConstants?.() || Native || {};
  return {
    versionCode: Number.isFinite(Number(c.versionCode)) && Number(c.versionCode) > 0 ? Number(c.versionCode) : null,
    versionName: typeof c.versionName === 'string' && c.versionName.trim() ? c.versionName.trim() : null,
    packageName: typeof c.packageName === 'string' && c.packageName.trim() ? c.packageName.trim() : null,
  };
}

const AppInfo = {
  isSupported: !!Native,

  getSyncVersionInfo,

  getVersionInfo: async () => {
    if (!Native?.getVersionInfo) {
      return getSyncVersionInfo();
    }
    const res = await Native.getVersionInfo();
    return {
      versionCode: Number.isFinite(Number(res?.versionCode)) && Number(res.versionCode) > 0 ? Number(res.versionCode) : null,
      versionName: typeof res?.versionName === 'string' && res.versionName.trim() ? res.versionName.trim() : null,
      packageName: typeof res?.packageName === 'string' && res.packageName.trim() ? res.packageName.trim() : null,
    };
  },
};

export default AppInfo;
