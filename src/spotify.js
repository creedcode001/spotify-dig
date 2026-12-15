// Spotify 로그인(PKCE)과 검색.
// PKCE: 비밀 키 없이 브라우저만으로 로그인하는 방식. 매번 임의의 값(verifier)을 만들고,
// 그 해시를 먼저 보낸 뒤 원래 값을 나중에 보내서 "같은 사람"임을 증명한다.

const AUTH_URL = 'https://accounts.spotify.com/authorize';
const TOKEN_URL = 'https://accounts.spotify.com/api/token';
const API = 'https://api.spotify.com/v1';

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
    expiresAt: Date.now() + (json.expires_in - 60) * 1000,
  };
  store.set(KEY.token, JSON.stringify(token));
  return token;
}

export const isLoggedIn = () => Boolean(readToken()?.refresh);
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
async function api(path, params, retried = false) {
  const url = `${API}${path}?${new URLSearchParams(params)}`;
  let res;
  try {
    res = await fetch(url, { headers: { Authorization: `Bearer ${await accessToken(retried === 'auth')}` } });
  } catch (e) {
    if (e instanceof SpotifyError) throw e;
    throw new SpotifyError('Spotify에 연결하지 못했어요. 인터넷 연결을 확인하세요.');
  }
  if (res.ok) return res.json();
  if (res.status === 401 && !retried) return api(path, params, 'auth');
  if (res.status === 429 && !retried) {
    const wait = Number(res.headers.get('Retry-After') || 2);
    if (wait <= 10) {
      await sleep(wait * 1000);
      return api(path, params, '429');
    }
    throw new SpotifyError(`Spotify가 잠시 쉬라고 해요. ${wait}초 뒤에 다시 해 보세요.`, 429);
  }
  const json = await res.json().catch(() => ({}));
  const msg = json.error?.message || res.statusText;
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
