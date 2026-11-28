import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';
import AppInfo from '../native/AppInfo';
import { appVersionApi } from '../api/appVersionApi';
import { isUpdateAvailable } from '../utils/version';

const AppVersionContext = createContext(null);

export function AppVersionProvider({ children }) {
  const [updateInfo, setUpdateInfo] = useState(null);
  const [currentVersion, setCurrentVersion] = useState(() => AppInfo.getSyncVersionInfo());
  const [dismissed, setDismissed] = useState(false);
  const appStateRef = useRef(AppState.currentState);
  const checkingRef = useRef(false);

  const check = useCallback(async () => {
    if (Platform.OS !== 'android' || checkingRef.current) {
      return null;
    }
    checkingRef.current = true;
    try {
      const local = await AppInfo.getVersionInfo();
      setCurrentVersion(local);
      if (!local.versionCode && !local.versionName) {
        return null;
      }
      const res = await appVersionApi.check({
        platform: 'android',
        versionCode: local.versionCode,
        versionName: local.versionName,
      });
      const available =
        typeof res?.updateAvailable === 'boolean'
          ? res.updateAvailable && isUpdateAvailable(res.latest, local)
          : isUpdateAvailable(res?.latest, local);

      setUpdateInfo({
        ...res,
        updateAvailable: available,
        mandatory: available ? !!res?.mandatory : false,
      });
      return res;
    } catch {
      return null; // offline or transient server error: don't block the user
    } finally {
      checkingRef.current = false;
    }
  }, []);

  // Check immediately as soon as the app opens
  useEffect(() => {
    check();
  }, [check]);

  // Re-check whenever the app returns to foreground (e.g., returning from Play Store)
  useEffect(() => {
    const sub = AppState.addEventListener('change', nextState => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;
      if (prev.match(/inactive|background/) && nextState === 'active') {
        check();
      }
    });
    return () => sub.remove();
  }, [check]);

  const dismiss = useCallback(() => {
    if (updateInfo?.mandatory) {
      return;
    }
    setDismissed(true);
  }, [updateInfo?.mandatory]);

  const openPlayStore = useCallback(async () => {
    const pkg = currentVersion?.packageName || 'com.rehabiphy.axiyo';
    const marketUrl = `market://details?id=${encodeURIComponent(pkg)}`;
    const webUrl = updateInfo?.playStoreUrl || `https://play.google.com/store/apps/details?id=${encodeURIComponent(pkg)}`;
    try {
      await Linking.openURL(marketUrl);
    } catch {
      await Linking.openURL(webUrl).catch(() => {});
    }
  }, [currentVersion?.packageName, updateInfo?.playStoreUrl]);

  const value = useMemo(() => {
    const available = !!updateInfo?.updateAvailable;
    const mandatory = available && !!updateInfo?.mandatory;
    const visible = available && (mandatory || !dismissed);
    return {
      updateInfo,
      currentVersion,
      available,
      mandatory,
      visible,
      dismiss,
      openPlayStore,
      recheck: check,
    };
  }, [updateInfo, currentVersion, dismissed, dismiss, openPlayStore, check]);

  return <AppVersionContext.Provider value={value}>{children}</AppVersionContext.Provider>;
}

export function useAppVersion() {
  const ctx = useContext(AppVersionContext);
  if (!ctx) {
    throw new Error('useAppVersion must be used inside <AppVersionProvider>');
  }
  return ctx;
}
