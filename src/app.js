// 화면 동작. 로직은 dig.js / generate.js, Spotify 통신은 spotify.js에 있다.
import { LANGUAGES, normalizeRange, thisYear } from './dig.js';
import { GENRE_GROUPS } from './genres.js';
import { findRandomTrack } from './generate.js';
import * as sp from './spotify.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 무시 */ } };
const load = (k, fallback) => { try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; } };

// ---- 조건 ----
const NOW = thisYear();
const YEAR_PRESETS = [
  ['전체 무작위', 1900, NOW], ['50~67', 1950, 1967], ['60년대', 1960, 1969], ['70년대', 1970, 1979],
  ['80년대', 1980, 1989], ['70~00', 1970, 2000], ['90년대', 1990, 1999], ['30~2010', 1930, 2010],
];
const MARKETS = [
  ['', '지정 안 함'], ['from_token', '내 계정 국가'], ['US', '미국'], ['GB', '영국'], ['KR', '한국'], ['JP', '일본'],
  ['BR', '브라질'], ['FR', '프랑스'], ['DE', '독일'], ['IT', '이탈리아'], ['ES', '스페인'], ['MX', '멕시코'],
  ['AR', '아르헨티나'], ['NG', '나이지리아'], ['TR', '튀르키예'], ['IN', '인도'], ['TW', '대만'], ['HK', '홍콩'],
];

const state = load('dig.filters', { from: '', to: '', genres: [], lang: 'any', market: '' });

function renderOptions() {
  $('yearFrom').max = $('yearTo').max = NOW;
  $('yearTo').placeholder = String(NOW);
  $('yearPresets').innerHTML = YEAR_PRESETS.map(([label, a, b], i) => `<button type="button" class="chip" data-i="${i}">${esc(label)}</button>`).join('');
  $('lang').innerHTML = LANGUAGES.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('market').innerHTML = MARKETS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('genreList').innerHTML = GENRE_GROUPS.flatMap(([, gs]) => gs).map((g) => `<option value="${esc(g)}">`).join('');
}

function renderGenres() {
  const picked = new Set(state.genres);
  $('pickedGenres').innerHTML = state.genres.length
    ? state.genres.map((g) => `<button type="button" class="chip on" data-g="${esc(g)}" aria-label="${esc(g)} 빼기">${esc(g)} ✕</button>`).join('')
    : '<span class="none">장르 상관없음</span>';
  $('genreGroups').innerHTML = GENRE_GROUPS.map(([name, gs]) => `
    <div class="group"><h3>${esc(name)}</h3><div class="chips">${gs
      .map((g) => `<button type="button" class="chip${picked.has(g) ? ' on' : ''}" data-g="${esc(g)}" aria-pressed="${picked.has(g)}">${esc(g)}</button>`)
      .join('')}</div></div>`).join('');
}

function syncInputs() {
  $('yearFrom').value = state.from;
  $('yearTo').value = state.to;
  $('lang').value = state.lang;
  $('market').value = state.market;
  renderGenres();
}

function toggleGenre(g) {
  g = g.trim().toLowerCase();
  if (!g) return;
  state.genres = state.genres.includes(g) ? state.genres.filter((x) => x !== g) : [...state.genres, g];
  save('dig.filters', state);
  renderGenres();
}

function bindFilters() {
  $('yearPresets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    const [, a, z] = YEAR_PRESETS[b.dataset.i];
    state.from = String(a);
    state.to = String(z);
    save('dig.filters', state);
    syncInputs();
  });
  for (const id of ['yearFrom', 'yearTo', 'lang', 'market']) {
    $(id).addEventListener('change', () => {
      state.from = $('yearFrom').value;
      state.to = $('yearTo').value;
      state.lang = $('lang').value;
      state.market = $('market').value;
      save('dig.filters', state);
    });
  }
  const onGenreClick = (e) => {
    const b = e.target.closest('[data-g]');
    if (b) toggleGenre(b.dataset.g);
  };
  $('pickedGenres').addEventListener('click', onGenreClick);
  $('genreGroups').addEventListener('click', onGenreClick);
  const addTyped = () => {
    const g = $('genreInput').value;
    if (g.trim() && !state.genres.includes(g.trim().toLowerCase())) toggleGenre(g);
    $('genreInput').value = '';
  };
  $('genreAdd').addEventListener('click', addTyped);
  $('genreInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addTyped();
    }
  });
}

// ---- 플레이어 ----
// Spotify 임베드 플레이어를 페이지 안에 둔다. 곡을 바꾸면 표지·재생바가 같이 바뀐다.
let controller = null;
let pendingUri = null;
let playOnReady = false;

function playerReady(api) {
  if (controller || !pendingUri) return;
  $('player').innerHTML = '<div id="embed"></div>';
  api.createController($('embed'), { uri: pendingUri, width: '100%', height: 352 }, (c) => {
    controller = c;
    c.addListener('ready', () => {
      if (playOnReady) c.play();
      playOnReady = false;
    });
  });
}
addEventListener('spotify-iframe-ready', () => playerReady(window.spotifyIframeApi));

// play: 새로 뽑은 곡이면 true. 페이지를 열 때 지난 곡을 띄울 때는 재생하지 않는다.
function showInPlayer(uri, play) {
  pendingUri = uri;
  const autoplay = play && $('autoplay').checked;
  if (controller) {
    controller.loadUri(uri);
    if (autoplay) controller.play();
    return;
  }
  playOnReady = autoplay;
  if (window.spotifyIframeApi) return playerReady(window.spotifyIframeApi);
  // 플레이어 API를 못 불러왔으면 일반 임베드로 (자동 재생만 안 됨)
  const id = uri.split(':').pop();
  $('player').innerHTML = `<iframe title="Spotify 플레이어" src="https://open.spotify.com/embed/track/${encodeURIComponent(id)}" width="100%" height="352" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>`;
}

// ---- 기록 ----
const MAX_HISTORY = 500;
let history = load('dig.history', []);

function toEntry(track, found) {
  const imgs = track.album?.images ?? [];
  return {
    id: track.id,
    uri: track.uri,
    name: track.name,
    artists: (track.artists ?? []).map((a) => a.name).join(', '),
    album: track.album?.name ?? '',
    released: track.album?.release_date ?? '',
    image: (imgs[imgs.length - 1] ?? imgs[0])?.url ?? '',
    url: track.external_urls?.spotify ?? `https://open.spotify.com/track/${track.id}`,
    genre: found.genre,
    query: found.query,
    at: Date.now(),
  };
}

function renderHistory() {
  $('historyCount').textContent = history.length ? `${history.length}곡` : '';
  $('history').innerHTML = history.length
    ? history.map((h, i) => `
      <li>
        <button type="button" class="item" data-i="${i}">
          ${h.image ? `<img src="${esc(h.image)}" alt="" width="48" height="48" loading="lazy">` : '<span class="noimg"></span>'}
          <span class="txt"><b>${esc(h.name)}</b><span>${esc(h.artists)} · ${esc(h.released.slice(0, 4))}${h.genre ? ` · ${esc(h.genre)}` : ''}</span></span>
        </button>
        <a href="${esc(h.url)}" target="_blank" rel="noopener" class="open" aria-label="Spotify에서 열기">↗</a>
      </li>`).join('')
    : '<li class="none">아직 뽑은 곡이 없어요.</li>';
}

function showNow(h, play = true) {
  $('now').hidden = false;
  $('nowTitle').textContent = h.name;
  $('nowSub').textContent = `${h.artists} — ${h.album} (${h.released.slice(0, 4)})`;
  $('nowWhy').textContent = h.query ? `검색: ${h.query}` : '';
  $('openApp').href = h.uri;
  $('openWeb').href = h.url;
  $('copyLink').dataset.url = h.url;
  showInPlayer(h.uri, play);
}

function bindHistory() {
  $('history').addEventListener('click', (e) => {
    const b = e.target.closest('.item');
    if (b) showNow(history[b.dataset.i]);
  });
  $('clearHistory').addEventListener('click', () => {
    if (!history.length) return;
    if ($('clearHistory').dataset.confirm !== '1') {
      $('clearHistory').dataset.confirm = '1';
      $('clearHistory').textContent = '한 번 더 누르면 지워요';
      setTimeout(() => { $('clearHistory').dataset.confirm = ''; $('clearHistory').textContent = '기록 지우기'; }, 3000);
      return;
    }
    history = [];
    save('dig.history', history);
    $('clearHistory').dataset.confirm = '';
    $('clearHistory').textContent = '기록 지우기';
    renderHistory();
  });
  $('copyLink').addEventListener('click', () => copy($('copyLink').dataset.url, $('copyLink')));
}

async function copy(text, btn) {
  const label = btn.textContent;
  try {
    await navigator.clipboard.writeText(text);
    btn.textContent = '복사됨';
  } catch {
    btn.textContent = '복사 실패';
  }
  setTimeout(() => { btn.textContent = label; }, 1500);
}

// ---- 뽑기 ----
const setStatus = (text, kind = '') => {
  $('status').textContent = text;
  $('status').className = `status ${kind}`;
};

let digging = false;
async function dig(e) {
  e.preventDefault();
  if (digging) return;
  if (!sp.isLoggedIn()) {
    setStatus('먼저 설정에서 Spotify에 로그인하세요.', 'err');
    openSettings();
    return;
  }
  digging = true;
  $('digBtn').disabled = true;
  const range = normalizeRange($('yearFrom').value, $('yearTo').value);
  try {
    const found = await findRandomTrack(
      { range, genres: state.genres, lang: $('lang').value, market: $('market').value || undefined },
      sp.searchTracks,
      {
        limit: sp.SEARCH_LIMIT,
        seen: new Set(history.map((h) => h.id)),
        onAttempt: ({ attempt }) => setStatus(`찾는 중… (${attempt}번째 시도)`),
      },
    );
    if (!found.track) {
      setStatus(`조건에 맞는 곡을 못 찾았어요. 연도 범위를 넓히거나 장르·언어 조건을 줄여 보세요. (시도한 검색: ${found.tried.slice(-3).join(' / ')})`, 'err');
      return;
    }
    const entry = toEntry(found.track, found);
    history = [entry, ...history].slice(0, MAX_HISTORY);
    save('dig.history', history);
    renderHistory();
    showNow(entry);
    setStatus(found.attempts > 1 ? `${found.attempts}번 만에 찾았어요.` : '');
  } catch (err) {
    setStatus(err.message || '알 수 없는 오류가 났어요.', 'err');
    if (err.status === 401) openSettings();
  } finally {
    digging = false;
    $('digBtn').disabled = false;
  }
}

// ---- 설정·로그인 ----
function renderLogin() {
  $('loginState').textContent = sp.isLoggedIn() ? '로그인됨 ✓' : '로그인 안 됨';
  $('logoutBtn').hidden = !sp.isLoggedIn();
  $('settingsBtn').textContent = sp.isLoggedIn() ? '설정' : '설정 · 로그인 필요';
}

function openSettings() {
  renderLogin();
  if (!$('settings').open) $('settings').showModal();
}

function bindSettings() {
  $('redirectUri').textContent = sp.redirectUri();
  $('clientId').value = sp.getClientId();
  $('clientId').addEventListener('change', () => sp.setClientId($('clientId').value));
  $('settingsBtn').addEventListener('click', openSettings);
  $('copyRedirect').addEventListener('click', () => copy(sp.redirectUri(), $('copyRedirect')));
  $('loginBtn').addEventListener('click', async () => {
    sp.setClientId($('clientId').value);
    try {
      await sp.login();
    } catch (err) {
      $('loginState').textContent = err.message;
    }
  });
  $('logoutBtn').addEventListener('click', () => {
    sp.logout();
    renderLogin();
  });
}

async function start() {
  renderOptions();
  syncInputs();
  bindFilters();
  bindHistory();
  bindSettings();
  $('filters').addEventListener('submit', dig);
  renderHistory();
  if (history[0]) {
    showNow(history[0], false);
  }
  try {
    if (await sp.handleRedirect()) setStatus('Spotify에 로그인했어요. 이제 뽑아 보세요!', 'ok');
  } catch (err) {
    setStatus(err.message, 'err');
  }
  renderLogin();
}

start();
