// 화면 동작. 로직은 dig.js / generate.js, Spotify 통신은 spotify.js에 있다.
import { LANGUAGES, NO_GENRE, externalSearchLinks, labelFromCopyright, labelMatches, labelVariants, normalizeRange, originalYearHint, reissueYearOk, parseSpotifyLink, searchTerms, thisYear } from './dig.js?v=32';
import { GENRE_GROUPS, LABEL_GROUPS, LABEL_NEW_RELEASES, LABEL_OWNERS, LABEL_PRESETS, LABEL_SETS } from './genres.js?v=32';
import { findRandomTrack } from './generate.js?v=32';
import * as sp from './spotify.js?v=32';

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

const state = { genreMode: 'tag', labels: [], labelYear: false, reissueMix: true, ...load('dig.filters', { from: '', to: '', genres: [], lang: 'any', market: '' }) };

function renderOptions() {
  $('yearFrom').max = $('yearTo').max = NOW;
  $('yearTo').placeholder = String(NOW);
  $('yearPresets').innerHTML = YEAR_PRESETS.map(([label, a, b], i) => `<button type="button" class="chip" data-i="${i}">${esc(label)}</button>`).join('');
  $('lang').innerHTML = LANGUAGES.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('market').innerHTML = MARKETS.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join('');
  $('genreList').innerHTML = GENRE_GROUPS.flatMap(([, gs]) => gs).map((g) => `<option value="${esc(g)}">`).join('');
}

const genreName = (g) => (g === NO_GENRE ? '장르 없음' : g);

function renderGenres() {
  const picked = new Set(state.genres);
  $('pickedGenres').innerHTML = state.genres.length
    ? state.genres.map((g) => `<button type="button" class="chip on${g === NO_GENRE ? ' nog' : ''}" data-g="${esc(g)}" aria-label="${esc(genreName(g))} 빼기">${esc(genreName(g))} ✕</button>`).join('')
    : '<span class="none">장르 상관없음</span>';
  const nog = picked.has(NO_GENRE);
  $('noGenreChip').innerHTML = `<button type="button" class="chip nog${nog ? ' on' : ''}" data-g="${esc(NO_GENRE)}" aria-pressed="${nog}">장르 없음 (이름표 없는 곡)</button>`;
  $('genreGroups').innerHTML = GENRE_GROUPS.map(([name, gs]) => `
    <div class="group"><h3>${esc(name)}</h3><div class="chips">${gs
      .map((g) => `<button type="button" class="chip${picked.has(g) ? ' on' : ''}" data-g="${esc(g)}" aria-pressed="${picked.has(g)}">${esc(g)}</button>`)
      .join('')}</div></div>`).join('');
}

function renderLabels() {
  const picked = new Set(state.labels);
  $('pickedLabels').innerHTML = state.labels.length
    ? state.labels.map((l) => `<button type="button" class="chip on" data-l="${esc(l)}" aria-label="${esc(l)} 빼기">${esc(l)} ✕</button>`).join('')
    : '<span class="none">레이블 상관없음</span>';
  $('labelSets').innerHTML = LABEL_SETS.map(([name, desc, labels], i) => {
    const on = setLabels(labels).every((l) => picked.has(l));
    return `<button type="button" class="chip set${on ? ' on' : ''}" data-set="${i}" aria-pressed="${on}" title="${esc(desc)}">${esc(name)} · ${esc(labels.map((l) => l.replace(/ Records$| Group$/, '')).join('·'))}</button>`;
  }).join('');
  $('labelPresets').innerHTML = LABEL_GROUPS.map(([name, desc, labels]) => `
    <div class="group"><h3>${esc(name)}</h3><p class="gdesc">${esc(desc)}</p>
      <div class="chips">${labels.map((l) => labelChip(l, picked)).join('')}</div></div>`).join('');
}

// ---- 레이블 이름 확인 ----
// 목록의 레이블마다 label:"이름" 검색 결과 수를 세고, 0곡이면 비슷한 표기로 다시 찾아 맞는 이름을 기억한다.
// { [목록 이름]: { use: 실제로 검색되는 이름, count } }
let labelChecks = load('dig.labelChecks', {});
const fmtCount = (n) => (n >= 100 ? '100곡+' : `${n}곡`); // 개발자 모드는 결과 수를 100에서 자르는 듯

function labelChip(l, picked) {
  const c = labelChecks[l];
  const use = c?.use ?? l;
  const on = picked.has(use);
  const note = !c ? '' : c.count == null ? ' · 오류' : c.count ? ` · ${fmtCount(c.count)}` : ' · 0곡';
  const renamed = c && c.count && c.use !== l ? ` title="Spotify 표기: ${esc(c.use)}"` : '';
  return `<button type="button" class="chip${on ? ' on' : ''}${c && !c.count ? ' zero' : ''}" data-l="${esc(use)}" aria-pressed="${on}"${renamed}>${esc(use)}${note}</button>`;
}

async function probeLabel(name) {
  for (const v of labelVariants(name)) {
    const count = await sp.countTracks(`label:"${v.replaceAll('"', '')}"`);
    if (count) return { use: v, count };
  }
  return { use: name, count: 0 };
}

let checking = false;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 목록 레이블을 하나씩 천천히 확인한다. Spotify가 쉬라고 하면(429) 기다렸다가 이어서 한다.
async function checkAllLabels() {
  if (checking) return;
  const note = $('labelCheckNote');
  if (!sp.isLoggedIn()) {
    note.textContent = '먼저 설정에서 Spotify에 로그인해야 확인할 수 있어요.';
    return;
  }
  checking = true;
  const btn = $('checkLabels');
  btn.disabled = true;
  let stopped = null;
  for (let i = 0; i < LABEL_PRESETS.length && !stopped; i++) {
    const name = LABEL_PRESETS[i];
    btn.textContent = `확인 중… ${i + 1}/${LABEL_PRESETS.length}`;
    for (;;) {
      try {
        labelChecks[name] = await probeLabel(name);
        break;
      } catch (err) {
        if (err.status === 429) {
          const wait = Math.min(err.retryAfter ?? 30, 120);
          for (let t = wait; t > 0; t--) {
            note.textContent = `Spotify가 잠시 쉬라고 해서 기다리는 중… ${t}초 (끝나면 이어서 확인해요)`;
            await sleep(1000);
          }
          continue;
        }
        if (err.status === 401 || err.status === 403) stopped = err.message;
        else labelChecks[name] = { use: name, count: null, error: err.message };
        break;
      }
    }
    note.textContent = '';
    renderLabels();
    save('dig.labelChecks', labelChecks);
    await sleep(150); // 너무 빨리 부르지 않게
  }
  btn.textContent = '레이블 이름 다시 확인';
  btn.disabled = false;
  checking = false;
  const vals = LABEL_PRESETS.map((l) => labelChecks[l]).filter(Boolean);
  const ok = vals.filter((c) => c.count).length;
  const zero = vals.filter((c) => c.count === 0).length;
  const failed = vals.filter((c) => c.count == null).length;
  note.textContent = stopped
    ? `확인을 멈췄어요: ${stopped}`
    : [`검색되는 레이블 ${ok}곳`, zero && `0곡 ${zero}곳(Spotify에 없거나 표기가 많이 다름 — 그 레이블 음반의 '곡 정보'에서 실제 표기를 확인해 직접 추가하세요)`, failed && `오류 ${failed}곳(다시 확인을 눌러 보세요)`].filter(Boolean).join(', ');
}

// 묶음 안 레이블을 '이름 확인'에서 찾은 실제 표기로 바꾼다.
const setLabels = (labels) => labels.map((l) => labelChecks[l]?.count ? labelChecks[l].use : l);

// 묶음 전체가 이미 골라져 있으면 빼고, 아니면 빠진 것만 더한다.
function toggleLabelSet(i) {
  const labels = setLabels(LABEL_SETS[i][2]);
  const all = labels.every((l) => state.labels.includes(l));
  state.labels = all ? state.labels.filter((l) => !labels.includes(l)) : [...state.labels, ...labels.filter((l) => !state.labels.includes(l))];
  save('dig.filters', state);
  renderLabels();
  renderLookup();
}

function toggleLabel(l) {
  l = l.trim();
  if (!l) return;
  state.labels = state.labels.includes(l) ? state.labels.filter((x) => x !== l) : [...state.labels, l];
  save('dig.filters', state);
  renderLabels();
  renderLookup();
}

function syncInputs() {
  $('yearFrom').value = state.from;
  $('yearTo').value = state.to;
  $('lang').value = state.lang;
  $('market').value = state.market;
  for (const r of document.querySelectorAll('input[name=by]')) r.checked = r.value === state.genreMode;
  $('labelYear').checked = state.labelYear;
  $('reissueMix').checked = state.reissueMix;
  renderGenres();
  renderLabels();
}

function toggleGenre(g) {
  g = g.trim().toLowerCase();
  if (!g) return;
  state.genres = state.genres.includes(g) ? state.genres.filter((x) => x !== g) : [...state.genres, g];
  save('dig.filters', state);
  renderGenres();
  renderLookup();
}

// ---- 장르 확인 ----
// 스포티파이 장르 이름표는 아티스트에 붙는다. 곡·앨범이면 그 아티스트들을 찾아 이름표를 보여준다.
const artistCache = new Map();
let lookupState = null; // { title, artists: [{ name, genres }] } 또는 { error } / { loading }

function renderLookup() {
  const box = $('lookupResult');
  if (!lookupState) return (box.innerHTML = '');
  if (lookupState.loading) return (box.innerHTML = '<p class="msg">확인 중…</p>');
  if (lookupState.error) return (box.innerHTML = `<p class="msg err">${esc(lookupState.error)}</p>`);
  const picked = new Set(state.genres);
  const info = lookupState.info;
  const infoHtml = info ? `
    <dl class="info">${info.rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}
      ${info.copyrights.map((c) => `<dt>저작권</dt><dd>${esc(c)}</dd>`).join('')}</dl>
    ${info.labels.map((l) => `<p class="msg">레이블 검색 <b>label:"${esc(l.name)}"</b> → ${l.count == null ? '검색 오류' : l.count ? `${l.count.toLocaleString()}곡` : '0곡 (안 먹히거나 결과 없음)'}
      ${l.count ? `<button type="button" class="chip${state.labels.includes(l.name) ? ' on' : ''}" data-l="${esc(l.name)}">${state.labels.includes(l.name) ? '레이블 조건에 있음 ✓' : '레이블 조건에 추가'}</button>` : ''}</p>`).join('')}` : '';
  box.innerHTML = `<p class="msg">${esc(lookupState.title)}</p>` + infoHtml + lookupState.artists.map((a) => `
    <div class="lk"><b>${esc(a.name)}</b>${a.genres.length
      ? `<div class="chips">${a.genres.map((g) => `<button type="button" class="chip${picked.has(g) ? ' on' : ''}" data-g="${esc(g)}" aria-pressed="${picked.has(g)}">${esc(g)}</button>`).join('')}</div>`
      : '<p class="msg">이름표 없음 — 장르 조건으로 검색하면 이 아티스트는 안 나와요. 연도만으로 찾아야 걸려요.</p>'}</div>`).join('');
}

const ALBUM_TYPES = { album: '정규 앨범', single: '싱글·EP', compilation: '모음집' };

// 앨범의 내부 정보 + 레이블 검색이 먹히는지 시험 (label:"이름"으로 검색한 결과 개수)
function origYearText(a) {
  const y = originalYearHint((a.copyrights ?? []).map((c) => c.text), a.release_date);
  return y ? `${y}년 무렵 (저작권 줄 기준 짐작 — 발매일은 재발매 날짜)` : '알 수 없음 (저작권 줄에 더 이른 연도 없음)';
}

async function albumInfo(a, t) {
  const copyrights = (a.copyrights ?? []).map((c) => `${c.type === 'P' ? '℗' : '©'} ${c.text.replace(/^\s*(?:[©℗]|\((?:p|c)\))\s*/i, '')}`);
  const names = [...new Set([a.label, ...(a.copyrights ?? []).map((c) => labelFromCopyright(c.text))].filter(Boolean))].slice(0, 3);
  const labels = await Promise.all(names.map(async (name) => {
    try {
      return { name, count: await sp.countTracks(`label:"${name.replaceAll('"', '')}"`) };
    } catch {
      return { name, count: null };
    }
  }));
  return {
    rows: [
      ['앨범', a.name],
      ['종류', ALBUM_TYPES[a.album_type] ?? a.album_type],
      ['발매일', a.release_date],
      ['원래 연도', origYearText(a)],
      ['곡 수', a.total_tracks],
      ['레이블 칸', a.label ?? '(Spotify가 안 줌)'],
      ['ISRC', t?.external_ids?.isrc],
      ['UPC', a.external_ids?.upc],
    ].filter(([, v]) => v != null && v !== ''),
    copyrights,
    labels,
  };
}

async function lookupGenres(target) {
  if (!target) {
    lookupState = { error: 'Spotify 곡·앨범·아티스트 링크를 넣어 주세요.' };
    return renderLookup();
  }
  if (!sp.isLoggedIn()) {
    lookupState = { error: '먼저 설정에서 Spotify에 로그인하세요.' };
    return renderLookup();
  }
  lookupState = { loading: true };
  renderLookup();
  try {
    let title = '';
    let artists = [];
    let info = null;
    if (target.type === 'track' || target.type === 'album') {
      const t = target.type === 'track' ? await sp.getTrack(target.id) : null;
      const a = await sp.getAlbum(t ? t.album.id : target.id);
      title = t ? `곡: ${t.name}` : `앨범: ${a.name}`;
      artists = (t ?? a).artists ?? [];
      info = await albumInfo(a, t);
    } else {
      artists = [{ id: target.id }];
      title = '아티스트';
    }
    const details = await Promise.all(artists.filter((a) => a.id).map(async (a) => {
      if (!artistCache.has(a.id)) artistCache.set(a.id, await sp.getArtist(a.id));
      const full = artistCache.get(a.id);
      return { name: full.name ?? a.name, genres: full.genres ?? [] };
    }));
    lookupState = { title, artists: details, info };
  } catch (err) {
    lookupState = { error: err.message };
  }
  renderLookup();
}

function bindLookup() {
  const run = () => lookupGenres(parseSpotifyLink($('lookupInput').value));
  $('lookupBtn').addEventListener('click', run);
  $('lookupInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      run();
    }
  });
  $('lookupResult').addEventListener('click', (e) => {
    const g = e.target.closest('[data-g]');
    if (g) toggleGenre(g.dataset.g);
    const l = e.target.closest('[data-l]');
    if (l) toggleLabel(l.dataset.l);
  });
  $('genreOfNow').addEventListener('click', () => {
    if (!current) return;
    lookupGenres({ type: 'track', id: current.id });
    $('lookup').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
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
  for (const r of document.querySelectorAll('input[name=by]')) {
    r.addEventListener('change', () => {
      state.genreMode = r.value;
      save('dig.filters', state);
    });
  }
  const onLabelClick = (e) => {
    const b = e.target.closest('[data-l]');
    if (b) toggleLabel(b.dataset.l);
  };
  $('pickedLabels').addEventListener('click', onLabelClick);
  $('labelPresets').addEventListener('click', onLabelClick);
  $('labelSets').addEventListener('click', (e) => {
    const b = e.target.closest('[data-set]');
    if (b) toggleLabelSet(Number(b.dataset.set));
  });
  const addLabel = () => {
    const l = $('labelInput').value.trim();
    if (l && !state.labels.includes(l)) toggleLabel(l);
    $('labelInput').value = '';
  };
  $('labelAdd').addEventListener('click', addLabel);
  $('labelInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addLabel();
    }
  });
  $('checkLabels').addEventListener('click', checkAllLabels);
  // 목록을 처음 펼칠 때, 아직 확인한 적 없으면 자동으로 확인
  $('labelPresets').closest('details').addEventListener('toggle', (e) => {
    if (e.target.open && !LABEL_PRESETS.some((l) => labelChecks[l])) checkAllLabels();
  });
  $('labelYear').addEventListener('change', () => {
    state.labelYear = $('labelYear').checked;
    save('dig.filters', state);
  });
  $('reissueMix').addEventListener('change', () => {
    state.reissueMix = $('reissueMix').checked;
    save('dig.filters', state);
  });
  const onGenreClick = (e) => {
    const b = e.target.closest('[data-g]');
    if (b) toggleGenre(b.dataset.g);
  };
  $('pickedGenres').addEventListener('click', onGenreClick);
  $('genreGroups').addEventListener('click', onGenreClick);
  $('noGenreChip').addEventListener('click', onGenreClick);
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
let embedPos = null; // 페이지 안 플레이어의 재생 위치 { uri, ms }

function playerReady(api) {
  if (controller || !pendingUri) return;
  $('player').innerHTML = '<div id="embed"></div>';
  api.createController($('embed'), { uri: pendingUri, width: '100%', height: 352 }, (c) => {
    controller = c;
    c.addListener('playback_update', (e) => {
      embedPos = { uri: pendingUri, ms: e.data?.position ?? 0 };
      embedLoopCheck(embedPos.ms);
    });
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

// ---- 내 Spotify 앱으로 재생 (Spotify Connect) ----
// 페이지는 리모컨 역할. 실제 소리는 노트북·휴대폰의 Spotify 앱에서 나온다.
// 표지·재생 위치는 "지금 앱에서 실제로 재생 중인 곡"을 주기적으로 물어봐서 보여준다.
let mode = load('dig.mode', 'app');
let deviceId = load('dig.device', '');
let current = null; // 지금 화면에 띄운 기록 항목
let pb = null; // 최근 재생 상태 { item, progress_ms, is_playing, device }
let pbAt = 0; // pb를 받은 시각
let seeking = false;
let pollTimer = null;

const fmt = (ms) => {
  const t = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};
// 이 페이지를 폰(또는 태블릿) 브라우저로 열었는지
const IS_PHONE = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
const DEVICE_TYPES = { Computer: '컴퓨터', Smartphone: '휴대폰', Tablet: '태블릿', Speaker: '스피커', TV: 'TV' };
const activeDevice = () => pb?.device?.id || deviceId;

function applyMode() {
  for (const r of document.querySelectorAll('input[name=mode]')) r.checked = r.value === mode;
  const app = mode === 'app';
  $('appCtl').hidden = !app;
  $('remote').hidden = !app;
  $('player').hidden = app;
  $('embedRow').hidden = app;
  const needScope = sp.isLoggedIn() && !sp.canControlPlayer();
  $('relogin').hidden = !app || !needScope;
  if (app && sp.canControlPlayer()) {
    loadDevices();
    startPolling();
  } else {
    stopPolling();
  }
  if (!app && current) showInPlayer(current.uri, false);
  renderRemote();
}

async function loadDevices() {
  try {
    const ds = await sp.getDevices();
    $('device').innerHTML = ds.length
      ? ds.map((d) => `<option value="${esc(d.id)}">${esc(d.name)} (${esc(DEVICE_TYPES[d.type] ?? d.type)})${d.is_active ? ' · 사용 중' : ''}</option>`).join('')
      : '<option value="">켜진 Spotify 앱이 없어요</option>';
    // 고른 적 있는 장치 → (폰에서 열었으면) 폰 → 지금 재생 중인 장치 → 첫 장치
    const phone = IS_PHONE ? ds.find((d) => d.type === 'Smartphone') : null;
    const keep = ds.find((d) => d.id === deviceId) ?? phone ?? ds.find((d) => d.is_active) ?? ds[0];
    deviceId = keep?.id ?? '';
    $('device').value = deviceId;
    save('dig.device', deviceId);
    // 폰에서 열었는데 폰이 목록에 없으면: Spotify 앱을 한 번 열어야 장치로 잡힌다
    $('phoneHelp').hidden = !IS_PHONE || ds.some((d) => d.type === 'Smartphone');
  } catch (err) {
    setStatus(err.message, 'err');
  }
}

async function poll() {
  if (document.hidden || !sp.canControlPlayer()) return;
  try {
    const state = await sp.getPlayback();
    pb = state?.item ? state : null;
    pbAt = Date.now();
    renderRemote();
  } catch {
    /* 잠깐 실패는 다음 확인 때 다시 */
  }
}
function startPolling() {
  if (pollTimer) return;
  poll();
  pollTimer = setInterval(poll, 3000);
}
function stopPolling() {
  clearInterval(pollTimer);
  pollTimer = null;
}
const pollSoon = () => setTimeout(poll, 700);

// 마지막으로 받은 상태 + 흐른 시간으로 지금 위치를 계산 (매초 API를 부르지 않으려고)
const position = () => (pb ? Math.min(pb.progress_ms + (pb.is_playing ? Date.now() - pbAt : 0), pb.item.duration_ms) : 0);

// 같은 표지면 다시 불러오지 않는다. 표지가 없으면 빈 칸(깨진 그림 아이콘 대신)
function setCover(url) {
  const img = $('rCover');
  if ((img.getAttribute('src') ?? '') === (url ?? '')) return;
  if (url) img.src = url;
  else img.removeAttribute('src');
}

function renderRemote() {
  if (mode !== 'app') return;
  const item = pb?.item;
  if (item) {
    const imgs = item.album?.images ?? [];
    setCover(imgs[0]?.url);
    $('rTitle').textContent = item.name;
    $('rBy').textContent = `${(item.artists ?? []).map((a) => a.name).join(', ')} — ${item.album?.name ?? ''}`;
    const looping = loop && loop.id === item.id ? ` · 구간 반복 ${fmtP(loop.s)}~${fmtP(loop.e)}` : '';
    $('rState').textContent = `${pb.is_playing ? '재생 중' : '일시정지'} · ${pb.device?.name ?? ''}${looping}`;
    $('rToggle').textContent = pb.is_playing ? '일시정지' : '재생';
  } else {
    setCover(current?.cover || current?.image);
    $('rTitle').textContent = current?.name ?? '재생 중인 곡이 없어요';
    $('rBy').textContent = current ? `${current.artists} — ${current.album}` : '곡을 뽑으면 선택한 장치에서 재생돼요.';
    $('rState').textContent = sp.canControlPlayer() ? '재생 전' : '앱 재생 권한이 필요해요';
    $('rToggle').textContent = '재생';
  }
  tick();
}

function tick() {
  if (mode !== 'app' || seeking) return;
  const dur = pb?.item?.duration_ms ?? 0;
  const pos = position();
  $('rSeek').value = dur ? Math.round((pos / dur) * 1000) : 0;
  $('rPos').textContent = fmt(pos);
  $('rDur').textContent = fmt(dur);
}
setInterval(tick, 500);

async function control(fn) {
  try {
    await fn();
  } catch (err) {
    setStatus(err.message, 'err');
  }
  pollSoon();
}

async function playInApp(h) {
  if (!sp.canControlPlayer()) {
    setStatus('앱으로 재생하려면 "앱 재생 권한 받기"를 눌러 다시 로그인하세요.', 'err');
    return;
  }
  if (!deviceId) await loadDevices();
  if (!deviceId) {
    setStatus('재생할 장치가 없어요. Spotify 앱을 켜고 "장치 새로고침"을 누르세요.', 'err');
    return;
  }
  await control(() => sp.playTrack(deviceId, h.uri));
}

function bindRemote() {
  for (const r of document.querySelectorAll('input[name=mode]')) {
    r.addEventListener('change', () => {
      mode = r.value;
      save('dig.mode', mode);
      applyMode();
    });
  }
  $('device').addEventListener('change', () => {
    deviceId = $('device').value;
    save('dig.device', deviceId);
  });
  $('refreshDevices').addEventListener('click', loadDevices);
  $('relogin').addEventListener('click', () => sp.login().catch((err) => setStatus(err.message, 'err')));
  $('rToggle').addEventListener('click', () => {
    if (pb?.is_playing) return control(() => sp.pause(activeDevice()));
    if (!pb && current) return playInApp(current);
    return control(() => sp.resume(activeDevice()));
  });
  const jump = (delta) => {
    if (!pb) return;
    const to = Math.max(0, Math.min(position() + delta, pb.item.duration_ms - 1000));
    pb = { ...pb, progress_ms: to };
    pbAt = Date.now();
    tick();
    control(() => sp.seek(activeDevice(), to));
  };
  $('rBack').addEventListener('click', () => jump(-15000));
  $('rFwd').addEventListener('click', () => jump(15000));
  // 재생바: 끄는 동안은 시간만 바꿔 보여주고, 손을 떼면 그 위치로 이동
  $('rSeek').addEventListener('input', () => {
    seeking = true;
    $('rPos').textContent = fmt(($('rSeek').value / 1000) * (pb?.item?.duration_ms ?? 0));
  });
  $('rSeek').addEventListener('change', () => {
    seeking = false;
    if (!pb) return tick();
    jump(($('rSeek').value / 1000) * pb.item.duration_ms - position());
  });
  // Spotify 앱에 다녀오면(폰) 장치 목록과 재생 상태를 다시 확인
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) return;
    poll();
    if (mode === 'app' && sp.canControlPlayer()) loadDevices();
  });
}

// ---- 재생목록에 담기 ----
// 담을 곳: 고른 재생목록. 처음엔 'Dig' 재생목록을 새로 만들어 기억해 둔다.
let plId = load('dig.playlistId', '');
let plName = load('dig.playlistName', '');
let plAdded = load('dig.plAdded', {}); // { [재생목록 id]: [곡 id...] } 같은 곡을 두 번 담지 않게
let plLoaded = false;
let plBusy = ''; // 작업 중이면 버튼에 보일 글자 ('담는 중…' 등)

function renderPlaylistButtons() {
  const ok = sp.canEditPlaylists();
  for (const b of document.querySelectorAll('.plAdd')) {
    const short = b.closest('.remote'); // 플레이어 안 버튼은 좁아서 짧게
    const added = current && (plAdded[plId] ?? []).includes(current.id);
    b.disabled = Boolean(plBusy);
    b.classList.toggle('added', Boolean(added));
    b.textContent = plBusy || (!ok && sp.isLoggedIn() ? (short ? '권한 받기' : '재생목록 권한 받기') : added ? '담음 ✓ · 빼기' : short ? '목록에 담기' : '재생목록에 담기');
  }
}

async function loadPlaylists() {
  if (plLoaded || !sp.canEditPlaylists()) return;
  plLoaded = true;
  try {
    const lists = await sp.getMyPlaylists();
    const opts = [['', 'Dig (새로 만들기)'], ...lists.map((p) => [p.id, p.name])];
    if (plId && !lists.some((p) => p.id === plId)) opts.push([plId, plName || '(저장해 둔 재생목록)']);
    $('plSelect').innerHTML = opts.map(([v, l]) => `<option value="${esc(v)}">${esc(l)}</option>`).join('');
    $('plSelect').value = plId;
  } catch (err) {
    plLoaded = false;
    $('plNote').textContent = `재생목록을 못 불러왔어요: ${err.message}`;
  }
}

async function addCurrentToPlaylist() {
  if (!current || plBusy) return;
  if (!sp.canEditPlaylists()) {
    $('plNote').textContent = '재생목록에 담으려면 권한이 필요해요. Spotify 로그인 화면으로 이동해요…';
    return sp.login().catch((err) => ($('plNote').textContent = err.message));
  }
  const target = $('plSelect').value;
  if (target && (plAdded[target] ?? []).includes(current.id)) return removeCurrentFromPlaylist(target);
  plBusy = '담는 중…';
  renderPlaylistButtons();
  try {
    let id = target;
    let name = $('plSelect').selectedOptions[0]?.textContent ?? '';
    if (!id) {
      const created = await sp.createPlaylist('Dig', 'Dig에서 무작위로 찾은 곡');
      id = created.id;
      name = created.name ?? 'Dig';
      const opt = document.createElement('option');
      opt.value = id;
      opt.textContent = name;
      $('plSelect').append(opt);
      $('plSelect').value = id;
    }
    await sp.addToPlaylist(id, current.uri);
    plId = id;
    plName = name;
    plAdded[id] = [...(plAdded[id] ?? []), current.id].slice(-2000);
    save('dig.playlistId', plId);
    save('dig.playlistName', plName);
    save('dig.plAdded', plAdded);
    $('plNote').textContent = `"${name}"에 담았어요. 잘못 담았으면 버튼을 한 번 더 누르면 빠져요.`;
  } catch (err) {
    $('plNote').textContent = `담지 못했어요: ${err.message}`;
  } finally {
    plBusy = '';
    renderPlaylistButtons();
  }
}

// 잘못 담은 곡 빼기 (담음 ✓ 버튼을 다시 누르면)
async function removeCurrentFromPlaylist(id) {
  const name = $('plSelect').selectedOptions[0]?.textContent ?? '';
  const h = current;
  plBusy = '빼는 중…';
  renderPlaylistButtons();
  try {
    await sp.removeFromPlaylist(id, h.uri);
    plAdded[id] = (plAdded[id] ?? []).filter((x) => x !== h.id);
    save('dig.plAdded', plAdded);
    $('plNote').textContent = `"${name}"에서 뺐어요.`;
  } catch (err) {
    $('plNote').textContent = `빼지 못했어요: ${err.message} (Spotify 앱에서 직접 빼 주세요)`;
  } finally {
    plBusy = '';
    renderPlaylistButtons();
  }
}

function bindPlaylist() {
  for (const b of document.querySelectorAll('.plAdd')) b.addEventListener('click', addCurrentToPlaylist);
  $('plSelect').addEventListener('focus', loadPlaylists);
  $('plSelect').addEventListener('pointerdown', loadPlaylists);
  $('plSelect').addEventListener('change', () => {
    plId = $('plSelect').value;
    plName = $('plSelect').selectedOptions[0]?.textContent ?? '';
    save('dig.playlistId', plId);
    save('dig.playlistName', plName);
    renderPlaylistButtons();
  });
}

// ---- 기록 ----
const MAX_HISTORY = 500;
const RECENT = 30;

// 최근 기록의 앨범·아티스트를 아이디와 이름(소문자) 둘 다로 모은다. 예전 기록엔 이름만 있다.
function recentKeys(entries) {
  const norm = (x) => String(x ?? '').toLowerCase().trim();
  const albums = new Set();
  const artists = new Set();
  for (const h of entries) {
    if (h.albumId) albums.add(h.albumId);
    if (h.album) albums.add(norm(h.album));
    for (const id of h.artistIds ?? []) artists.add(id);
    for (const name of h.artistNames ?? h.artists.split(', ')) artists.add(norm(name));
  }
  albums.delete('');
  artists.delete('');
  return { albums, artists };
}
let history = load('dig.history', []);

function toEntry(track, found) {
  const imgs = track.album?.images ?? [];
  return {
    id: track.id,
    uri: track.uri,
    name: track.name,
    artists: (track.artists ?? []).map((a) => a.name).join(', '),
    album: track.album?.name ?? '',
    albumId: track.album?.id ?? track.album?.name ?? '',
    artistIds: (track.artists ?? []).map((a) => a.id).filter(Boolean),
    artistNames: (track.artists ?? []).map((a) => a.name),
    released: track.album?.release_date ?? '',
    image: (imgs[imgs.length - 1] ?? imgs[0])?.url ?? '',
    cover: imgs[0]?.url ?? '', // 가장 큰 표지
    url: track.external_urls?.spotify ?? `https://open.spotify.com/track/${track.id}`,
    genre: found.genre,
    by: found.by,
    label: found.label ?? null,
    query: found.query,
    at: Date.now(),
  };
}

// 기록은 최근 10곡만 보여주고, '전체 보기'로 펼친다. 곡마다 ✕로 지울 수 있고 바로 되돌릴 수 있다.
const HISTORY_SHOWN = 10;
let historyOpen = false;
let undo = null; // { restore, timer }

function renderHistory() {
  $('historyCount').textContent = history.length ? `${history.length}곡` : '';
  const shown = historyOpen ? history : history.slice(0, HISTORY_SHOWN);
  $('history').innerHTML = history.length
    ? shown.map((h, i) => `
      <li>
        <button type="button" class="item" data-i="${i}">
          ${h.image ? `<img src="${esc(h.image)}" alt="" width="48" height="48" loading="lazy">` : '<span class="noimg"></span>'}
          <span class="txt"><b>${esc(h.name)}</b><span>${esc(h.artists)} · ${esc(h.released.slice(0, 4))}${h.genre ? ` · ${h.by === 'text' ? `"${esc(h.genre)}" 글자` : esc(genreName(h.genre))}` : ''}${h.label ? ` · ${esc(h.label)}` : ''}</span></span>
        </button>
        <a href="${esc(h.url)}" target="_blank" rel="noopener" class="open" aria-label="Spotify에서 열기">↗</a>
        <button type="button" class="del" data-del="${i}" aria-label="${esc(h.name)} 기록에서 지우기">✕</button>
      </li>`).join('')
    : '<li class="none">아직 뽑은 곡이 없어요.</li>';
  const more = $('historyMore');
  more.hidden = history.length <= HISTORY_SHOWN;
  more.textContent = historyOpen ? '접기 (최근 10곡만)' : `전체 보기 (${history.length}곡)`;
}

function deleteEntry(i) {
  const [entry] = history.splice(i, 1);
  if (!entry) return;
  save('dig.history', history);
  renderHistory();
  showUndo(`"${entry.name}"을(를) 기록에서 지웠어요.`, () => {
    history.splice(Math.min(i, history.length), 0, entry);
    save('dig.history', history);
    renderHistory();
  });
}
// 지운 직후 몇 초 동안 '되돌리기'를 보여준다. restore: 되돌릴 때 할 일
function showUndo(text, restore) {
  clearTimeout(undo?.timer);
  undo = { restore, timer: setTimeout(hideUndo, 6000) };
  $('undoText').textContent = text;
  $('undoBar').hidden = false;
}
function hideUndo() {
  $('undoBar').hidden = true;
  undo = null;
}

function showNow(h, play = true) {
  $('now').hidden = false;
  $('nowTitle').textContent = h.name;
  $('nowSub').textContent = `${h.artists} — ${h.album} (${h.released.slice(0, 4)})`;
  $('nowWhy').textContent = h.query ? `검색: ${h.query}` : '';
  $('openApp').href = h.uri;
  $('openWeb').href = h.url;
  $('copyLink').dataset.url = h.url;
  const ext = externalSearchLinks(searchTerms(h.artists, h.name));
  $('extYoutube').href = ext.youtube;
  $('extBandcamp').href = ext.bandcamp;
  $('extDiscogs').href = ext.discogs;
  current = h;
  if (loop && loop.id !== h.id) stopLoop();
  renderKeepButton();
  $('plNote').textContent = '';
  renderPlaylistButtons();
  if (mode === 'app') {
    renderRemote();
    if (play && $('autoplay').checked) playInApp(h);
  } else {
    showInPlayer(h.uri, play);
  }
}

// ---- 보관함 ----
// 마음에 든 곡을 '순간'과 '구간'(샘플 후보), 메모와 함께 모아 둔다. 기록과 달리 자동으로 밀려나지 않는다.
// [{ ...기록 항목, moments: [{ s: 시작 ms, e?: 끝 ms }...], memo, keptAt }]  e가 없으면 한 지점(순간)
// 예전 형식(moments: [ms...])은 불러올 때 바꾼다.
let kept = load('dig.keep', []).map((k) => ({ ...k, moments: (k.moments ?? []).map((m) => (typeof m === 'number' ? { s: m } : m)) }));
const keptIndex = (id) => kept.findIndex((k) => k.id === id);

// 1:42.3 처럼 0.1초까지 (구간용)
const fmtP = (ms) => `${fmt(ms)}.${Math.floor((Math.max(0, ms) % 1000) / 100)}`;
const momentText = (m) => (m.e == null ? fmt(m.s) : `${fmtP(m.s)}~${fmtP(m.e)}`);

function keepTrack(h) {
  let i = keptIndex(h.id);
  if (i < 0) {
    kept = [{ ...h, moments: [], memo: '', keptAt: Date.now() }, ...kept];
    i = 0;
  }
  return kept[i];
}
function saveKept() {
  save('dig.keep', kept);
  renderKeep();
  renderKeepButton();
}

function renderKeepButton() {
  const b = $('keepNow');
  const has = current && keptIndex(current.id) >= 0;
  b.textContent = has ? '보관함 ✓ · 빼기' : '보관함에 넣기';
  b.disabled = !current;
}

function renderKeep() {
  $('keepCount').textContent = kept.length ? `${kept.length}곡` : '';
  $('keep').innerHTML = kept.length
    ? kept.map((h, i) => `
      <li>
        <div class="kRow">
          <button type="button" class="item" data-k="${i}">
            ${h.image ? `<img src="${esc(h.image)}" alt="" width="48" height="48" loading="lazy">` : '<span class="noimg"></span>'}
            <span class="txt"><b>${esc(h.name)}</b><span>${esc(h.artists)} · ${esc(h.released.slice(0, 4))}${h.label ? ` · ${esc(h.label)}` : ''}</span></span>
          </button>
          <a href="${esc(h.url)}" target="_blank" rel="noopener" class="open" aria-label="Spotify에서 열기">↗</a>
          <button type="button" class="del" data-kdel="${i}" aria-label="${esc(h.name)} 보관함에서 빼기">✕</button>
        </div>
        <div class="moments">${h.moments.map((m, j) => {
          const looping = loop && loop.id === h.id && loop.s === m.s && loop.e === m.e;
          const label = m.e == null ? `▶ ${fmt(m.s)}` : looping ? `■ ${momentText(m)} 반복 중` : `⟳ ${momentText(m)}`;
          const aria = m.e == null ? `${fmt(m.s)}부터 재생` : looping ? '반복 멈추기' : `${momentText(m)} 구간 반복 재생`;
          return `<span class="moment"><button type="button" class="chip${m.e != null ? ' range' : ''}${looping ? ' on' : ''}" data-play="${i}" data-j="${j}" aria-label="${aria}">${label}</button><button type="button" class="mdel" data-mdel="${i}" data-j="${j}" aria-label="${momentText(m)} 지우기">✕</button></span>`;
        }).join('')}
          <input class="memo" data-memo="${i}" value="${esc(h.memo)}" placeholder="메모 (예: 드럼 브레이크, 인트로 피아노)" aria-label="${esc(h.name)} 메모">
        </div>
      </li>`).join('')
    : '<li class="none">아직 보관한 곡이 없어요.</li>';
}

// 지금 나오는 곡과 위치. 앱 재생이면 앱에서 실제로 나오는 곡 기준.
function nowPlaying() {
  if (mode === 'app') {
    if (!pb?.item) return { error: '재생 중인 곡이 없어요. 재생한 다음 눌러 주세요.' };
    const id = pb.item.id;
    return { h: history.find((x) => x.id === id) ?? (current?.id === id ? current : toEntry(pb.item, {})), ms: position() };
  }
  if (!current) return { error: '먼저 곡을 뽑아 주세요.' };
  return { h: current, ms: embedPos?.uri === current.uri ? embedPos.ms : 0 };
}

function markMoment() {
  const { h, ms: raw, error } = nowPlaying();
  if (error) return flashMark(error);
  const ms = Math.round(raw / 1000) * 1000; // 순간은 초 단위로
  const k = keepTrack(h);
  if (!k.moments.some((m) => m.e == null && Math.abs(m.s - ms) < 2000)) k.moments = [...k.moments, { s: ms }].sort((a, b) => a.s - b.s);
  saveKept();
  flashMark(`★ ${fmt(ms)} 저장됨`);
}

// 구간: 한 번 누르면 시작, 다시 누르면 끝을 정해 저장. 다른 곡이 나오거나 오래 지나면 새 시작으로 친다.
let rangeStart = null; // { id, s, at }
const RANGE_MAX_WAIT = 3 * 60 * 1000;
function markRange() {
  const { h, ms: raw, error } = nowPlaying();
  if (error) return flashMark(error);
  const ms = Math.round(raw / 100) * 100; // 구간은 0.1초 단위로
  const fresh = rangeStart && rangeStart.id === h.id && Date.now() - rangeStart.at < RANGE_MAX_WAIT;
  if (!fresh) {
    rangeStart = { id: h.id, s: ms, at: Date.now() };
    return renderMarkButtons();
  }
  const s = rangeStart.s;
  rangeStart = null;
  if (ms - s < 300) {
    renderMarkButtons();
    return flashMark('끝은 시작보다 뒤여야 해요. 다시 시작을 눌러 주세요.');
  }
  const k = keepTrack(h);
  k.moments = [...k.moments.filter((m) => m.s !== s || m.e !== ms), { s, e: ms }].sort((a, b) => a.s - b.s);
  saveKept();
  renderMarkButtons();
  flashMark(`⟳ ${fmtP(s)}~${fmtP(ms)} 저장됨`);
}

function renderMarkButtons() {
  for (const id of ['rRange', 'rangeEmbed']) {
    const b = $(id);
    b.classList.toggle('on', Boolean(rangeStart));
    b.textContent = rangeStart ? `구간 끝 (${fmtP(rangeStart.s)}~)` : '구간 시작';
  }
}

let markTimer = null;
// 누른 버튼 줄에 잠깐 알려준다 (보관함 목록은 화면 아래쪽이라)
function flashMark(text) {
  $('keepMsg').textContent = text;
  for (const id of ['rMark', 'markEmbed']) $(id).textContent = text;
  clearTimeout(markTimer);
  markTimer = setTimeout(() => {
    $('keepMsg').textContent = '';
    for (const id of ['rMark', 'markEmbed']) $(id).textContent = '★ 이 순간';
  }, 2500);
}

// ---- 구간 반복 ----
// 앱 재생: 위치를 계산해 끝에 닿으면 시작으로 되돌린다(이음새가 조금 어긋날 수 있음).
// 페이지 안 플레이어: 재생 위치 알림을 받아 같은 일을 한다.
let loop = null; // { id, uri, s, e, startedAt, busyUntil }

function stopLoop() {
  if (!loop) return;
  loop = null;
  renderKeep();
  renderRemote();
}

function loopTick() {
  if (!loop || mode !== 'app' || !pb?.item) return;
  const now = Date.now();
  if (pb.item.id !== loop.id) {
    if (now - loop.startedAt > 5000) stopLoop(); // 다른 곡으로 넘어감
    return;
  }
  if (!pb.is_playing || now < loop.busyUntil) return;
  if (position() >= loop.e || position() < loop.s - 2000) {
    loop.busyUntil = now + 800;
    pb = { ...pb, progress_ms: loop.s };
    pbAt = now;
    sp.seek(activeDevice(), loop.s).catch(() => {});
  }
}
setInterval(loopTick, 100);

function embedLoopCheck(posMs) {
  if (!loop || mode === 'app' || !controller || current?.id !== loop.id) return;
  const now = Date.now();
  if (now < loop.busyUntil) return;
  if (posMs >= loop.e) {
    loop.busyUntil = now + 500;
    controller.seek(loop.s / 1000);
  }
}

// 보관한 곡을 그 순간부터 재생. 구간이면 반복 재생 (같은 구간을 다시 누르면 반복 멈춤)
async function playMoment(h, m) {
  if (m.e != null && loop && loop.id === h.id && loop.s === m.s && loop.e === m.e) return stopLoop();
  showNow(h, false);
  loop = m.e == null ? null : { id: h.id, uri: h.uri, s: m.s, e: m.e, startedAt: Date.now(), busyUntil: Date.now() + 1500 };
  renderKeep();
  renderRemote();
  if (mode === 'app') {
    if (!sp.canControlPlayer()) return setStatus('앱으로 재생하려면 "앱 재생 권한 받기"를 눌러 다시 로그인하세요.', 'err');
    if (!deviceId) await loadDevices();
    if (!deviceId) return setStatus('재생할 장치가 없어요. Spotify 앱을 켜고 "장치 새로고침"을 누르세요.', 'err');
    return control(() => sp.playTrack(deviceId, h.uri, m.s));
  }
  if (!controller) return; // 플레이어가 아직 준비 안 됨
  controller.play();
  setTimeout(() => controller.seek(m.s / 1000), 1000); // 곡을 불러온 뒤 이동
}

function removeKept(i) {
  const [entry] = kept.splice(i, 1);
  saveKept();
  showUndo(`"${entry.name}"을(를) 보관함에서 뺐어요.`, () => {
    kept.splice(Math.min(i, kept.length), 0, entry);
    saveKept();
  });
}

function bindKeep() {
  $('keepNow').addEventListener('click', () => {
    if (!current) return;
    const i = keptIndex(current.id);
    if (i >= 0) return removeKept(i);
    keepTrack(current);
    saveKept();
  });
  $('rMark').addEventListener('click', markMoment);
  $('markEmbed').addEventListener('click', markMoment);
  $('rRange').addEventListener('click', markRange);
  $('rangeEmbed').addEventListener('click', markRange);
  $('keep').addEventListener('click', (e) => {
    const t = e.target;
    const play = t.closest('[data-play]');
    if (play) {
      const k = kept[play.dataset.play];
      return playMoment(k, k.moments[play.dataset.j]);
    }
    const mdel = t.closest('[data-mdel]');
    if (mdel) {
      const k = kept[mdel.dataset.mdel];
      const [m] = k.moments.splice(Number(mdel.dataset.j), 1);
      if (loop && loop.id === k.id && loop.s === m.s && loop.e === m.e) loop = null;
      return saveKept();
    }
    const del = t.closest('[data-kdel]');
    if (del) return removeKept(Number(del.dataset.kdel));
    const item = t.closest('[data-k]');
    if (item) showNow(kept[item.dataset.k]);
  });
  // 메모는 입력을 마치면(칸을 벗어나면) 저장
  $('keep').addEventListener('change', (e) => {
    const i = e.target.dataset?.memo;
    if (i == null) return;
    kept[i].memo = e.target.value.trim();
    save('dig.keep', kept);
  });
}

function bindHistory() {
  $('history').addEventListener('click', (e) => {
    const del = e.target.closest('[data-del]');
    if (del) return deleteEntry(Number(del.dataset.del));
    const b = e.target.closest('.item');
    if (b) showNow(history[b.dataset.i]);
  });
  $('undoBtn').addEventListener('click', () => {
    if (!undo) return;
    const { restore, timer } = undo;
    clearTimeout(timer);
    hideUndo();
    restore();
  });
  $('historyMore').addEventListener('click', () => {
    historyOpen = !historyOpen;
    renderHistory();
    if (!historyOpen) $('history').scrollIntoView({ block: 'nearest' });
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
    hideUndo();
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

// 앨범 정보 (같은 앨범은 다시 안 물어보게 기억). 확인이 안 되면 null
const albumCache = new Map();
async function albumOf(track) {
  const id = track.album?.id;
  if (!id) return null;
  if (!albumCache.has(id)) {
    try {
      albumCache.set(id, await sp.getAlbum(id));
    } catch (err) {
      if (err.status === 401 || err.status === 403) throw err;
      return null;
    }
  }
  return albumCache.get(id);
}
// '이름 확인'으로 표기가 바뀐 레이블은 목록에 적힌 원래 이름으로 되돌린다
const listName = (label) => (LABEL_PRESETS.includes(label) ? label : Object.keys(labelChecks).find((k) => labelChecks[k]?.use === label) ?? label);

// 레이블로 찾은 곡의 앨범 레이블을 실제로 확인
async function verifyLabel(track, label) {
  if (!track.album?.id) return true;
  const album = await albumOf(track);
  if (!album) return false; // 확인이 안 되면 엉뚱한 곡보다는 다른 후보를 고른다
  return labelMatches(album, label, LABEL_OWNERS[listName(label)]);
}

// 재발매 레이블에서 뽑은 곡의 원곡 연도가 범위 안인지 (저작권 줄의 옛 연도 → 발매일 순으로 판단)
async function verifyReissueYear(track, label, range) {
  const album = await albumOf(track);
  if (!album) return false;
  const releaseDate = album.release_date ?? track.album?.release_date;
  const hint = originalYearHint((album.copyrights ?? []).map((c) => c.text), releaseDate);
  const released = Number.parseInt(String(releaseDate ?? '').slice(0, 4), 10);
  return reissueYearOk({ hint, released, range, newLabel: LABEL_NEW_RELEASES.has(listName(label)) });
}

// 재발매 섞기에 쓸 레이블: 목록 레이블을 실제 Spotify 표기로 ('이름 확인'에서 0곡이면 뺀다)
const reissueLabels = () => LABEL_PRESETS.filter((l) => labelChecks[l]?.count !== 0).map((l) => labelChecks[l]?.use ?? l);
const REISSUE_SHARE = 1 / 3;

// '장르 없음' 확인: 곡의 아티스트가 모두 장르 이름표가 없는지 (아티스트별로 기억해서 다시 안 물어봄)
const artistGenreCache = new Map(); // id → 장르 배열
async function checkNoGenre(track) {
  for (const a of track.artists ?? []) {
    if (!a.id) return false;
    if (!artistGenreCache.has(a.id)) {
      try {
        const artist = await sp.getArtist(a.id);
        if (!Array.isArray(artist?.genres)) return false; // 장르 칸이 없으면 판단할 수 없음
        artistGenreCache.set(a.id, artist.genres);
      } catch (err) {
        if (err.status === 401 || err.status === 403) throw err;
        return false;
      }
    }
    if (artistGenreCache.get(a.id).length) return false;
  }
  return true;
}

let digging = false;
// 조건 패널의 뽑기 버튼과 플레이어의 '다른 곡 뽑기' 버튼을 함께 잠그고 푼다
function setDigButtons(busy) {
  for (const b of [$('digBtn'), ...document.querySelectorAll('.digAgain')]) {
    b.disabled = busy;
    if (b.classList.contains('digAgain')) b.textContent = busy ? '찾는 중…' : '다른 곡 뽑기';
  }
}
async function dig(e) {
  e.preventDefault();
  if (digging) return;
  if (!sp.isLoggedIn()) {
    setStatus('먼저 설정에서 Spotify에 로그인하세요.', 'err');
    openSettings();
    return;
  }
  digging = true;
  setDigButtons(true);
  const range = normalizeRange($('yearFrom').value, $('yearTo').value);
  try {
    const found = await findRandomTrack(
      {
        range, genres: state.genres, genreMode: state.genreMode, labels: state.labels, labelYear: state.labelYear, lang: $('lang').value, market: $('market').value || undefined,
        // 연도를 잘랐을 때만: 재발매 음반은 발매일이 재발매 날짜라 연도 검색에서 빠지므로 따로 섞는다
        reissue: state.reissueMix && range.to < NOW ? { labels: reissueLabels(), share: REISSUE_SHARE } : null,
      },
      sp.searchTracks,
      {
        limit: sp.SEARCH_LIMIT,
        seen: new Set(history.map((h) => h.id)),
        // 최근 30곡의 앨범·아티스트는 되도록 피한다
        recent: recentKeys(history.slice(0, RECENT)),
        verifyLabel,
        checkNoGenre,
        verifyReissueYear,
        onAttempt: () => setStatus('찾는 중…'),
      },
    );
    if (!found.track) {
      const g = [state.genres.length && `"${state.genres.map(genreName).join('", "')}" 장르`, state.labels.length && `"${state.labels.join('", "')}" 레이블`].filter(Boolean).join(' + ');
      const gx = g ? `${g}로 ` : '';
      const onlyNoGenre = state.genres.length === 1 && state.genres[0] === NO_GENRE;
      const msg = found.stats.filtered && onlyNoGenre
        ? '이번엔 장르 이름표 없는 곡을 못 찾았어요. 한 번 더 눌러 보세요 (언어 조건이 있으면 "상관없음"으로 바꾸면 잘 나와요).'
        : found.stats.filtered
        ? `${gx}검색은 되지만, 고른 언어에 맞는 곡이 없어요. 언어를 "상관없음"으로 바꿔 보세요.`
        : `Spotify에 ${gx}찾은 ${range.from}~${range.to}년 곡이 하나도 없어요. 장르·레이블 이름 철자를 확인하세요 (Spotify 표기와 같아야 해요).`;
      setStatus(msg, 'err');
      return;
    }
    const entry = toEntry(found.track, found);
    // 다시 나온 곡은 기록에 겹쳐 쌓지 않고 맨 위로 올린다
    history = [entry, ...history.filter((h) => h.id !== entry.id)].slice(0, MAX_HISTORY);
    save('dig.history', history);
    renderHistory();
    if (found.repeated) setStatus('조건에 맞는 새 곡이 없어서 이미 뽑았던 곡을 다시 골랐어요.');
    showNow(entry);
    if (!found.repeated) setStatus('');
  } catch (err) {
    setStatus(err.message || '알 수 없는 오류가 났어요.', 'err');
    if (err.status === 401) openSettings();
  } finally {
    digging = false;
    setDigButtons(false);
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
  bindRemote();
  bindLookup();
  bindPlaylist();
  bindKeep();
  renderKeep();
  $('filters').addEventListener('submit', dig);
  // 플레이어의 '다른 곡 뽑기': 지금 조건 그대로 한 곡 더
  for (const b of document.querySelectorAll('.digAgain')) b.addEventListener('click', () => $('filters').requestSubmit());
  renderHistory();
  try {
    if (await sp.handleRedirect()) setStatus('Spotify에 로그인했어요. 이제 뽑아 보세요!', 'ok');
  } catch (err) {
    setStatus(err.message, 'err');
  }
  renderLogin();
  applyMode();
  if (plId) {
    $('plSelect').innerHTML += `<option value="${esc(plId)}">${esc(plName || '(저장해 둔 재생목록)')}</option>`;
    $('plSelect').value = plId;
  }
  renderPlaylistButtons();
  if (history[0]) showNow(history[0], false);
}

start();
