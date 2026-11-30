import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

/**
 * JS wrapper for the native ride recorder (android/app/src/main/java/com/rehabiphy/axiyo/rides).
 * Where it isn't available (iOS for now) `isSupported` is false and cycling falls back to typing the distance.
 */
const Native = Platform.OS === 'android' ? NativeModules.AxyioRideTracker : null;
const emitter = Native ? new NativeEventEmitter(Native) : null;

const RideTracker = {
  isSupported: !!Native,
  isLocationEnabled: () => Native.isLocationEnabled(),
  openLocationSettings: () => Native.openLocationSettings(),
  /** { latitude, longitude } or null */
  getCurrentLocation: () => Native.getCurrentLocation(),
  /** null or { sessionId, tracking, recording, startedAt, endedAt, distanceM, path: [{ latitude, longitude }] } */
  getRide: () => Native.getRide(),
  /** Resolves true once recording. */
  start: sessionId => Native.start(sessionId),
  /** Stops recording; the ride is kept until clear(). */
  stop: () => Native.stop(),
  clear: () => (Native ? Native.clear() : Promise.resolve()),
  /** callback({ latitude, longitude, distanceM }). Returns an unsubscribe function. */
  onPoint: callback => {
    const sub = emitter.addListener('AxyioRidePoint', callback);
    return () => sub.remove();
  },
};

export default RideTracker;
