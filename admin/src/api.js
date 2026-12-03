// Same live API the app's release build uses
export const LIVE_API_URL = 'https://api.axyio.rehabiphy.com/api/v1';

// `npm run dev` / `dev:live`: same-origin /api/v1, forwarded by Vite to the local or live backend.
// `npm run build`: the live API (override with VITE_API_URL).
const BASE = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? LIVE_API_URL : '/api/v1');
export const API_LABEL = import.meta.env.VITE_API_LABEL || (import.meta.env.PROD || import.meta.env.MODE === 'live' ? 'Live' : 'Local');
const STORE = 'fitcoin.admin.session';

export class ApiError extends Error {
  constructor({ status = 0, code = 'UNKNOWN', message = 'Something went wrong', details } = {}) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

/* ---------- session ---------- */

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(STORE)) || null;
  } catch {
    return null;
  }
}

let session = readSession(); // { accessToken, refreshToken, user }
let onExpired = () => {};

export const getSession = () => session;
export const setExpiredHandler = fn => {
  onExpired = fn;
};

function saveSession(next) {
  session = next ? { ...(session || {}), ...next } : null;
  try {
    if (session) {
      localStorage.setItem(STORE, JSON.stringify(session));
    } else {
      localStorage.removeItem(STORE);
    }
  } catch {
    // storage blocked: the session just won't survive a reload
  }
}

/* ---------- requests ---------- */

async function raw(method, path, { body, token } = {}) {
  // A file (banner image) is sent as is, with its own type; anything else as JSON
  const file = typeof Blob !== 'undefined' && body instanceof Blob;
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(file ? { 'Content-Type': body.type } : body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: file ? body : body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError({ code: 'NETWORK_ERROR', message: 'Can’t reach the axyio API. Is the backend running?' });
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    // empty body
  }
  if (!res.ok || json?.success === false) {
    throw new ApiError({
      status: res.status,
      code: json?.error?.code || `HTTP_${res.status}`,
      message: json?.error?.message || `Request failed (${res.status})`,
      details: json?.error?.details,
    });
  }
  return json?.data ?? json;
}

let refreshing = null;
function refresh() {
  if (!refreshing) {
    refreshing = raw('POST', '/auth/refresh', { body: { refreshToken: session?.refreshToken } })
      .then(({ tokens }) => {
        saveSession({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
        return tokens.accessToken;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

async function request(method, path, body) {
  try {
    return await raw(method, path, { body, token: session?.accessToken });
  } catch (err) {
    if (err.status !== 401 || !session?.refreshToken) {
      throw err;
    }
  }
  let token;
  try {
    token = await refresh();
  } catch (err) {
    if (err.status === 401) {
      saveSession(null);
      onExpired();
    }
    throw err;
  }
  return raw(method, path, { body, token });
}

/* ---------- endpoints ---------- */

/** Full address of a path the API returns, e.g. a banner image (/banners/media/<id>). */
export const apiUrl = path => (path ? `${BASE}${path}` : null);

export async function login(email, password) {
  const { user, tokens } = await raw('POST', '/auth/login', { body: { email, password } });
  if (user.role !== 'admin') {
    // Don't keep a session the panel can't use
    raw('POST', '/auth/logout', { body: { refreshToken: tokens.refreshToken } }).catch(() => {});
    throw new ApiError({ status: 403, code: 'NOT_ADMIN', message: 'This account doesn’t have admin access.' });
  }
  saveSession({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken, user });
  return user;
}

export function logout() {
  const refreshToken = session?.refreshToken;
  saveSession(null);
  if (refreshToken) {
    raw('POST', '/auth/logout', { body: { refreshToken } }).catch(() => {});
  }
}

/** Query string without the empty values. */
const query = params => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== '' && v !== undefined && v !== null));

export const api = {
  me: () => request('GET', '/auth/me'),
  overview: () => request('GET', '/admin/overview'),
  config: () => request('GET', '/admin/config'),
  saveConfig: config => request('PUT', '/admin/config', config),
  halving: () => request('GET', '/admin/halving'),
  saveHalving: ({ fromEra, overrides, autoAtUsers }) => request('PUT', '/admin/halving', { fromEra, overrides, autoAtUsers }),
  halve: fromEra => request('POST', '/admin/halving/halve', { fromEra }),
  undoHalving: fromEra => request('POST', '/admin/halving/undo', { fromEra }),
  users: ({ q = '', premium = 'all', page = 1, limit = 20 } = {}) =>
    request('GET', `/admin/users?${new URLSearchParams({ q, premium, page, limit })}`),
  // Activity page: { total, active, inactive, active24h, inactive30d, newUsers, premium, inactiveAfterDays }
  activitySummary: () => request('GET', '/admin/activity/summary'),
  activity: params => request('GET', `/admin/activity?${query(params)}`),
  // Give coins
  coinRecipients: params => request('GET', `/admin/coins/recipients?${query(params)}`),
  giveCoins: body => request('POST', '/admin/coins/grants', body),
  resumeCoins: id => request('POST', `/admin/coins/grants/${id}/resume`),
  coinGrants: page => request('GET', `/admin/coins/grants?${query({ page })}`),
  coinGrantMembers: (id, page) => request('GET', `/admin/coins/grants/${id}/recipients?${query({ page })}`),
  // Coins issued: { issued, byAdmins, byApp, sources, inWallets, admins } for a period ({ from, to })
  coinSummary: params => request('GET', `/admin/coins/summary?${query(params)}`),
  // Every coin credit, newest first ({ from, to, source, q, page })
  coinCredits: params => request('GET', `/admin/coins/credits?${query(params)}`),
  grantPremium: (id, days) => request('POST', `/admin/users/${id}/premium`, { days }),
  revokePremium: id => request('DELETE', `/admin/users/${id}/premium`),
  challenges: () => request('GET', '/admin/challenges'),
  createChallenge: challenge => request('POST', '/admin/challenges', challenge),
  updateChallenge: (id, challenge) => request('PUT', `/admin/challenges/${id}`, challenge),
  setChallengeStatus: (id, { active, archived }) => request('PATCH', `/admin/challenges/${id}/status`, { active, archived }),
  notifications: () => request('GET', '/admin/notifications'),
  sendAnnouncement: ({ title, body, audience, route }) => request('POST', '/admin/notifications', { title, body, audience, route }),
  appVersion: () => request('GET', '/admin/app-version'),
  // Home-screen banners → { banners, screens }
  banners: () => request('GET', '/admin/banners'),
  createBanner: body => request('POST', '/admin/banners', body),
  updateBanner: (id, body) => request('PUT', `/admin/banners/${id}`, body),
  setBannerActive: (id, active) => request('PUT', `/admin/banners/${id}/active`, { active }),
  reorderBanners: (placement, ids) => request('PUT', '/admin/banners/order', { placement, ids }),
  deleteBanner: id => request('DELETE', `/admin/banners/${id}`),
  // file: a Blob (image/webp, jpeg or png) → { imageId, image }
  uploadBannerImage: file => request('POST', '/admin/banners/upload-image', file),
  saveAppVersion: data => request('PUT', '/admin/app-version', data),
};
