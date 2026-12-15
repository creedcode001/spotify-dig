import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildQuery, matchesLanguage, normalizeRange, pickOffset, pickYear } from '../src/dig.js';
import { findRandomTrack } from '../src/generate.js';

const seq = (...values) => {
  let i = 0;
  return () => values[i++ % values.length];
};
const track = (id, name, album = '', artist = 'X') => ({ id, name, album: { name: album }, artists: [{ name: artist }] });

test('연도 범위: 빈 값은 전체, 거꾸로 넣으면 뒤집고, 범위 밖은 자른다', () => {
  assert.deepEqual(normalizeRange('', '', 2026), { from: 1900, to: 2026 });
  assert.deepEqual(normalizeRange('2000', '1970', 2026), { from: 1970, to: 2000 });
  assert.deepEqual(normalizeRange('1800', '2100', 2026), { from: 1900, to: 2026 });
  assert.deepEqual(normalizeRange('1950', '1967', 2026), { from: 1950, to: 1967 });
});

test('연도 뽑기: 범위 양 끝도 나온다', () => {
  const r = { from: 1930, to: 2010 };
  assert.equal(pickYear(r, () => 0), 1930);
  assert.equal(pickYear(r, () => 0.9999), 2010);
  assert.equal(pickYear({ from: 1975, to: 1975 }, Math.random), 1975);
});

test('검색어: 공백 있는 장르는 따옴표로 묶는다', () => {
  assert.equal(buildQuery({ seed: 'a', year: 1972, genre: 'progressive rock' }), 'a year:1972 genre:"progressive rock"');
  assert.equal(buildQuery({ seed: 'a', year: 1972, genre: null }), 'a year:1972');
});

test('offset: 1000을 넘지 않고, 결과가 적으면 0', () => {
  assert.equal(pickOffset(5, 10, () => 0.5), 0);
  assert.equal(pickOffset(50000, 10, () => 0.9999), 990);
  assert.equal(pickOffset(25, 10, () => 0.9999), 15);
});

test('언어: 글자가 다른 언어는 글자로 판정', () => {
  assert.ok(matchesLanguage(track('1', '사랑했지만'), 'ko'));
  assert.ok(!matchesLanguage(track('1', 'Love Song'), 'ko'));
  assert.ok(matchesLanguage(track('1', '真夜中のドア'), 'ja'));
  assert.ok(matchesLanguage(track('1', 'Кино'), 'ru'));
  assert.ok(!matchesLanguage(track('1', '真夜中のドア'), 'zh'));
});

test('언어: 영어는 다른 알파벳 언어 흔적이 없어야 한다', () => {
  assert.ok(matchesLanguage(track('1', 'Strange Brew', 'Disraeli Gears'), 'en'));
  assert.ok(!matchesLanguage(track('1', 'Corazón de melón'), 'en'));
  assert.ok(!matchesLanguage(track('1', 'Je t’aime mon amour'), 'en'));
  assert.ok(!matchesLanguage(track('1', '사랑'), 'en'));
});

test('언어: 스페인어·포르투갈어·프랑스어 추정', () => {
  assert.ok(matchesLanguage(track('1', 'El amor de mi vida'), 'es'));
  assert.ok(matchesLanguage(track('1', 'Não identificado'), 'pt'));
  assert.ok(matchesLanguage(track('1', 'La chanson de Prévert'), 'fr'));
  assert.ok(!matchesLanguage(track('1', 'Strange Brew'), 'es'));
});

test('무작위 곡: 결과 없는 검색은 건너뛰고, 본 곡과 언어 안 맞는 곡은 뺀다', async () => {
  const calls = [];
  const search = async (q, { offset }) => {
    calls.push([q, offset]);
    if (calls.length <= 2) return { total: 0, items: [] }; // 첫 시도: 글자 넣은 것, 뺀 것 모두 0
    return { total: 3, items: [track('seen', 'Old'), track('kr', '서울'), track('new', 'New Day')] };
  };
  const r = await findRandomTrack(
    { range: { from: 1970, to: 1970 }, genres: ['funk'], lang: 'en' },
    search,
    { seen: new Set(['seen']), rand: seq(0) },
  );
  assert.equal(r.track.id, 'new');
  assert.equal(r.year, 1970);
  assert.equal(r.genre, 'funk');
  assert.equal(r.attempts, 2);
  assert.match(calls[0][0], /year:1970 genre:"funk"$/);
});

test('무작위 곡: 장르만 고르면 글자 없이 장르+연도로 검색', async () => {
  const qs = [];
  await findRandomTrack({ range: { from: 1975, to: 1975 }, genres: ['progressive rock'], lang: 'any' }, async (q) => {
    qs.push(q);
    return { total: 1, items: [track('a', 'Trixie-Dixie')] };
  });
  assert.deepEqual(qs, ['year:1975 genre:"progressive rock"']);
});

test('무작위 곡: 끝까지 못 찾으면 시도한 검색어를 돌려준다', async () => {
  const r = await findRandomTrack({ range: { from: 1950, to: 1960 }, genres: [], lang: 'any' }, async () => ({ total: 0, items: [] }));
  assert.equal(r.track, null);
  assert.ok(r.tried.length > 0);
});
