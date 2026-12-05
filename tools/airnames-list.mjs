// 공항 이름표 검증 목록 출력: node tools/airnames-list.mjs > airnames-check.md
// PA 책자(src=b)는 IATA→ICAO 연결을, 책자 외(src=x)는 이름 전체를 사람이 확인한다.
import { AIRNAMES, airName } from '../airnames.js';
import { AIRPORTS } from '../core.js';
const rows = Object.values(AIRNAMES);
const out = [];
out.push('# 공항 이름표 검증 목록 (' + rows.length + '개)', '');
out.push('확인할 것: ICAO가 그 공항(IATA)이 맞는지 / 한국어·영어 표기. ✔=앱 지도 좌표표에 있음', '');
for (const [title, flag] of [['PA 책자 공항 (src=b)', true], ['책자 외 공항 (src=x, 일반 지식으로 채움)', false]]) {
  out.push('## ' + title, '', '| ICAO | IATA | 한국어 | English | 좌표표 |', '|---|---|---|---|---|');
  for (const a of rows.filter(r => r.book === flag).sort((x, y) => x.icao.localeCompare(y.icao))) {
    const n = airName(a.icao);
    out.push(`| ${a.icao} | ${a.iata} | ${n.ko} | ${n.en} | ${AIRPORTS[a.icao] ? '✔' : ''} |`);
  }
  out.push('');
}
console.log(out.join('\n'));
