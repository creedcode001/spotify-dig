// 순수 로직: 검색어 만들기, 연도 고르기, 언어 판정.
// 브라우저와 Node 테스트에서 똑같이 돌아가도록 외부 의존성 없이 쓴다.

export const MIN_YEAR = 1900;
export const thisYear = () => new Date().getFullYear();

// rand: 0 이상 1 미만을 돌려주는 함수. 테스트에서 고정값을 넣을 수 있게 인자로 받는다.
export function randInt(min, max, rand = Math.random) {
  return min + Math.floor(rand() * (max - min + 1));
}

export function pick(list, rand = Math.random) {
  return list[Math.floor(rand() * list.length)];
}

// 사용자가 넣은 연도 범위를 바로잡는다. 비었으면 전체 기간, 거꾸로 넣으면 뒤집는다.
export function normalizeRange(from, to, now = thisYear()) {
  const clamp = (y, fallback) => {
    const n = Number.parseInt(y, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(Math.max(n, MIN_YEAR), now);
  };
  let a = clamp(from, MIN_YEAR);
  let b = clamp(to, now);
  if (a > b) [a, b] = [b, a];
  return { from: a, to: b };
}

// 범위 안에서 연도 하나를 고른다.
// 범위 전체(year:1930-2010)로 검색하면 최근의 인기곡 쪽으로 쏠리기 때문에,
// 매번 연도 하나를 고르게 뽑아서 옛날 곡도 같은 비율로 나오게 한다.
export function pickYear(range, rand = Math.random) {
  return randInt(range.from, range.to, rand);
}

// 언어별 검색 단어. 무작위 글자 하나로 검색하되, 언어를 고르면
// 그 언어에서 흔한 글자·단어로 검색해서 맞는 곡이 나올 확률을 높인다.
const LATIN = 'abcdefghijklmnopqrstuvwxyz'.split('');
const SEEDS = {
  any: LATIN,
  en: [...LATIN, 'the', 'love', 'you', 'my', 'me', 'night', 'day', 'baby', 'time', 'heart', 'blue', 'man', 'girl', 'home'],
  ko: '가나다라마바사아자차카타파하사랑나너우리밤별꿈눈비바람마음하늘'.split(''),
  ja: 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわを'.split(''),
  zh: '我你他的爱心月夜花风雨天人歌梦情'.split(''),
  ru: 'абвгдежзиклмнопрстуфхцчшэюя'.split(''),
  es: ['de', 'la', 'el', 'que', 'mi', 'tu', 'amor', 'los', 'por', 'con', 'corazón', 'noche', 'vida'],
  pt: ['de', 'que', 'meu', 'você', 'amor', 'não', 'samba', 'coração', 'dia', 'minha'],
  fr: ['le', 'la', 'les', 'de', 'et', 'je', 'tu', 'mon', 'amour', 'pour', 'chanson', "c'est"],
  de: ['der', 'die', 'das', 'und', 'ich', 'du', 'ein', 'nicht', 'liebe', 'mein'],
  it: ['il', 'la', 'di', 'che', 'amore', 'mio', 'non', 'per', 'canzone', 'una'],
};

export function randomSeed(lang, rand = Math.random) {
  return pick(SEEDS[lang] ?? SEEDS.any, rand);
}

// Spotify 검색어. genre에 공백이 있으면 따옴표로 묶어야 한 장르로 인식된다.
// by: 'tag' = Spotify 장르 이름표로 찾기(정확, 이름표 없는 아티스트는 안 나옴)
//     'text' = 곡·앨범·아티스트 이름에 그 글자가 있는 것 찾기(이름표 없어도 나옴)
// label: 레이블 이름(label:"..."). year가 null이면 연도 조건 없이 찾는다.
// 장르 목록의 특별한 선택지: 아티스트에 장르 이름표가 하나도 없는 곡 (예: Ghost Town 원곡 Royal Jesters).
// 검색으로는 거를 수 없어서, 무작위 검색 후 아티스트를 확인해 고른다.
export const NO_GENRE = '(장르 없음)';

export function buildQuery({ seed, year, genre, by = 'tag', label }) {
  const g = genre?.replaceAll('"', '');
  const parts = [seed];
  if (g && by === 'text') parts.push(`"${g}"`);
  if (year != null) parts.push(`year:${year}`);
  if (g && by !== 'text') parts.push(`genre:"${g}"`);
  if (label) parts.push(`label:"${label.replaceAll('"', '')}"`);
  return parts.filter(Boolean).join(' ');
}

// Spotify 검색은 offset + limit이 1000을 넘을 수 없다.
export const MAX_OFFSET_END = 1000;
export function pickOffset(total, limit, rand = Math.random) {
  const last = Math.min(total, MAX_OFFSET_END) - limit;
  return last <= 0 ? 0 : randInt(0, last, rand);
}

// ---- 언어 판정 ----
// Spotify에는 곡의 언어 정보가 없다. 제목·앨범·아티스트 이름에 쓰인 글자로 짐작한다.
// 글자가 다른 언어(한·일·중·러 등)는 잘 맞고, 알파벳을 같이 쓰는 언어끼리는 대략만 맞는다.
const SCRIPT_TESTS = {
  ko: /\p{Script=Hangul}/u,
  ja: /[\p{Script=Hiragana}\p{Script=Katakana}]/u,
  han: /\p{Script=Han}/u,
  ru: /\p{Script=Cyrillic}/u,
  other: /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Greek}\p{Script=Thai}\p{Script=Devanagari}]/u,
};

// 영어 제목에도 흔한 단어(do, die, me, o, im, lo 등)는 넣지 않는다. 영어 곡을 잘못 버리게 된다.
const STOPWORDS = {
  es: ['el', 'los', 'las', 'que', 'mi', 'tu', 'y', 'con', 'por', 'para', 'amor', 'corazón', 'una', 'del', 'quiero', 'noche', 'vida'],
  pt: ['os', 'que', 'meu', 'minha', 'você', 'não', 'pra', 'amor', 'coração', 'uma', 'samba', 'saudade', 'eu', 'nao'],
  fr: ['le', 'les', 'et', 'je', 'mon', 'ma', 'pour', 'avec', 'une', 'des', 'du', 'chanson', 'amour', 'est', 'dans', 'sur', 'pas'],
  de: ['der', 'das', 'und', 'ich', 'ein', 'eine', 'nicht', 'mit', 'liebe', 'mein', 'ist', 'auf', 'dem', 'den'],
  it: ['il', 'gli', 'di', 'che', 'mio', 'mia', 'non', 'per', 'una', 'amore', 'canzone', 'nel', 'della'],
};
// 언어마다 거의 그 언어에만 나오는 글자
const MARKS = { es: /[ñ¿¡]/i, pt: /[ãõ]/i, fr: /[œ]|[èêë]/i, de: /[ßäöü]/i, it: /[ìò]/i };

function words(text) {
  return text.toLowerCase().split(/[^\p{L}']+/u).filter(Boolean);
}

// 문장 하나가 어떤 언어로 보이는지 점수를 매긴다.
export function latinScores(text) {
  const ws = new Set(words(text));
  const scores = {};
  for (const [lang, list] of Object.entries(STOPWORDS)) {
    let s = list.filter((w) => ws.has(w)).length;
    if (MARKS[lang].test(text)) s += 2;
    scores[lang] = s;
  }
  return scores;
}

export function detectScript(text) {
  if (SCRIPT_TESTS.ko.test(text)) return 'ko';
  if (SCRIPT_TESTS.ja.test(text)) return 'ja';
  if (SCRIPT_TESTS.han.test(text)) return 'zh';
  if (SCRIPT_TESTS.ru.test(text)) return 'ru';
  if (SCRIPT_TESTS.other.test(text)) return 'other';
  return 'latin';
}

// track: { name, album: { name }, artists: [{ name }] }
export function matchesLanguage(track, lang) {
  if (!lang || lang === 'any') return true;
  // 제목과 앨범명이 언어를 가장 잘 드러낸다. 아티스트 이름은 외국어 곡도 영어 이름이 많아 보조로만 쓴다.
  const main = `${track.name ?? ''} ${track.album?.name ?? ''}`;
  const all = `${main} ${(track.artists ?? []).map((a) => a.name).join(' ')}`;
  const script = detectScript(all);

  if (['ko', 'ja', 'zh', 'ru'].includes(lang)) return script === lang;
  if (script !== 'latin') return false;

  const scores = latinScores(main);
  const best = Math.max(...Object.values(scores));
  if (lang === 'en') {
    // 영어: 누가 봐도 외국어인 것만 뺀다.
    // 다른 언어 단서가 2개 이상이거나(Je t'aime mon amour), 단서 1개 + 악센트 글자(Corazón de melón)일 때.
    // 단서 하나만("La Grange", "El Paso")이나 악센트만("Café Society")은 영어로 둔다.
    const accent = /[À-ÿ]/.test(main);
    return !(best >= 2 || (best >= 1 && accent));
  }
  // 스페인어 등: 그 언어 점수가 1 이상이고 가장 높을 것
  return scores[lang] > 0 && scores[lang] === best;
}

export const LANGUAGES = [
  ['any', '상관없음'],
  ['en', '영어 (추정)'],
  ['ko', '한국어'],
  ['ja', '일본어'],
  ['zh', '중국어'],
  ['ru', '러시아어 (키릴 문자)'],
  ['es', '스페인어 (추정)'],
  ['pt', '포르투갈어 (추정)'],
  ['fr', '프랑스어 (추정)'],
  ['de', '독일어 (추정)'],
  ['it', '이탈리아어 (추정)'],
];

// Spotify 링크·주소에서 종류와 아이디 꺼내기.
// 예: https://open.spotify.com/intl-ko/track/4uLU6hMCjMI75M1A2tKUQC?si=..., spotify:album:xxx
export function parseSpotifyLink(text) {
  const m = String(text ?? '').trim().match(/(?:open\.spotify\.com\/(?:intl-[a-z-]+\/)?|spotify:)(track|album|artist)[/:]([A-Za-z0-9]{22})/);
  return m ? { type: m[1], id: m[2] } : null;
}

// 저작권 표기에서 레이블 이름 꺼내기. 예: "℗ 2016 Tompkins Square" → "Tompkins Square"
// "(P) 1975 Jewel Records, Inc." → "Jewel Records, Inc.", "2008 Numero Group" → "Numero Group"
export function labelFromCopyright(text) {
  const t = String(text ?? '')
    .replace(/^\s*(?:[©℗]|\((?:p|c)\))\s*/i, '')
    .replace(/^(?:\d{4}(?:\s*[,/-]\s*\d{4})*)\s*/, '')
    .replace(/^(?:under (?:exclusive )?licen[cs]e to|licen[cs]ed to|marketed by|distributed by)\s+/i, '')
    .trim();
  return t || null;
}

// 레이블 이름 표기 후보. Spotify 표기와 조금 다를 때(Records 유무, The 유무 등) 차례로 시도한다.
export function labelVariants(name) {
  const n = String(name ?? '').trim();
  if (!n) return [];
  const base = n.replace(/\s+(Records|Recordings|Music)$/i, '');
  return [...new Set([n, `${base} Records`, base, `${base} Recordings`, `${base} Music`, n.replace(/^The\s+/i, '')])];
}

// 원래 발매 연도 짐작: 저작권 줄(℗·©)에 발매일보다 이른 연도가 있으면 그게 원래 녹음·발매 연도일 가능성이 크다.
// 예: 발매일 2016, "℗ 1975 Jewel Records" → 1975. 재발매 연도만 적힌 경우(Numero 등)는 알 수 없음(null).
export function originalYearHint(copyrightTexts, releaseDate) {
  const released = Number.parseInt(String(releaseDate ?? '').slice(0, 4), 10);
  const years = (copyrightTexts ?? [])
    .flatMap((t) => String(t).match(/\b(19\d{2}|20\d{2})\b/g) ?? [])
    .map(Number)
    .filter((y) => y >= 1900 && (!released || y < released));
  return years.length ? Math.min(...years) : null;
}

// 재발매 레이블에서 뽑은 곡이 연도 범위에 맞는지. 발매일은 재발매 날짜라서 이렇게 판단한다.
// 1) 저작권 줄에 발매일보다 이른 연도가 있으면(=원곡 연도 짐작) 그 연도로 판단
// 2) 없으면 발매일이 범위 안이면 통과, 범위보다 이르면 탈락
// 3) 발매일이 범위보다 늦으면 재발매로 보고 통과. 단 신보를 많이 내는 레이블(newLabel)은 증거가 없으니 탈락
export function reissueYearOk({ hint, released, range, newLabel = false }) {
  const inRange = (y) => y >= range.from && y <= range.to;
  if (hint != null) return inRange(hint);
  if (!Number.isFinite(released)) return !newLabel;
  if (inRange(released)) return true;
  if (released < range.from) return false;
  return !newLabel;
}

// 다른 사이트에서 찾을 검색어: 첫 아티스트 + 곡 제목(리마스터·버전 표기는 뺀다).
// 예: "Move On Up - 2004 Remaster" → "Curtis Mayfield Move On Up"
export function searchTerms(artists, title) {
  const artist = String(artists ?? '').split(', ')[0].trim();
  const clean = String(title ?? '')
    .replace(/\s+-\s+.*(remaster|version|mix|edit|mono|stereo|live|single).*$/i, '')
    .replace(/\s*[([][^)\]]*(remaster|version|mono|stereo|bonus)[^)\]]*[)\]]/gi, '')
    .trim();
  return `${artist} ${clean}`.trim();
}

export function externalSearchLinks(terms) {
  const q = encodeURIComponent(terms);
  return {
    youtube: `https://www.youtube.com/results?search_query=${q}`,
    bandcamp: `https://bandcamp.com/search?q=${q}`,
    discogs: `https://www.discogs.com/search/?q=${q}&type=all`,
  };
}

// 앨범의 실제 레이블이 고른 레이블과 같은지. 대소문자·Records/Music 같은 꼬리말·문장부호는 무시한다.
// 레이블 칸이 같거나, 저작권 줄에 그 레이블 이름이 단어 그대로 들어 있으면 같다고 본다.
const normLabel = (x) => String(x ?? '').toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .replace(/\b(records?|recordings?|music|label|ltd|inc|llc|co|the)\b/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();
// owner: 모회사 이름(예: Kent → Ace). 있으면 레이블 칸이나 저작권 줄에 그 이름도 있어야 한다.
export function labelMatches(album, label, owner) {
  const want = normLabel(label);
  if (!want) return true;
  const sameLabel = normLabel(album?.label) === want || (album?.copyrights ?? []).some((c) => {
    const l = normLabel(labelFromCopyright(c.text));
    return ` ${l} `.includes(` ${want} `) && l.split(' ').length <= want.split(' ').length + 1;
  });
  if (!sameLabel || !owner) return sameLabel;
  const o = normLabel(owner);
  return [album?.label, ...(album?.copyrights ?? []).map((c) => c.text)].some((t) => ` ${normLabel(t)} `.includes(` ${o} `));
}
