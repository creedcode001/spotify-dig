// Spotify 로그인(PKCE)과 검색.
// PKCE: 비밀 키 없이 브라우저만으로 로그인하는 방식. 매번 임의의 값(verifier)을 만들고,
// 그 해시를 먼저 보낸 뒤 원래 값을 나중에 보내서 "같은 사람"임을 증명한다.

const AUTH_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';
// 내 Spotify 앱(노트북·휴대폰)의 재생을 보고 조작하는 권한. 검색만 할 때는 필요 없다.
export const PLAYER_SCOPES = ['user-read-playback-state', 'user-modify-playback-state'];
// 내 재생목록을 읽고, 만들고, 곡을 담는 권한
export const PLAYLIST_SCOPES = ['playlist-read-private', 'playlist-modify-private', 'playlist-modify-public'];

const KEY = { clientId: 'dig.clientId', token: 'dig.token', verifier: 'dig.verifier', state: 'dig.state' };

const store = {
  get(k) {
    try { return localStorage.getItem(k); } catch { return null; }
  },
  set(k, v) {
    try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* 저장 불가 브라우저 */ }
  },
};

export class SpotifyError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

// 로그인 후 돌아올 주소. Spotify 앱 설정의 Redirect URI와 글자 하나까지 같아야 한다.
export const redirectUri = () => location.origin + location.pathname;

export const getClientId = () => store.get(KEY.clientId) ?? '';
export const setClientId = (id) => store.set(KEY.clientId, id.trim() || null);

function readToken() {
  try { return JSON.parse(store.get(KEY.token)); } catch { return null; }
}
function saveToken(json, oldRefresh) {
  const token = {
    access: json.access_token,
    // 갱신 응답에 refresh_token이 없으면 예전 것을 계속 쓴다
    refresh: json.refresh_token ?? oldRefresh,
    scope: json.scope ?? '',
    expiresAt: Date.now() + (json.expires_in - 60) * 1000,
  };
  store.set(KEY.token, JSON.stringify(token));
  return token;
}

export const isLoggedIn = () => Boolean(readToken()?.refresh);
// 앱 재생 권한까지 받았는지. 예전에 검색 권한만으로 로그인했다면 다시 로그인해야 한다.
const hasScopes = (list) => {
  const granted = (readToken()?.scope ?? '').split(' ');
  return list.every((sc) => granted.includes(sc));
};
export const canControlPlayer = () => hasScopes(PLAYER_SCOPES);
export const canEditPlaylists = () => hasScopes(PLAYLIST_SCOPES);
export const logout = () => store.set(KEY.token, null);

function randomString(n) {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = crypto.getRandomValues(new Uint8Array(n));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

async function sha256base64url(text) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(hash))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function login() {
  const clientId = getClientId();
  if (!clientId) throw new SpotifyError('먼저 Spotify Client ID를 입력하세요.');
  const verifier = randomString(64);
  const state = randomString(16);
  store.set(KEY.verifier, verifier);
  store.set(KEY.state, state);
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri(),
    code_challenge_method: 'S256',
    code_challenge: await sha256base64url(verifier),
    scope: [...PLAYER_SCOPES, ...PLAYLIST_SCOPES].join(' '),
    state,
  });
  location.assign(`${AUTH_URL}?${params}`);
}

async function postToken(body) {
  let res;
  try {
    res = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(body),
    });
  } catch {
    throw new SpotifyError('Spotify 로그인 서버에 연결하지 못했어요. 인터넷 연결을 확인하세요.');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new SpotifyError(`로그인 실패: ${json.error_description || json.error || res.status}`, res.status);
  }
  return json;
}

// Spotify 로그인 화면에서 돌아왔을 때(?code=...) 토큰으로 바꾼다. 처리했으면 true.
export async function handleRedirect() {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const error = params.get('error');
  if (!code && !error) return false;
  history.replaceState(null, '', redirectUri());
  if (error) throw new SpotifyError(`Spotify 로그인이 취소됐어요 (${error}).`);
  if (params.get('state') !== store.get(KEY.state)) throw new SpotifyError('로그인 확인 값이 맞지 않아요. 다시 로그인하세요.');
  const json = await postToken({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(),
    client_id: getClientId(),
    code_verifier: store.get(KEY.verifier) ?? '',
  });
  store.set(KEY.verifier, null);
  store.set(KEY.state, null);
  saveToken(json);
  return true;
}

async function accessToken(force = false) {
  const t = readToken();
  if (!t?.refresh) throw new SpotifyError('Spotify에 로그인하세요.', 401);
  if (!force && t.access && Date.now() < t.expiresAt) return t.access;
  try {
    const json = await postToken({ grant_type: 'refresh_token', refresh_token: t.refresh, client_id: getClientId() });
    return saveToken(json, t.refresh).access;
  } catch (e) {
    if (e.status === 400) {
      logout(); // 갱신 토큰이 만료·취소됨 → 다시 로그인해야 함
      throw new SpotifyError('로그인이 만료됐어요. 다시 로그인하세요.', 401);
    }
    throw e;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// API 호출 한 번. 만료(401)면 토큰을 갱신해 한 번 더, 너무 많이 부르면(429) 기다렸다 한 번 더.
async function api(path, params = {}, init = {}, retried = false) {
  const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v != null && v !== ''));
  const url = `${API}${path}?${new URLSearchParams(clean)}`;
  let res;
  try {
    res = await fetch(url, {
      method: init.method ?? 'GET',
      headers: { Authorization: `Bearer ${await accessToken(retried === 'auth')}`, ...(init.body ? { 'Content-Type': 'application/json' } : {}) },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
  } catch (e) {
    if (e instanceof SpotifyError) throw e;
    throw new SpotifyError('Spotify에 연결하지 못했어요. 인터넷 연결을 확인하세요.');
  }
  if (res.ok) {
    // 재생 조작은 보통 내용 없이(204) 끝나는데, Spotify가 가끔 JSON이 아닌 글자(요청 번호 등)를
    // 돌려준다. 성공한 응답이니 읽을 수 없으면 그냥 "내용 없음"으로 본다.
    const text = await res.text();
    try {
      return text ? JSON.parse(text) : null;
    } catch {
      return null;
    }
  }
  if (res.status === 401 && !retried) return api(path, params, init, 'auth');
  if (res.status === 429 && !retried) {
    const wait = Number(res.headers.get('Retry-After') || 2);
    if (wait <= 10) {
      await sleep(wait * 1000);
      return api(path, params, init, '429');
    }
    const e = new SpotifyError(`Spotify가 잠시 쉬라고 해요. ${wait}초 뒤에 다시 해 보세요.`, 429);
    e.retryAfter = wait;
    throw e;
  }
  const json = await res.json().catch(() => ({}));
  const msg = json.error?.message || res.statusText;
  if (json.error?.reason === 'NO_ACTIVE_DEVICE' || (res.status === 404 && path.startsWith('/me/player'))) {
    throw new SpotifyError('재생할 장치를 못 찾았어요. 노트북이나 폰에서 Spotify 앱을 켜고 "장치 새로고침"을 누르세요. 폰은 앱이 오래 쉬면 목록에서 빠져요 — 앱을 한 번 열었다 돌아오세요.', 404);
  }
  if (json.error?.reason === 'PREMIUM_REQUIRED') throw new SpotifyError('앱으로 재생하려면 Spotify 프리미엄 계정이 필요해요.', 403);
  if (res.status === 403) throw new SpotifyError(`Spotify가 거절했어요: ${msg} (앱 주인 계정이 프리미엄인지, 사용자 등록이 됐는지 확인)`, 403);
  throw new SpotifyError(`Spotify 오류 ${res.status}: ${msg}`, res.status);
}

// 곡 검색. Spotify 개발 모드는 한 번에 최대 10곡.
export const SEARCH_LIMIT = 10;
export async function searchTracks(q, { offset = 0, market } = {}) {
  const params = { q, type: 'track', limit: SEARCH_LIMIT, offset };
  if (market) params.market = market;
  const json = await api('/search', params);
  return { total: json.tracks?.total ?? 0, items: (json.tracks?.items ?? []).filter(Boolean) };
}

// ---- 내 Spotify 앱 재생 조작 (Spotify Connect) ----
export async function getDevices() {
  const json = await api('/me/player/devices');
  return (json?.devices ?? []).filter((d) => d.id && !d.is_restricted);
}
// 지금 재생 상태. 아무것도 재생 중이 아니면 null.
export const getPlayback = () => api('/me/player', { additional_types: 'track' });
// positionMs: 그 위치부터 재생 (보관함의 '순간')
export const playTrack = (deviceId, uri, positionMs = 0) =>
  api('/me/player/play', { device_id: deviceId }, { method: 'PUT', body: { uris: [uri], ...(positionMs ? { position_ms: Math.round(positionMs) } : {}) } });
export const resume = (deviceId) => api('/me/player/play', { device_id: deviceId }, { method: 'PUT' });
export const pause = (deviceId) => api('/me/player/pause', { device_id: deviceId }, { method: 'PUT' });
export const seek = (deviceId, ms) => api('/me/player/seek', { device_id: deviceId, position_ms: Math.round(ms) }, { method: 'PUT' });

// ---- 장르 확인용 ----
export const getTrack = (id) => api(`/tracks/${encodeURIComponent(id)}`);
export const getAlbum = (id) => api(`/albums/${encodeURIComponent(id)}`);
export const getArtist = (id) => api(`/artists/${encodeURIComponent(id)}`);

// 검색 결과 개수만 (검색 조건이 먹히는지 시험용)
export async function countTracks(q) {
  const json = await api('/search', { q, type: 'track', limit: 1 });
  return json.tracks?.total ?? 0;
}

// ---- 재생목록 ----
// 2026년 2월 변경으로 재생목록 쓰기 주소가 바뀌었다(/playlists/{id}/items, /me/playlists).
// 혹시 예전 주소만 되는 경우를 대비해, 새 주소가 없다고(404·405) 하면 예전 주소로 한 번 더 시도한다.
const notThere = (e) => e.status === 404 || e.status === 405;

export const getMe = () => api('/me');

// 내가 곡을 담을 수 있는 재생목록(내 것 + 공동 작업)
export async function getMyPlaylists() {
  const me = await getMe();
  const out = [];
  for (let offset = 0; offset < 200; offset += 50) {
    const page = await api('/me/playlists', { limit: 50, offset });
    const items = (page?.items ?? []).filter(Boolean);
    out.push(...items);
    if (!page?.next || !items.length) break;
  }
  return out.filter((p) => p.owner?.id === me.id || p.collaborative);
}

export async function createPlaylist(name, description) {
  const body = { name, description, public: false };
  try {
    return await api('/me/playlists', {}, { method: 'POST', body });
  } catch (e) {
    if (!notThere(e)) throw e;
    const me = await getMe();
    return api(`/users/${encodeURIComponent(me.id)}/playlists`, {}, { method: 'POST', body });
  }
}

export async function addToPlaylist(playlistId, uri) {
  const path = `/playlists/${encodeURIComponent(playlistId)}`;
  try {
    return await api(`${path}/items`, {}, { method: 'POST', body: { uris: [uri] } });
  } catch (e) {
    if (!notThere(e)) throw e;
    return api(`${path}/tracks`, {}, { method: 'POST', body: { uris: [uri] } });
  }
}

// 재생목록에서 곡 빼기. 2026년 바뀐 주소(/items)와 본문 이름을 확실히 확인하지 못해서, 가능한 형식을 차례로 시도한다.
export async function removeFromPlaylist(playlistId, uri) {
  const path = `/playlists/${encodeURIComponent(playlistId)}`;
  const tries = [[`${path}/items`, { items: [{ uri }] }], [`${path}/items`, { tracks: [{ uri }] }], [`${path}/tracks`, { tracks: [{ uri }] }]];
  let last;
  for (const [p, body] of tries) {
    try {
      return await api(p, {}, { method: 'DELETE', body });
    } catch (e) {
      if (!notThere(e) && e.status !== 400) throw e;
      last = e;
    }
  }
  throw last;
}
