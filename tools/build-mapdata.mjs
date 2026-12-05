// 지도 배경 파일 만들기: node tools/build-mapdata.mjs <layer> <input.geojson> <out-name> [--minK=N] [--credit="출처"] [--tol=0.02]
//   layer: land | lakes | borders | fir
//   input: GeoJSON (Natural Earth 등). land·lakes = Polygon/MultiPolygon, borders = LineString/MultiLineString,
//          fir = Polygon/MultiPolygon 이고 properties에 FIR 코드(ICAO / id / name 중 하나)
//   out:   mapdata/<out-name>.js 를 쓰고 mapdata/manifest.js 에 등록한다 (같은 파일을 다시 만들면 항목을 바꾼다)
// 좌표는 0.01° 단위 정수로, 첫 점 이후는 앞 점과의 차이로 저장한다. --tol(도)보다 작은 점 간격은 줄인다
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'mapdata');
const args = process.argv.slice(2), flag = (n, d) => { const a = args.find(x => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const [layer, input, name] = args.filter(a => !a.startsWith('--'));
if (!['land', 'lakes', 'borders', 'fir'].includes(layer) || !input || !name) { console.error('사용법: node tools/build-mapdata.mjs <land|lakes|borders|fir> <input.geojson> <out-name> [--minK=N] [--credit=출처] [--tol=0.02]'); process.exit(1); }
const minK = +flag('minK', 0), credit = flag('credit', ''), tol = +flag('tol', 0.02);
const gj = JSON.parse(fs.readFileSync(input, 'utf8'));
const feats = gj.type === 'FeatureCollection' ? gj.features : gj.type === 'Feature' ? [gj] : [{ type: 'Feature', properties: {}, geometry: gj }];

const simp = pts => { // 너무 가까운 점 제거 (처음·끝 점은 유지)
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) { const a = out[out.length - 1], b = pts[i]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= tol) out.push(b); }
  out.push(pts[pts.length - 1]); return out;
};
const enc = pts => { // → [x0,y0,dx,dy,…] (0.01° 정수)
  const q = pts.map(([x, y]) => [Math.round(x * 100), Math.round(y * 100)]);
  const o = [q[0][0], q[0][1]]; for (let i = 1; i < q.length; i++) o.push(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
  return o;
};
const rings = g => !g ? [] : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : g.type === 'GeometryCollection' ? g.geometries.flatMap(rings) : [];
const encAll = f => rings(f.geometry).map(r => r.map(p => [p[0], p[1]])).filter(r => r.length >= 2).map(r => enc(simp(r)));
const kind = layer === 'borders' ? 'line' : layer === 'fir' ? 'fir' : 'poly';
let body, pts = 0, n = 0;
if (layer === 'fir') {
  const items = [];
  for (const f of feats) {
    const p = f.properties || {}, id = String(p.ICAO || p.icao || p.id || p.ID || p.FIR || p.name || '').trim(); if (!id) continue;
    const paths = encAll(f); if (!paths.length) continue;
    let sx = 0, sy = 0, c = 0; for (const r of rings(f.geometry)) for (const [x, y] of r) { sx += x; sy += y; c++; }
    items.push({ n: id, c: [Math.round(sx / c * 100) / 100, Math.round(sy / c * 100) / 100], paths }); n += paths.length; pts += paths.reduce((s, a) => s + a.length / 2, 0);
  }
  body = { kind, items };
} else {
  const paths = feats.flatMap(encAll); n = paths.length; pts = paths.reduce((s, a) => s + a.length / 2, 0);
  body = { kind, paths };
}
const file = `${name}.js`;
fs.writeFileSync(path.join(root, file), `// ${layer} — ${credit || input} (tools/build-mapdata.mjs, tol=${tol}°)\nexport default ${JSON.stringify(body)};\n`);
// manifest 갱신
const mpath = path.join(root, 'manifest.js');
let list = [];
try { list = eval((fs.readFileSync(mpath, 'utf8').split('export default')[1] || '[]').replace(/;\s*$/, '')); } catch { list = []; }
list = list.filter(e => e.file !== `./mapdata/${file}`); list.push({ layer, file: `./mapdata/${file}`, minK, credit });
list.sort((a, b) => a.layer.localeCompare(b.layer) || a.minK - b.minK);
const head = fs.readFileSync(mpath, 'utf8').split('export default')[0];
fs.writeFileSync(mpath, `${head}export default ${JSON.stringify(list, null, 2)};\n`);
console.log(`${layer}: ${n}개 경로 · ${pts}점 → mapdata/${file} (${(fs.statSync(path.join(root, file)).size / 1024).toFixed(0)}KB), minK ${minK}`);
console.log('sw.js FILES에 파일을 넣고 VERSION을 올리세요:', `'./mapdata/${file}'`);
