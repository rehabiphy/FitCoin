import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { authApi, userApi } from '../api/authApi';
import { setSessionExpiredHandler } from '../api/apiClient';
import { clearSession, getRefreshToken, loadSession, saveSession } from '../services/tokenStorage';
import { getGoogleIdToken, googleSignOut } from '../services/googleAuth';
import StepCounter from '../native/StepCounter';
import RideTracker from '../native/RideTracker';
import { currentPushToken, registerForPush, stopPush } from '../services/push';

const AuthContext = createContext(null);

/**
 * status: 'loading' while restoring a saved session, then 'signedIn' or 'signedOut'.
 * RootNavigator switches between the auth screens and the app based on this.
 */
export function AuthProvider({ children }) {
  const [status, setStatus] = useState('loading');
  const [user, setUser] = useState(null);
  // A brand-new Google account is asked once for a friend's code (email sign-up has the field on the form)
  const [askReferral, setAskReferral] = useState(false);

  const startSession = useCallback(async ({ user: u, tokens }) => {
    await saveSession({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, user: u });
    setUser(u);
    setStatus('signedIn');
    return u;
  }, []);

  const endSessionLocally = useCallback(async () => {
    await clearSession();
    setAskReferral(false);
    setUser(null);
    setStatus('signedOut');
  }, []);

  // Restore session on launch
  useEffect(() => {
    setSessionExpiredHandler(() => {
      StepCounter.stopTracking().catch(() => {});
      RideTracker.clear().catch(() => {});
      stopPush();
      setUser(null);
      setStatus('signedOut');
    });

    (async () => {
      const session = await loadSession();
      if (!session?.refreshToken) {
        setStatus('signedOut');
        return;
      }
      // Show the cached user immediately, then confirm with the server
      setUser(session.user || null);
      try {
        const { user: fresh } = await authApi.me();
        await saveSession({ user: fresh });
        setUser(fresh);
        setStatus('signedIn');
      } catch (err) {
        if (err.status === 401) {
          await endSessionLocally();
        } else {
          // Offline or server down: keep the user signed in with cached data
          setStatus(session.user ? 'signedIn' : 'signedOut');
        }
      }
    })();

    return () => setSessionExpiredHandler(() => {});
  }, [endSessionLocally]);

  // Save this phone's push token whenever someone is signed in (fresh sign-in or restored session)
  useEffect(() => {
    if (status === 'signedIn' && user?.id) {
      registerForPush();
    }
  }, [status, user?.id]);

  const signIn = useCallback(async ({ email, password }) => startSession(await authApi.login({ email, password })), [startSession]);

  const signUp = useCallback(async form => startSession(await authApi.register(form)), [startSession]);

  /** Returns null if the user closed the Google picker. */
  const signInWithGoogle = useCallback(async () => {
    const idToken = await getGoogleIdToken();
    if (!idToken) {
      return null;
    }
    const result = await authApi.google(idToken);
    setAskReferral(!!result.isNew && !result.user?.hasReferrer);
    return startSession(result);
  }, [startSession]);

  const finishReferralPrompt = useCallback(() => setAskReferral(false), []);

  const signOut = useCallback(async () => {
    const refreshToken = getRefreshToken();
    const fcmToken = await currentPushToken();
    if (refreshToken) {
      // Best effort: sign out locally even if the server can't be reached.
      // Sending the push token removes it, so this phone stops getting this account's notifications.
      authApi.logout(refreshToken, fcmToken).catch(() => {});
    }
    stopPush();
    googleSignOut();
    // Stop the step service + notification; the ledger keeps its data
    StepCounter.stopTracking().catch(() => {});
    // Stop any ride too, so it can't end up in the next account
    RideTracker.clear().catch(() => {});
    await endSessionLocally();
  }, [endSessionLocally]);

  const updateProfile = useCallback(async changes => {
    const { user: updated } = await userApi.updateProfile(changes);
    await saveSession({ user: updated });
    setUser(updated);
    return updated;
  }, []);

  /** Stores a fresh user object returned by the server (e.g. after upgrading to premium). */
  const applyUser = useCallback(async fresh => {
    await saveSession({ user: fresh });
    setUser(fresh);
  }, []);

  const value = useMemo(
    () => ({
      status,
      user,
      isSignedIn: status === 'signedIn',
      askReferral,
      finishReferralPrompt,
      signIn,
      signUp,
      signInWithGoogle,
      signOut,
      updateProfile,
      applyUser,
    }),
    [status, user, askReferral, finishReferralPrompt, signIn, signUp, signInWithGoogle, signOut, updateProfile, applyUser],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}
