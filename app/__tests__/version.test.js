import { compareVersionNames, isUpdateAvailable } from '../src/utils/version';

describe('compareVersionNames', () => {
  test('compares numeric segments properly rather than lexicographically', () => {
    expect(compareVersionNames('1.0.10', '1.0.2')).toBe(1);
    expect(compareVersionNames('1.0.2', '1.0.10')).toBe(-1);
    expect(compareVersionNames('1.10.0', '1.2.0')).toBe(1);
    expect(compareVersionNames('2.0.0', '1.9.9')).toBe(1);
    expect(compareVersionNames('1.2', '1.2.0')).toBe(0);
    expect(compareVersionNames('v1.0.3', '1.0.3')).toBe(0);
  });

  test('ranks stable release above pre-release', () => {
    expect(compareVersionNames('1.0.3', '1.0.3-beta.1')).toBe(1);
    expect(compareVersionNames('1.0.3-beta.2', '1.0.3-beta.1')).toBe(1);
  });
});

describe('isUpdateAvailable', () => {
  test('uses versionCode first, then versionName when equal', () => {
    expect(isUpdateAvailable({ versionCode: 5, versionName: '1.0.4' }, { versionCode: 4, versionName: '1.0.3' })).toBe(true);
    expect(isUpdateAvailable({ versionCode: 5, versionName: '1.0.3' }, { versionCode: 4, versionName: '1.0.3' })).toBe(true);
    expect(isUpdateAvailable({ versionCode: 4, versionName: '1.0.4' }, { versionCode: 4, versionName: '1.0.3' })).toBe(true);
    expect(isUpdateAvailable({ versionCode: 4, versionName: '1.0.10' }, { versionCode: 4, versionName: '1.0.2' })).toBe(true);
  });

  test('returns false when current build is equal or newer', () => {
    expect(isUpdateAvailable({ versionCode: 4, versionName: '1.0.3' }, { versionCode: 4, versionName: '1.0.3' })).toBe(false);
    expect(isUpdateAvailable({ versionCode: 4, versionName: '1.0.5' }, { versionCode: 5, versionName: '1.0.4' })).toBe(false);
    expect(isUpdateAvailable({ versionCode: 4, versionName: '1.0.2' }, { versionCode: 4, versionName: '1.0.3' })).toBe(false);
  });
});
