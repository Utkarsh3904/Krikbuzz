const API_BASE = import.meta.env.VITE_API_URL || '';
const TOKEN_KEY = 'krikbuzz:token';
const USER_KEY = 'krikbuzz:user';
const OFFLINE_PREFIX = 'krikbuzz:offline:';

export function getStoredAuth() {
  try {
    const token = localStorage.getItem(TOKEN_KEY);
    const rawUser = localStorage.getItem(USER_KEY);
    return {
      token: token || null,
      user: rawUser ? JSON.parse(rawUser) : null,
    };
  } catch {
    return { token: null, user: null };
  }
}

export function saveStoredAuth(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearStoredAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export function saveOfflineSnapshot(matchId, snapshot) {
  try {
    localStorage.setItem(
      `${OFFLINE_PREFIX}${matchId}`,
      JSON.stringify({ savedAt: Date.now(), snapshot })
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function loadOfflineSnapshot(matchId) {
  try {
    const raw = localStorage.getItem(`${OFFLINE_PREFIX}${matchId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export async function apiRequest(path, { method = 'GET', body, token } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export function buildWsUrl(matchId, since) {
  const configured = import.meta.env.VITE_WS_URL;
  const base = configured
    ? configured.replace(/\/$/, '')
    : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}`;
  const query = new URLSearchParams({ matchId });
  if (since !== null && since !== undefined) {
    query.set('since', String(since));
  }
  return `${base}/ws?${query.toString()}`;
}
