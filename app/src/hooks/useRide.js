import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, PermissionsAndroid, Platform } from 'react-native';
import RideTracker from '../native/RideTracker';
import { activitiesApi } from '../api/engagementApi';
import { encodeRoute } from '../utils/polyline';

const { ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION, POST_NOTIFICATIONS } = PermissionsAndroid.PERMISSIONS;

/**
 * Location access for the cycling map and the ride on this phone.
 * access: 'checking' | 'ok' | 'denied' | 'blocked' | 'off' (location switched off)
 * ride:   null, or the native ride (see RideTracker.getRide)
 */
export default function useRide() {
  const [access, setAccess] = useState('checking');
  const [position, setPosition] = useState(null);
  const [ride, setRide] = useState(null);
  const [loaded, setLoaded] = useState(false);
  const mounted = useRef(true);

  const reloadRide = useCallback(async () => {
    const r = await RideTracker.getRide();
    if (mounted.current) {
      setRide(r);
      setLoaded(true);
    }
    return r;
  }, []);

  /** Checks location access, asking for it when `ask` is set. */
  const checkAccess = useCallback(async ask => {
    let result = 'ok';
    if (!(await PermissionsAndroid.check(ACCESS_FINE_LOCATION))) {
      result = 'denied';
      if (ask) {
        // Android 12+ only offers precise location when both are asked for together
        const answers = await PermissionsAndroid.requestMultiple([ACCESS_FINE_LOCATION, ACCESS_COARSE_LOCATION]);
        const fine = answers[ACCESS_FINE_LOCATION];
        if (fine === PermissionsAndroid.RESULTS.GRANTED) {
          result = 'ok';
        } else if (fine === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
          result = 'blocked';
        }
      }
    }
    if (result === 'ok' && !(await RideTracker.isLocationEnabled())) {
      result = 'off';
    }
    if (mounted.current) {
      // A silent re-check can't tell "blocked" from "denied", so keep what the prompt told us
      setAccess(prev => (result === 'denied' && prev === 'blocked' ? prev : result));
    }
    if (result === 'ok') {
      RideTracker.getCurrentLocation().then(p => p && mounted.current && setPosition(p));
    }
    return result;
  }, []);

  useEffect(() => {
    mounted.current = true;
    reloadRide();
    checkAccess(false);
    const unsubscribe = RideTracker.onPoint(({ latitude, longitude, distanceM }) =>
      setRide(r => (r?.tracking ? { ...r, distanceM, path: [...r.path, { latitude, longitude }] } : r)),
    );
    // Catch up on points recorded while the app was in the background
    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        reloadRide();
        checkAccess(false);
      }
    });
    return () => {
      mounted.current = false;
      unsubscribe();
      sub.remove();
    };
  }, [reloadRide, checkAccess]);

  /** `openSessionId`: a ride still open on the server that this phone isn't recording; it is replaced. */
  const start = useCallback(
    async openSessionId => {
      if ((await checkAccess(true)) !== 'ok') {
        return;
      }
      if (Platform.Version >= 33) {
        // Optional: without it the ride is still recorded, the live notification just isn't shown
        await PermissionsAndroid.request(POST_NOTIFICATIONS);
      }
      if (openSessionId) {
        await activitiesApi.cancelSession(openSessionId).catch(() => {});
      }
      const { session } = await activitiesApi.startSession('cycle');
      if (!(await RideTracker.start(session.id))) {
        activitiesApi.cancelSession(session.id).catch(() => {});
        throw new Error('Could not start GPS tracking. Please try again.');
      }
      await reloadRide();
    },
    [checkAccess, reloadRide],
  );

  const forget = useCallback(async () => {
    await RideTracker.clear();
    await reloadRide();
  }, [reloadRide]);

  /** Stops and uploads the ride. If the upload fails the ride stays on the phone, so this can be called again. */
  const finish = useCallback(async () => {
    await RideTracker.stop();
    const r = await reloadRide();
    if (!r) {
      throw new Error('There is no ride to save');
    }
    let result = {};
    try {
      result = await activitiesApi.finishSession(r.sessionId, Math.round(r.distanceM) / 1000, {
        path: encodeRoute(r.path),
        durationSeconds: Math.max(0, Math.round((r.endedAt - r.startedAt) / 1000)),
      });
    } catch (err) {
      if (err.code === 'IMPLAUSIBLE_VALUE') {
        // Nothing a retry could fix
        await activitiesApi.cancelSession(r.sessionId).catch(() => {});
        await forget();
        throw new Error('This ride was faster than cycling allows, so it can’t be counted.');
      }
      if (err.code !== 'SESSION_ENDED') {
        throw err;
      }
      // An earlier attempt may have been saved without the reply reaching us
      const { activity } = await activitiesApi.detail('cycle');
      if (!(activity.rides || []).some(x => x.id === r.sessionId)) {
        await forget();
        throw new Error('This ride expired before it could be saved.');
      }
    }
    await forget();
    return result;
  }, [reloadRide, forget]);

  const discard = useCallback(async () => {
    const r = await RideTracker.getRide();
    await forget();
    if (r) {
      await activitiesApi.cancelSession(r.sessionId).catch(() => {});
    }
  }, [forget]);

  return { access, position, ride, loaded, checkAccess, start, finish, discard };
}
