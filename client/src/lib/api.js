/* REST client. All requests carry the JWT; a 401 logs the user out.
   BASE is empty for the standard single-server deploy (same-origin /api).
   Set VITE_API_BASE to point at a separately-hosted backend. */

import { getToken, logout } from '../store.js';

export const API_BASE = import.meta.env.VITE_API_BASE || '';

export class ApiError extends Error {
  constructor(status, body) {
    super(body?.message || 'Request failed');
    this.status = status;
    this.code = body?.error;
    this.fields = body?.fields || null;
  }
}

async function request(method, path, body, opts = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  let payload;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`${API_BASE}/api${path}`, { method, headers, body: payload, ...opts });
  } catch {
    throw new ApiError(0, { message: 'Network error. Check your connection.' });
  }

  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }

  if (res.status === 401 && token) {
    logout();
    throw new ApiError(401, data);
  }
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}

export const api = {
  // auth
  register: (body) => request('POST', '/auth/register', body),
  login: (body) => request('POST', '/auth/login', body),
  me: () => request('GET', '/users/me'),

  // profile & account
  updateMe: (body) => request('PATCH', '/users/me', body),
  updateSettings: (body) => request('PATCH', '/users/me/settings', body),
  changePassword: (body) => request('PATCH', '/users/me/password', body),
  deleteAccount: (body) => request('DELETE', '/users/me', body),
  uploadAvatar: (file) => {
    const fd = new FormData();
    fd.append('avatar', file);
    return request('POST', '/users/me/avatar', fd);
  },
  removeAvatar: () => request('DELETE', '/users/me/avatar'),
  lookup: (publicId) => request('GET', `/users/lookup?publicId=${encodeURIComponent(publicId)}`),

  // friends
  friends: () => request('GET', '/friends'),
  removeFriend: (userId) => request('DELETE', `/friends/${userId}`),
  friendRequests: () => request('GET', '/friends/requests'),
  sendFriendRequest: (body) => request('POST', '/friends/requests', body),
  acceptRequest: (id) => request('POST', `/friends/requests/${id}/accept`),
  declineRequest: (id) => request('POST', `/friends/requests/${id}/decline`),
  cancelRequest: (id) => request('DELETE', `/friends/requests/${id}`),

  // conversations
  conversations: () => request('GET', '/conversations'),
  openConversation: (userId) => request('POST', '/conversations', { userId }),
  conversation: (id) => request('GET', `/conversations/${id}`),
  messages: (id, before) =>
    request('GET', `/conversations/${id}/messages${before ? `?before=${before}` : ''}`),
  markRead: (id) => request('POST', `/conversations/${id}/read`),
  deleteMessage: (convId, msgId) => request('DELETE', `/conversations/${convId}/messages/${msgId}`),

  // uploads
  upload: (file, kind, onProgress) => uploadWithProgress(file, kind, onProgress),

  // misc
  search: (q) => request('GET', `/search?q=${encodeURIComponent(q)}`),
  notifications: () => request('GET', '/notifications'),
  markNotificationsRead: () => request('POST', '/notifications/read'),
  clearNotifications: () => request('DELETE', '/notifications'),
};

/* XHR for uploads so we can report progress. */
function uploadWithProgress(file, kind, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/api/uploads?kind=${encodeURIComponent(kind)}`);
    xhr.setRequestHeader('Authorization', `Bearer ${getToken()}`);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* noop */ }
      if (xhr.status >= 200 && xhr.status < 300) resolve(data);
      else reject(new ApiError(xhr.status, data));
    };
    xhr.onerror = () => reject(new ApiError(0, { message: 'Upload failed. Check your connection.' }));
    const fd = new FormData();
    fd.append('file', file);
    xhr.send(fd);
  });
}
