// 버전 올리기: 브라우저가 옛 파일(캐시)을 쓰지 않도록 파일 주소의 ?v= 숫자를 바꾼다.
// 사용: npm run bump
import { readFileSync, writeFileSync } from 'node:fs';

const files = ['index.html', 'src/app.js', 'src/generate.js'];
const html = readFileSync('index.html', 'utf8');
const next = Number(html.match(/\?v=(\d+)/)[1]) + 1;
for (const f of files) {
  const text = readFileSync(f, 'utf8')
    .replace(/\?v=\d+/g, `?v=${next}`)
    .replace(/<span id="version">\d+<\/span>/, `<span id="version">${next}</span>`);
  writeFileSync(f, text);
}
console.log(`버전 ${next}`);
