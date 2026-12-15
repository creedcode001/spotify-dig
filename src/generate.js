// 조건에 맞는 무작위 곡 하나 찾기.
// search 함수를 인자로 받아서, 테스트에서는 가짜 검색으로 돌려볼 수 있다.
import { buildQuery, matchesLanguage, pick, pickOffset, pickYear, randomSeed } from './dig.js';

export const MAX_ATTEMPTS = 12;

/**
 * @param {object} opts  { range: {from,to}, genres: string[], lang, market }
 * @param {Function} search  (q, {offset, market}) => Promise<{ total, items }>
 * @param {object} ctx  { limit, seen: Set<id>, rand, onAttempt(info) }
 * @returns {Promise<{ track, query, year, genre, attempts } | { track: null, tried: string[] }>}
 */
export async function findRandomTrack(opts, search, ctx = {}) {
  const { limit = 10, seen = new Set(), rand = Math.random, onAttempt = () => {} } = ctx;
  const tried = [];

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const year = pickYear(opts.range, rand);
    const genre = opts.genres?.length ? pick(opts.genres, rand) : null;
    const plain = buildQuery({ seed: '', year, genre }).trim();
    // 검색은 앞쪽 1000곡까지만 볼 수 있다. 장르 없이 연도만이면 곡이 훨씬 많아서
    // 무작위 글자를 넣어 매번 다른 묶음이 나오게 한다. 언어를 골랐을 때도 그 언어 글자로 검색한다.
    // 장르를 골랐으면 장르+연도만으로 대부분 1000곡 안이라 글자 없이 바로 찾는다.
    const useSeed = !genre || (opts.lang && opts.lang !== 'any');
    const queries = useSeed ? [buildQuery({ seed: randomSeed(opts.lang, rand), year, genre }), plain] : [plain];

    for (const q of queries) {
      onAttempt({ attempt, query: q });
      tried.push(q);
      const first = await search(q, { offset: 0, market: opts.market });
      if (!first.total) continue;

      const offset = pickOffset(first.total, limit, rand);
      // Spotify가 알려준 전체 개수가 실제보다 클 때가 있어서, 빈 페이지면 첫 페이지로 대신한다
      const page = offset === 0 ? first : await search(q, { offset, market: opts.market });
      const fits = (items) => items.filter((t) => t?.id && !seen.has(t.id) && matchesLanguage(t, opts.lang));
      const candidates = fits(page.items).length ? fits(page.items) : fits(first.items);
      if (candidates.length) {
        return { track: pick(candidates, rand), query: q, year, genre, attempts: attempt };
      }
      break; // 결과는 있었지만 언어·중복으로 걸러짐 → 다른 연도·글자로 새로 시도
    }
  }
  return { track: null, tried };
}
