import apiClient from './apiClient';

export const appVersionApi = {
  check: ({ platform = 'android', versionCode, versionName } = {}) => {
    const params = [`platform=${encodeURIComponent(platform)}`];
    if (Number.isInteger(versionCode) && versionCode > 0) {
      params.push(`versionCode=${encodeURIComponent(String(versionCode))}`);
    }
    if (versionName) {
      params.push(`versionName=${encodeURIComponent(String(versionName))}`);
    }
    return apiClient.get(`/app-version?${params.join('&')}`, { auth: false });
  },
};
