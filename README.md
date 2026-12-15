# Dig — Spotify 무작위 곡 디깅

조건(연도 범위·장르·언어·마켓) 안에서 Spotify 곡을 무작위로 뽑아 바로 들어보는 웹페이지.
서버 없이 브라우저에서만 동작한다.

## 처음 설정 (한 번만)
1. https://developer.spotify.com/dashboard 에서 **Create app** (앱 만드는 계정은 Spotify 프리미엄이어야 함)
2. Redirect URI: 페이지 주소 그대로 (예: `https://creedcode001.github.io/spotify-dig/`). APIs used: **Web API**
3. 앱의 **Client ID**를 페이지 `설정`에 붙여 넣고 `Spotify 로그인`

## 동작 방식
- 범위 안에서 연도 하나를 고르게 뽑고, 무작위 글자 + `year:` + `genre:` 조건으로 검색한 뒤 결과 중 무작위 위치의 곡을 고른다.
- 결과가 없거나 조건(언어, 이미 뽑은 곡)에 걸리면 다른 연도·글자로 최대 12번 다시 찾는다.
- 언어는 Spotify에 정보가 없어서 제목·앨범명 글자로 짐작한다.
- 재생 방식 두 가지: ① 내 Spotify 앱(노트북·휴대폰)에서 전체 재생 — 페이지가 리모컨이 되고, 앱에서 실제 재생 중인 곡의 표지·위치를 3초마다 확인해 보여준다(프리미엄 필요). ② 페이지 안 플레이어(임베드) — 아이폰 사파리 등에서는 미리듣기만 될 수 있다.
- 뽑은 곡 기록은 그 브라우저(localStorage)에만 저장된다.
- 레이블 묶음 '칸예 계열'은 2018년 와이오밍 앨범 샘플이 많이 나온 재발매 레이블(Now-Again·Numero·Light In The Attic)을 한 번에 고른다.
- 보관함: 플레이어의 '★ 이 순간 표시'로 곡과 재생 위치를 저장하고, 시간을 누르면 그 위치부터 재생한다. 메모를 달 수 있고, 기록과 달리 자동으로 지워지지 않는다(이 브라우저에만 저장).

## 개발
- 파일: `index.html`, `style.css`, `src/` (`dig.js` 순수 로직, `generate.js` 뽑기, `spotify.js` 로그인·검색, `app.js` 화면)
- 테스트: `npm test` (Node 20+, 설치할 것 없음)
- 올리기 전에 `npm run bump`: 파일 주소의 `?v=` 숫자를 올려서 브라우저가 옛 파일을 쓰지 않게 한다
- 로컬 실행: `npm start` → http://localhost:5173 (Spotify Redirect URI에 `http://127.0.0.1:5173/`도 추가하고 그 주소로 열기)
