import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_GENRE, buildQuery, reissueYearOk, matchesLanguage, normalizeRange, pickOffset, pickYear } from '../src/dig.js';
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

test('언어: 흔한 영어 단어가 있는 영어 곡은 버리지 않는다', () => {
  assert.ok(matchesLanguage(track('1', 'Do You Feel Like We Do', 'Frampton Comes Alive!'), 'en'));
  assert.ok(matchesLanguage(track('1', 'Die Young'), 'en'));
  assert.ok(matchesLanguage(track('1', 'La Grange', 'Tres Hombres'), 'en'));
  assert.ok(matchesLanguage(track('1', 'Time of Joy, Time of Songs'), 'en'));
  assert.ok(matchesLanguage(track('1', 'Café Society'), 'en'));
  assert.ok(matchesLanguage(track('1', 'El Paso'), 'en'));
});

test('무작위 곡: 본 곡과 언어 안 맞는 곡은 뺀다', async () => {
  const search = async () => ({ total: 3, items: [track('seen', 'Old'), track('kr', '서울'), track('new', 'New Day')] });
  const r = await findRandomTrack(
    { range: { from: 1970, to: 1970 }, genres: ['funk'], lang: 'en' },
    search,
    { seen: new Set(['seen']), rand: seq(0), emptyYears: new Map() },
  );
  assert.equal(r.track.id, 'new');
  assert.equal(r.genre, 'funk');
});

test('무작위 곡: 장르만 고르면 글자 없이 장르+연도로 검색', async () => {
  const qs = [];
  await findRandomTrack({ range: { from: 1975, to: 1975 }, genres: ['progressive rock'], lang: 'any' }, async (q) => {
    qs.push(q);
    return { total: 1, items: [track('a', 'Trixie-Dixie')] };
  }, { emptyYears: new Map() });
  assert.deepEqual(qs, ['year:1975 genre:"progressive rock"']);
});

test('무작위 곡: 곡 없는 해는 다시 뽑지 않고, 마지막엔 범위 전체로 찾는다', async () => {
  const qs = [];
  // 1900~2026 중 1970년에만 곡이 있는 장르
  const search = async (q) => {
    qs.push(q);
    return /year:1970 |year:1900-2026/.test(q) ? { total: 1, items: [track('p', 'Close to the Edge')] } : { total: 0, items: [] };
  };
  const r = await findRandomTrack({ range: { from: 1900, to: 2026 }, genres: ['progressive rock'], lang: 'any' }, search, { emptyYears: new Map() });
  assert.equal(r.track.id, 'p');
  const yearQs = qs.filter((q) => !q.includes('1900-2026'));
  assert.equal(new Set(yearQs).size, yearQs.length, '같은 빈 해를 두 번 검색하지 않음');
  assert.ok(qs.length <= 9);
});

test('무작위 곡: 끝까지 못 찾으면 시도한 검색어와 이유를 돌려준다', async () => {
  const r = await findRandomTrack({ range: { from: 1950, to: 1960 }, genres: [], lang: 'any' }, async () => ({ total: 0, items: [] }), { emptyYears: new Map() });
  assert.equal(r.track, null);
  assert.ok(r.tried.length > 0);
  assert.ok(r.stats.empty > 0);
});

test('무작위 곡: 이미 다 뽑은 곡뿐이면 실패 대신 다시 들려준다', async () => {
  const r = await findRandomTrack(
    { range: { from: 1970, to: 1971 }, genres: ['zeuhl'], lang: 'any' },
    async () => ({ total: 1, items: [track('m', 'De Futura')] }),
    { seen: new Set(['m']), emptyYears: new Map() },
  );
  assert.equal(r.track.id, 'm');
  assert.equal(r.repeated, true);
});

const albumTrack = (id, albumId, artistId) => ({ id, name: 'T' + id, album: { id: albumId, name: albumId }, artists: [{ id: artistId, name: artistId }] });

test('무작위 곡: 곡이 많은 앨범이 더 자주 뽑히지 않는다 (앨범마다 한 번씩 추첨)', async () => {
  // 한 페이지에 모음집 9곡 + 다른 앨범 1곡
  const items = [...Array.from({ length: 9 }, (_, i) => albumTrack('c' + i, 'comp', 'era')), albumTrack('x', 'solo', 'other')];
  let other = 0;
  for (let i = 0; i < 200; i++) {
    const r = await findRandomTrack({ range: { from: 1972, to: 1972 }, genres: ['progressive rock'], lang: 'any' }, async () => ({ total: 10, items }), { emptyYears: new Map() });
    if (r.track.id === 'x') other++;
  }
  assert.ok(other > 70 && other < 130, `다른 앨범이 약 절반 나와야 함 (${other}/200)`);
});

test('무작위 곡: 최근에 나온 앨범·아티스트는 피하고, 그것뿐이면 그래도 준다', async () => {
  const items = [albumTrack('c1', 'comp', 'era'), albumTrack('n1', 'new', 'nova')];
  const opts = { range: { from: 1972, to: 1972 }, genres: ['progressive rock'], lang: 'any' };
  const r1 = await findRandomTrack(opts, async () => ({ total: 2, items }), { recent: { albums: new Set(['comp']), artists: new Set() }, emptyYears: new Map() });
  assert.equal(r1.track.id, 'n1');
  const r2 = await findRandomTrack(opts, async () => ({ total: 1, items: [items[0]] }), { recent: { albums: new Set(['comp']), artists: new Set(['era']) }, emptyYears: new Map() });
  assert.equal(r2.track.id, 'c1');
});

test('무작위 곡: 예전 기록처럼 이름만 있어도 같은 앨범·아티스트를 피한다', async () => {
  const items = [albumTrack('e2', 'rarities-id', 'era-id'), albumTrack('n1', 'new', 'nova')];
  items[0].album.name = 'Era D\'Acquario - Rarities 1972';
  items[0].artists[0].name = "Era D'Acquario";
  const r = await findRandomTrack({ range: { from: 1972, to: 1972 }, genres: ['progressive rock'], lang: 'any' }, async () => ({ total: 2, items }), {
    recent: { albums: new Set(), artists: new Set(["era d'acquario"]) },
    emptyYears: new Map(),
    rand: () => 0,
  });
  assert.equal(r.track.id, 'n1');
});

test('Spotify 링크 읽기', async () => {
  const { parseSpotifyLink } = await import('../src/dig.js');
  assert.deepEqual(parseSpotifyLink('https://open.spotify.com/intl-ko/track/4uLU6hMCjMI75M1A2tKUQC?si=abc'), { type: 'track', id: '4uLU6hMCjMI75M1A2tKUQC' });
  assert.deepEqual(parseSpotifyLink('spotify:album:4uLU6hMCjMI75M1A2tKUQC'), { type: 'album', id: '4uLU6hMCjMI75M1A2tKUQC' });
  assert.deepEqual(parseSpotifyLink('https://open.spotify.com/artist/4uLU6hMCjMI75M1A2tKUQC'), { type: 'artist', id: '4uLU6hMCjMI75M1A2tKUQC' });
  assert.equal(parseSpotifyLink('King Crimson'), null);
});

test('검색어: 글자 방식은 장르를 따옴표 글자로 넣는다', () => {
  assert.equal(buildQuery({ seed: '', year: 1972, genre: 'gospel', by: 'text' }), '"gospel" year:1972');
  assert.equal(buildQuery({ seed: '', year: 1972, genre: 'gospel', by: 'tag' }), 'year:1972 genre:"gospel"');
  assert.equal(buildQuery({ seed: '', year: '1970-1979', genre: null, by: 'text' }), 'year:1970-1979');
});

test('무작위 곡: 섞어서 모드는 이름표와 글자 검색을 둘 다 쓴다', async () => {
  const qs = new Set();
  for (let i = 0; i < 40; i++) {
    await findRandomTrack({ range: { from: 1972, to: 1972 }, genres: ['gospel'], lang: 'any', genreMode: 'mix' }, async (q) => {
      qs.add(q.startsWith('"') ? 'text' : 'tag');
      return { total: 1, items: [track('g' + i, 'Walk With Me')] };
    }, { emptyYears: new Map() });
  }
  assert.deepEqual([...qs].sort(), ['tag', 'text']);
});

test('저작권 표기에서 레이블 이름 꺼내기', async () => {
  const { labelFromCopyright } = await import('../src/dig.js');
  assert.equal(labelFromCopyright('℗ 2016 Tompkins Square'), 'Tompkins Square');
  assert.equal(labelFromCopyright('(P) 1975 Jewel Records, Inc.'), 'Jewel Records, Inc.');
  assert.equal(labelFromCopyright('2008 Numero Group'), 'Numero Group');
  assert.equal(labelFromCopyright('© 1972-2016 Light In The Attic'), 'Light In The Attic');
  assert.equal(labelFromCopyright('℗ 2016'), null);
});

test('검색어: 레이블, 연도 없이', () => {
  assert.equal(buildQuery({ seed: 'a', year: null, genre: null, label: 'Numero Group' }), 'a label:"Numero Group"');
  assert.equal(buildQuery({ seed: '', year: 1970, genre: 'soul', label: 'Numero Group' }), 'year:1970 genre:"soul" label:"Numero Group"');
});

test('무작위 곡: 레이블을 고르면 기본은 연도 없이 무작위 글자 + 레이블로 찾는다', async () => {
  const qs = [];
  const r = await findRandomTrack({ range: { from: 1960, to: 1970 }, genres: [], labels: ['Numero Group'], lang: 'any' }, async (q) => {
    qs.push(q);
    return { total: 100, items: [track('rj', 'Take Me For a Little While')] };
  }, { emptyYears: new Map() });
  assert.equal(r.track.id, 'rj');
  assert.equal(r.label, 'Numero Group');
  assert.match(qs[0], /^\S+ label:"Numero Group"$/);
  assert.ok(!qs[0].includes('year:'));
});

test('무작위 곡: 레이블 + 연도 조건 켜면 연도도 넣는다', async () => {
  const qs = [];
  await findRandomTrack({ range: { from: 2015, to: 2015 }, genres: [], labels: ['Numero Group'], labelYear: true, lang: 'any' }, async (q) => {
    qs.push(q);
    return { total: 1, items: [track('rj', 'x')] };
  }, { emptyYears: new Map() });
  assert.match(qs[0], /year:2015 label:"Numero Group"$/);
});

test('레이블 이름 표기 후보', async () => {
  const { labelVariants } = await import('../src/dig.js');
  assert.deepEqual(labelVariants('Numero Group').slice(0, 3), ['Numero Group', 'Numero Group Records', 'Numero Group Recordings']);
  assert.deepEqual(labelVariants('Soul Jazz Records').slice(0, 3), ['Soul Jazz Records', 'Soul Jazz', 'Soul Jazz Recordings']);
  assert.ok(labelVariants('The Numero Group').includes('Numero Group'));
});

test('원래 연도 짐작: 저작권 줄의 더 이른 연도', async () => {
  const { originalYearHint } = await import('../src/dig.js');
  assert.equal(originalYearHint(['© 2016 Numero Group', '℗ 1975 Jewel Records'], '2016-05-13'), 1975);
  assert.equal(originalYearHint(['© 2015 Numero Group', '℗ 2015 Numero Group'], '2015-06-23'), null);
  assert.equal(originalYearHint(['℗ 1968, 2010 Sundazed Music'], '2010'), 1968);
  assert.equal(originalYearHint([], '1999'), null);
});

test('다른 사이트 검색어: 첫 아티스트 + 리마스터 표기 뺀 제목', async () => {
  const { searchTerms, externalSearchLinks } = await import('../src/dig.js');
  assert.equal(searchTerms('Curtis Mayfield', 'Move On Up - 2004 Remaster'), 'Curtis Mayfield Move On Up');
  assert.equal(searchTerms('Trace, Rick van der Linden', 'Trixie-Dixie'), 'Trace Trixie-Dixie');
  assert.equal(searchTerms('The Royal Jesters', 'Take Me For a Little While (Mono Version)'), 'The Royal Jesters Take Me For a Little While');
  assert.equal(searchTerms('Era D\'Acquario', 'L\'indifferenza'), 'Era D\'Acquario L\'indifferenza');
  assert.equal(externalSearchLinks('a b').bandcamp, 'https://bandcamp.com/search?q=a%20b');
});

test('레이블 확인: 실제 레이블이 같은지', async () => {
  const { labelMatches } = await import('../src/dig.js');
  assert.ok(labelMatches({ label: 'Numero Group' }, 'Numero Group'));
  assert.ok(labelMatches({ label: 'Soul Jazz Records' }, 'Soul Jazz'));
  assert.ok(labelMatches({ label: 'KENT' }, 'Kent'));
  assert.ok(!labelMatches({ label: 'Kent Music Group' }, 'Kent'));
  assert.ok(!labelMatches({ label: 'Clark Kent' }, 'Kent'));
  assert.ok(labelMatches({ label: 'Ace', copyrights: [{ text: '℗ 2004 Kent Records' }] }, 'Kent'));
  assert.ok(!labelMatches({ label: 'DistroKid', copyrights: [{ text: '℗ 2021 Kent Smith Productions' }] }, 'Kent'));
});

test('무작위 곡: 레이블이 다른 앨범은 버리고 맞는 곡을 고른다', async () => {
  const items = [albumTrack('bad', 'kentmusic', 'x'), albumTrack('good', 'acekent', 'y')];
  const labelsByAlbum = { kentmusic: 'Kent Music Group', acekent: 'Kent' };
  const { labelMatches } = await import('../src/dig.js');
  const checked = [];
  const r = await findRandomTrack({ range: { from: 1960, to: 1970 }, genres: [], labels: ['Kent'], lang: 'any' }, async () => ({ total: 2, items }), {
    emptyYears: new Map(),
    rand: () => 0, // 항상 첫 후보(레이블이 다른 앨범)부터 고르게
    verifyLabel: async (t, label) => {
      checked.push(t.id);
      return labelMatches({ label: labelsByAlbum[t.album.id] }, label);
    },
  });
  assert.equal(r.track.id, 'good');
  assert.deepEqual(checked, ['bad', 'good']);
});

test('레이블 확인: 흔한 이름(Kent)은 모회사(Ace)가 저작권 줄에 있어야', async () => {
  const { labelMatches } = await import('../src/dig.js');
  assert.ok(labelMatches({ label: 'Kent', copyrights: [{ text: '℗ 2004 Ace Records Ltd' }] }, 'Kent', 'Ace'));
  assert.ok(!labelMatches({ label: 'Kent', copyrights: [{ text: '℗ 2024 Kent' }] }, 'Kent', 'Ace'));
  assert.ok(!labelMatches({ label: 'Young kentha', copyrights: [] }, 'Kent', 'Ace'));
});

test('무작위 곡: 장르 없음은 검색어에 장르를 넣지 않고, 이름표 있는 아티스트 곡은 건너뛴다', async () => {
  const items = [
    { id: 'tagged', name: 'A', artists: [{ id: 'pop', name: 'Pop Star' }], album: { id: 'al1', name: 'X' } },
    { id: 'plain', name: 'B', artists: [{ id: 'jesters', name: 'Royal Jesters' }], album: { id: 'al2', name: 'Y' } },
  ];
  const queries = [];
  const genresOf = { pop: ['pop'], jesters: [] };
  for (let i = 0; i < 10; i++) {
    const r = await findRandomTrack({ range: { from: 1968, to: 1968 }, genres: [NO_GENRE], lang: 'any' }, async (q) => {
      queries.push(q);
      return { total: 2, items };
    }, { emptyYears: new Map(), checkNoGenre: async (t) => t.artists.every((a) => !genresOf[a.id].length) });
    assert.equal(r.track.id, 'plain');
    assert.equal(r.genre, NO_GENRE);
  }
  assert.ok(queries.every((q) => !q.includes('genre:') && q.includes('year:1968')), queries.join(' / '));
});

test('무작위 곡: soul + 장르 없음은 둘을 번갈아 쓴다', async () => {
  const seen = new Set();
  for (let i = 0; i < 30; i++) {
    const r = await findRandomTrack({ range: { from: 1970, to: 1970 }, genres: ['soul', NO_GENRE], lang: 'any' }, async (q) => ({ total: 1, items: [{ id: 't' + i, name: 'S', artists: [{ id: 'a', name: 'A' }], album: { id: 'b' + i } }] }), {
      emptyYears: new Map(), checkNoGenre: async () => true,
    });
    seen.add(r.genre);
  }
  assert.deepEqual([...seen].sort(), [NO_GENRE, 'soul'].sort());
});

test('재발매 연도 판단: 원곡 연도 짐작 → 발매일 → 늦으면 재발매로 통과(신보 레이블은 제외)', () => {
  const range = { from: 1950, to: 2000 };
  assert.equal(reissueYearOk({ hint: 1968, released: 2015, range }), true);
  assert.equal(reissueYearOk({ hint: 2005, released: 2015, range }), false);
  assert.equal(reissueYearOk({ hint: null, released: 1972, range }), true);
  assert.equal(reissueYearOk({ hint: null, released: 1940, range }), false);
  assert.equal(reissueYearOk({ hint: null, released: 2015, range }), true); // Royal Jesters (Numero 2015)
  assert.equal(reissueYearOk({ hint: null, released: 2015, range, newLabel: true }), false);
});

test('무작위 곡: 재발매 차례에는 연도 없이 레이블로 찾고, 원곡 연도 확인을 거친다', async () => {
  const queries = [];
  let checked = 0;
  const r = await findRandomTrack(
    { range: { from: 1960, to: 2000 }, genres: [], lang: 'any', reissue: { labels: ['Numero Group'], share: 1 } },
    async (q) => { queries.push(q); return { total: 1, items: [{ id: 'rj', name: 'Take Me', artists: [{ id: 'a', name: 'Royal Jesters' }], album: { id: 'al', release_date: '2015' } }] }; },
    { emptyYears: new Map(), verifyReissueYear: async () => { checked++; return true; } },
  );
  assert.equal(r.track.id, 'rj');
  assert.equal(r.label, 'Numero Group');
  assert.equal(r.reissue, true);
  assert.ok(queries[0].includes('label:"Numero Group"') && !queries[0].includes('year:'), queries[0]);
  assert.equal(checked, 1);
});
