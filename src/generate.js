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
    // 무작위 글자를 넣어 매번 다른 곡 묶음이 나오게 한다. 결과가 0이면 글자를 빼고 한 번 더.
    const queries = [buildQuery({ seed: randomSeed(opts.lang, rand), year, genre }), buildQuery({ seed: '', year, genre }).trim()];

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
