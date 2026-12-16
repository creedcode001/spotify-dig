// 조건에 맞는 무작위 곡 하나 찾기.
// search 함수를 인자로 받아서, 테스트에서는 가짜 검색으로 돌려볼 수 있다.
import { NO_GENRE, buildQuery, matchesLanguage, pick, pickOffset, pickYear, randomSeed } from './dig.js?v=31';

// 연도를 하나씩 뽑아 찾는 횟수. 이 안에 못 찾으면 범위 전체로 한 번에 검색한다.
export const YEAR_ATTEMPTS = 8;
const PAGES_PER_QUERY = 2;

// "이 장르는 이 해에 곡이 없다"를 기억해서 다시 뽑지 않는다 (페이지를 새로 열면 초기화).
// 예: 1900~2026에서 progressive rock을 찾을 때 1940년 같은 해를 계속 뽑는 낭비를 막는다.
const sharedEmptyYears = new Map();

function pickUsableYear(range, empties, rand) {
  const span = range.to - range.from + 1;
  if (empties.size >= span) return null;
  for (let i = 0; i < 30; i++) {
    const y = pickYear(range, rand);
    if (!empties.has(y)) return y;
  }
  // 거의 다 비었으면 남은 해 중에서 고른다
  const left = [];
  for (let y = range.from; y <= range.to; y++) if (!empties.has(y)) left.push(y);
  return left.length ? pick(left, rand) : null;
}

export const albumKey = (t) => t.album?.id ?? t.album?.name ?? '';

function pickByAlbum(tracks, rand) {
  const albums = [...new Set(tracks.map(albumKey))];
  const album = pick(albums, rand);
  return pick(tracks.filter((t) => albumKey(t) === album), rand);
}

/**
 * @param {object} opts  { range: {from,to}, genres: string[], lang, market,
 *                        reissue: { labels: string[], share } | null  — 연도 조건 대신 재발매 레이블에서 뽑는 비율 }
 * @param {Function} search  (q, {offset, market}) => Promise<{ total, items }>
 * @param {object} ctx  { limit, seen: Set<id>, recent: { albums: Set, artists: Set }, rand, onAttempt(info), emptyYears: Map,
 *                        verifyLabel(track, label) => Promise<boolean>, checkNoGenre(track) => Promise<boolean>,
 *                        verifyReissueYear(track, label, range) => Promise<boolean> }
 * @returns {Promise<{ track, query, genre } | { track: null, tried: string[], stats: {empty, filtered} }>}
 */
export async function findRandomTrack(opts, search, ctx = {}) {
  const { limit = 10, seen = new Set(), recent = {}, rand = Math.random, onAttempt = () => {}, emptyYears = sharedEmptyYears, verifyLabel = null, checkNoGenre = null, verifyReissueYear = null } = ctx;
  // label: 검색은 이름에 그 단어가 든 다른 레이블도 걸린다("Kent" → "Kent Music Group" 등).
  // 그래서 레이블로 찾은 곡은 앨범의 실제 레이블을 확인하고, 다르면 그 앨범은 버린다.
  const badAlbums = new Set();
  const recentAlbums = recent.albums ?? new Set();
  const recentArtists = recent.artists ?? new Set();
  let backup = null; // { track, need } 최근에 나온 앨범·아티스트라 미뤄 둔 후보. 새 후보가 끝내 없을 때 쓴다.
  const tried = [];
  const stats = { empty: 0, filtered: 0 }; // 결과 0개였던 검색 / 결과는 있었지만 언어·중복으로 걸러진 검색
  // allowSeen: 최후의 수단으로 이미 뽑은 곡도 허용 (같은 곡이 다시 나오는 게 실패보다 낫다)
  const fitsWith = (allowSeen) => (items) => items.filter((t) => t?.id && (allowSeen || !seen.has(t.id)) && matchesLanguage(t, opts.lang));
  // 아이디와 이름 둘 다로 비교한다 (예전 기록에는 이름만 있다)
  const norm = (x) => String(x ?? '').toLowerCase().trim();
  const isFresh = (t) =>
    ![t.album?.id, norm(t.album?.name)].some((k) => k && recentAlbums.has(k)) &&
    !(t.artists ?? []).some((a) => [a.id, norm(a.name)].some((k) => k && recentArtists.has(k)));

  // 후보 중 하나 고르기. 앨범마다 한 번씩만 추첨해서, 곡이 많은 앨범(모음집 등)이 더 자주 나오지 않게 한다.
  function choose(candidates, need) {
    const fresh = candidates.filter(isFresh);
    if (!fresh.length) {
      backup ??= { track: pickByAlbum(candidates, rand), need };
      return null;
    }
    return pickByAlbum(fresh, rand);
  }

  // 검색만으로는 알 수 없는 조건 확인. need: { label, noGenre, reissue }
  // label: 앨범의 실제 레이블 / noGenre: 아티스트 모두 장르 이름표가 없음 / reissue: 원곡 연도가 범위 안
  async function passes(t, need) {
    if (need.label && verifyLabel && !(await verifyLabel(t, need.label))) return false;
    if (need.reissue && verifyReissueYear && !(await verifyReissueYear(t, need.label, opts.range))) return false;
    if (need.noGenre && checkNoGenre && !(await checkNoGenre(t))) return false;
    return true;
  }
  const needsCheck = (need) => Boolean((need.label && verifyLabel) || (need.reissue && verifyReissueYear) || (need.noGenre && checkNoGenre));

  // 확인까지 통과한 후보 고르기. 레이블은 앨범 단위로 틀리므로 그 앨범을 버리고,
  // 장르 없음은 아티스트 단위라 그 곡만 버린다.
  async function chooseChecked(candidates, need) {
    let pool = candidates.filter((t) => !badAlbums.has(albumKey(t)));
    const tries = need.noGenre ? 6 : 4;
    for (let i = 0; i < tries && pool.length; i++) {
      const t = choose(pool, need);
      if (!t) return null;
      if (!needsCheck(need) || (await passes(t, need))) return t;
      if (need.label) {
        badAlbums.add(albumKey(t));
        pool = pool.filter((x) => albumKey(x) !== albumKey(t));
      } else {
        pool = pool.filter((x) => x !== t);
      }
    }
    return null;
  }

  // 검색어 하나로 찾아 보기. 결과가 있으면 무작위 위치의 페이지를 몇 번 본다.
  async function tryQuery(q, { pages = PAGES_PER_QUERY, allowSeen = false, need = {} } = {}) {
    const fits = fitsWith(allowSeen);
    tried.push(q);
    onAttempt({ query: q });
    const first = await search(q, { offset: 0, market: opts.market });
    if (!first.total || !first.items.length) {
      stats.empty++;
      return { empty: true };
    }
    for (let i = 0; i < pages; i++) {
      const offset = pickOffset(first.total, limit, rand);
      // Spotify가 알려준 전체 개수가 실제보다 클 때가 있어서, 빈 페이지면 첫 페이지로 대신한다
      const page = offset === 0 ? first : await search(q, { offset, market: opts.market });
      const candidates = fits(page.items).length ? fits(page.items) : fits(first.items);
      const track = candidates.length ? await chooseChecked(candidates, need) : null;
      if (track) return { track };
      if (offset === 0) break; // 결과가 한 페이지뿐이면 더 볼 게 없다
    }
    stats.filtered++;
    return {};
  }

  const genres = opts.genres?.length ? opts.genres : [null];
  // 장르 찾는 방식: 이름표 / 글자 / 섞어서(뽑을 때마다 둘 중 하나)
  const mode = opts.genreMode ?? 'tag';
  const pickBy = (r) => (mode === 'mix' ? pick(['tag', 'text'], r) : mode);
  const allBy = mode === 'mix' ? ['tag', 'text'] : [mode];
  const useSeedFor = (genre) => !genre || (opts.lang && opts.lang !== 'any');
  // 검색어에 넣을 장르 ('장르 없음'은 검색어로는 장르 조건 없음)
  const queryGenre = (genre) => (genre === NO_GENRE ? null : genre);
  // 레이블: 재발매 음반은 발매일이 재발매 날짜(예: 1960년대 곡이 2015)라서 기본은 연도 조건 없이 찾는다.
  // 그때는 무작위 글자로 검색을 잘게 나눠서, 결과 개수 제한(앞쪽 일부만 보임)을 넘어 고르게 뽑는다.
  const labels = opts.labels?.length ? opts.labels : [null];
  const yearFor = (label) => !label || opts.labelYear;

  // 1) 연도를 고르게 하나씩 뽑아서 찾기 (옛날 곡이 최근 곡에 묻히지 않게)
  for (let attempt = 1; attempt <= YEAR_ATTEMPTS; attempt++) {
    const genre = pick(genres, rand);
    const by = pickBy(rand);
    // 재발매 차례: 레이블을 직접 고르지 않았을 때, 정한 비율만큼 연도 조건 대신 재발매 레이블에서 뽑는다
    const reissue = Boolean(opts.reissue?.labels?.length && !opts.labels?.length && rand() < opts.reissue.share);
    const label = reissue ? pick(opts.reissue.labels, rand) : pick(labels, rand);
    const useYear = !reissue && yearFor(label);
    const key = `${genre ?? ''}|${by}|${label ?? ''}|${opts.market ?? ''}`;
    if (!emptyYears.has(key)) emptyYears.set(key, new Set());
    const empties = emptyYears.get(key);
    const year = useYear ? pickUsableYear(opts.range, empties, rand) : null;
    if (useYear && year == null) continue; // 이 조건은 범위 안 모든 해가 비어 있음

    const qGenre = queryGenre(genre);
    const need = { label, noGenre: genre === NO_GENRE, reissue };
    const q0 = { year, genre: qGenre, by, label };
    const plain = buildQuery({ seed: '', ...q0 });
    // 검색은 앞쪽 일부까지만 볼 수 있다. 결과가 많을 만한 검색(장르 없음, 레이블만)은
    // 무작위 글자를 넣어 매번 다른 묶음이 나오게 한다. 언어를 골랐을 때도 그 언어 글자로 검색한다.
    const seeded = useSeedFor(qGenre) || (label && !useYear);
    const queries = seeded ? [buildQuery({ seed: randomSeed(opts.lang, rand), ...q0 }), plain] : [plain];
    for (const q of queries) {
      const r = await tryQuery(q, { need });
      if (r.track) return { track: r.track, query: q, genre, by: qGenre ? by : null, label, reissue };
      if (!r.empty) break; // 결과는 있었지만 걸러짐 → 다른 연도로
      if (q === plain && useYear) empties.add(year); // 글자 없이도 0개 → 이 해는 다시 뽑지 않음
    }
  }

  // 2) 그래도 못 찾으면 범위 전체를 한 번에 검색 (곡이 있는 해에서 반드시 나온다).
  //    언어로 걸러지는 경우를 대비해 페이지를 더 많이 보고, 마지막엔 이미 뽑은 곡도 허용한다.
  const { from, to } = opts.range;
  const years = from === to ? from : `${from}-${to}`;
  const shuffled = genres.slice().sort(() => rand() - 0.5);
  for (const allowSeen of [false, true]) {
    for (const label of labels.slice().sort(() => rand() - 0.5)) {
      for (const genre of shuffled) {
        for (const by of allBy.slice().sort(() => rand() - 0.5)) {
          const qGenre = queryGenre(genre);
          const q = buildQuery({ seed: '', year: yearFor(label) ? years : null, genre: qGenre, by, label });
          const r = await tryQuery(q, { pages: 5, allowSeen, need: { label, noGenre: genre === NO_GENRE } });
          if (r.track) return { track: r.track, query: q, genre, by: qGenre ? by : null, label, repeated: allowSeen && seen.has(r.track.id) };
          if (!qGenre) break;
        }
      }
    }
    // 새 앨범은 없지만 안 들어본 곡은 있으면, 이미 뽑은 곡을 다시 주기 전에 그걸 준다
    if (backup && (!needsCheck(backup.need) || (await passes(backup.track, backup.need)))) {
      const genre = backup.need.noGenre ? NO_GENRE : null;
      return { track: backup.track, query: tried[tried.length - 1], genre, label: backup.need.label ?? null, sameAlbum: true, repeated: seen.has(backup.track.id) };
    }
    backup = null;
  }
  // 여기까지 오면 범위 전체에서도 결과가 0개(장르 이름이 Spotify에 없음)이거나,
  // 언어 조건에 맞는 곡이 전혀 없는 경우뿐이다.
  return { track: null, tried, stats };
}
