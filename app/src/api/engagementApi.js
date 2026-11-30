import apiClient from './apiClient';

const qs = params =>
  Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(v)}`)
    .join('&');

export const activitiesApi = {
  /** { activities, summary, lastStepSyncAt } */
  today: () => apiClient.get('/activities'),
  detail: id => apiClient.get(`/activities/${id}`),
  /** Free members' active habits; returns the same shape as today() */
  selectHabits: habits => apiClient.put('/activities/selection', { habits }),
  logWater: () => apiClient.post('/activities/water/log'),
  logSleep: hours => apiClient.post('/activities/sleep/log', { hours }),
  startSession: id => apiClient.post(`/activities/${id}/sessions`),
  /** value: km for cycling, optional minutes otherwise. GPS rides add { path (encoded polyline), durationSeconds }. */
  finishSession: (sessionId, value, ride) =>
    apiClient.post(`/activities/sessions/${sessionId}/finish`, value === undefined ? {} : { value, ...ride }),
  cancelSession: sessionId => apiClient.post(`/activities/sessions/${sessionId}/cancel`),
};

export const challengesApi = {
  list: (filter = 'all') => apiClient.get(`/challenges?filter=${filter}`),
  detail: id => apiClient.get(`/challenges/${id}`),
  join: id => apiClient.post(`/challenges/${id}/join`),
};

export const leaderboardApi = {
  get: (period = 'weekly') => apiClient.get(`/leaderboard?period=${period}`),
};

export const badgesApi = {
  list: () => apiClient.get('/badges'),
};

export const statsApi = {
  me: () => apiClient.get('/users/me/stats'),
};

export const referralsApi = {
  get: () => apiClient.get('/referrals'),
  /** Adds a friend's code (once, can't be changed). Resolves { user, referredBy, welcomeBonus, info }. */
  apply: code => apiClient.post('/referrals/apply', { code }),
  /** Public: whose code this is (first name) and the welcome bonus. 404 when unknown. */
  lookup: code => apiClient.get(`/referrals/code/${encodeURIComponent(code)}`, { auth: false }),
};

export const marketplaceApi = {
  categories: () => apiClient.get('/marketplace/categories'),
  rewards: ({ category, q } = {}) => apiClient.get(`/marketplace/rewards?${qs({ category, q })}`),
  reward: id => apiClient.get(`/marketplace/rewards/${id}`),
  redeem: id => apiClient.post(`/marketplace/rewards/${id}/redeem`),
  redemptions: () => apiClient.get('/marketplace/redemptions'),
};

export const notificationsApi = {
  list: () => apiClient.get('/notifications'),
  unreadCount: () => apiClient.get('/notifications/unread-count'),
  read: id => apiClient.patch(`/notifications/${id}/read`),
  readAll: () => apiClient.post('/notifications/read-all'),
  remove: id => apiClient.delete(`/notifications/${id}`),
  /** Saves this phone's FCM token for the signed-in user (push notifications) */
  registerDevice: ({ token, platform }) => apiClient.post('/notifications/devices', { token, platform }),
  removeDevice: token => apiClient.delete('/notifications/devices', { body: { token } }),
  /** { preferences: { reminders, tips, rewards } } */
  preferences: () => apiClient.get('/notifications/preferences'),
  updatePreferences: changes => apiClient.patch('/notifications/preferences', changes),
};

export const transactionsApi = {
  /** group: earned | redeemed | other */
  list: ({ page = 1, limit = 20, group } = {}) => apiClient.get(`/wallet/transactions?${qs({ page, limit, group })}`),
  get: id => apiClient.get(`/wallet/transactions/${id}`),
};

export const bannersApi = {
  /** Home-screen banners live now → { top: [...], bottom: [...] }. Public, so no token needed. */
  list: () => apiClient.get('/banners', { auth: false }),
};
