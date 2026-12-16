// 고르기 쉽게 묶어 둔 장르 목록. 이름은 Spotify가 쓰는 영어 장르명.
// 여기 없는 장르는 화면에서 직접 입력하면 된다 (Spotify 장르는 수천 개).
export const GENRE_GROUPS = [
  ['록', ['progressive rock', 'psychedelic rock', 'krautrock', 'art rock', 'space rock', 'symphonic rock', 'canterbury scene', 'zeuhl', 'jazz rock', 'hard rock', 'glam rock', 'garage rock', 'surf rock', 'folk rock', 'blues rock', 'southern rock', 'classic rock', 'post-punk', 'new wave', 'shoegaze', 'dream pop', 'anatolian rock']],
  ['소울·펑크', ['soul', 'funk', 'northern soul', 'motown', 'rhythm and blues', 'doo-wop', 'gospel', 'psychedelic soul', 'deep funk', 'boogie', 'disco', 'italo disco']],
  ['재즈', ['jazz', 'jazz funk', 'jazz fusion', 'spiritual jazz', 'hard bop', 'bebop', 'cool jazz', 'free jazz', 'soul jazz', 'latin jazz', 'vocal jazz', 'big band', 'ethio-jazz']],
  ['포크·블루스', ['folk', 'acid folk', 'psychedelic folk', 'singer-songwriter', 'blues', 'delta blues', 'country', 'bluegrass']],
  ['라틴·브라질', ['bossa nova', 'samba', 'mpb', 'tropicalia', 'salsa', 'boogaloo', 'cumbia', 'bolero', 'flamenco', 'tango', 'fado']],
  ['아프리카·카리브', ['afrobeat', 'highlife', 'afro-funk', 'reggae', 'dub', 'rocksteady', 'ska', 'dancehall', 'calypso', 'soca']],
  ['아시아', ['city pop', 'kayokyoku', 'enka', 'j-rock', 'j-pop', 'k-pop', 'korean indie', 'trot', 'c-pop', 'cantopop', 'bollywood', 'qawwali']],
  ['유럽 팝', ['chanson', 'french pop', 'ye-ye', 'italian pop', 'cantautori', 'schlager', 'europop']],
  ['전자·힙합', ['hip hop', 'boom bap', 'trip hop', 'house', 'deep house', 'techno', 'detroit techno', 'electro', 'drum and bass', 'jungle', 'uk garage', 'ambient', 'synth-pop', 'new age', 'downtempo']],
  ['기타', ['soundtrack', 'exotica', 'lounge', 'easy listening', 'library music', 'minimalism', 'contemporary classical', 'baroque', 'gamelan']],
];

// 희귀 음반을 재발매하는 레이블(디거들이 많이 보는 곳)을 분야별로 묶었다.
// 이름은 Spotify 표기와 같아야 검색된다. 화면의 '레이블 이름 확인'으로 실제 표기를 맞출 수 있다.
export const LABEL_GROUPS = [
  ['미국 소울·펑크·가스펠', '지역 소규모 레이블의 60~70년대 소울·가스펠·펑크 재발매', [
    'Numero Group', 'Now-Again Records', 'Kent', 'Ace Records', 'Jazzman', 'BBE', 'Athens Of The North',
    'Tompkins Square', 'Real Gone Music', 'Big Crown Records', 'Craft Recordings',
  ]],
  ['아프리카·중동', '70년대 아프리카 펑크·하이라이프, 중동·북아프리카 사이키', [
    'Analog Africa', 'Strut', 'Soundway Records', 'Sahel Sounds', 'Awesome Tapes From Africa',
    'Habibi Funk Records', 'Sublime Frequencies', 'Ostinato Records',
  ]],
  ['브라질·라틴', 'MPB·삼바·보사노바, 라틴 소울·쿰비아', [
    'Mr Bongo', 'Far Out Recordings', 'Vampisoul', 'Soul Jazz Records', 'Luaka Bop', 'Discos Fuentes',
  ]],
  ['아시아', '일본 시티팝·환경음악, 동남아·대만·한국 옛 록·팝', [
    'Light In The Attic', 'WEWANTSOUNDS', 'Em Records', 'Cultures Of Soul', 'Finders Keepers Records',
  ]],
  ['사이키·포크·록', '60~70년대 사이키델릭·애시드 포크·개러지 록', [
    'Sundazed Music', 'Guerssen', 'Shadoks Music', 'Trikont', 'Riverman Records',
  ]],
  ['라이브러리·사운드트랙', '방송·영화용으로 만든 연주곡 (샘플 소스로 유명)', [
    'KPM', 'De Wolfe Music', 'Bruton Music', 'Sonoton', 'Be With Records', 'Cinedelic Records',
  ]],
];
// 한 번에 고르는 레이블 묶음. [이름, 설명, 레이블들]
export const LABEL_SETS = [
  ['칸예 계열', '2018년 와이오밍 앨범들(ye·Daytona·K.T.S.E. 등) 샘플이 많이 나온 재발매 레이블', ['Now-Again Records', 'Numero Group', 'Light In The Attic']],
];
export const LABEL_PRESETS = LABEL_GROUPS.flatMap(([, , labels]) => labels);

// 옛 음반 재발매와 함께 신보도 많이 내는 레이블. 연도를 자를 때는 원곡 연도 증거(저작권 줄)가 있어야 통과.
export const LABEL_NEW_RELEASES = new Set(['Big Crown Records', 'Luaka Bop']);

// 이름이 흔해서 레이블 칸만으로는 구분이 안 되는 레이블: 저작권 줄(또는 레이블 칸)에 모회사 이름이 있어야 인정한다.
// 예: 'Kent'는 개인 아티스트도 레이블 이름으로 쓴다 → Ace Records의 Kent만 통과.
export const LABEL_OWNERS = { Kent: 'Ace' };
