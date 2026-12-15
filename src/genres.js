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

// 희귀 음반을 재발매하는 레이블(디거들이 많이 보는 곳). Spotify 표기와 정확히 같아야 검색된다.
// 다르면 '곡 정보' 화면에서 실제 표기를 확인해 추가한다.
export const LABEL_PRESETS = [
  'Numero Group', 'Light In The Attic', 'Now-Again Records', 'Tompkins Square', 'Soul Jazz Records',
  'Analog Africa', 'Strut', 'Mr Bongo', 'Jazzman', 'Luaka Bop', 'Ace Records', 'Kent',
  'Sublime Frequencies', 'Habibi Funk Records', 'Sundazed Music', 'Vampisoul', 'Finders Keepers Records',
  'Cultures Of Soul', 'Athens Of The North', 'BBE', 'Trikont', 'Real Gone Music',
];
