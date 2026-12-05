// map.js — "지도" 탭용 데이터 만들기 (화면은 map-view.js)
// 항로 지점·좌표는 OFP navlog에서, NOTAM 도형(원·다각형·선·점)은 core.js analyze()가 읽은 좌표에서 가져온다.
// 모든 값은 업로드한 OFP마다 새로 만든다 (특정 편명·노선에 고정된 값 없음). 좌표가 없는 것은 그리지 않는다.
import { AIRPORTS, interpGC, distNM, fmtZ } from './core.js';

const unwrapTo = (lon, ref) => lon + 360 * Math.round((ref - lon) / 360); // ref 기준 ±180° 안으로 옮김 (날짜변경선 통과 항로용)

export function buildMap(R) {
  const { ctx, notams, ofp } = R;
  const warnings = [];

  // 1) 항로 지점 — 경도를 이어서 펼쳐(날짜변경선을 넘어도 끊기지 않게) 둔다
  const pts = [];
  let prev = null;
  for (const p of ctx.pts || []) {
    if (!isFinite(p.lat) || !isFinite(p.lon)) continue;
    const lon = prev == null ? p.lon : unwrapTo(p.lon, prev);
    prev = lon;
    pts.push({ name: p.name, lat: p.lat, lon, cum: p.cum, fl: p.fl ?? null, fir: p.fir || null, bdry: !!p.isFirBdry, eto: ctx.eto ? ctx.eto(p.cum) : null });
  }
  if (pts.length < 2) warnings.push('항로 좌표를 읽지 못했습니다. NOTAM 도형만 표시합니다.');
  const meanLon = pts.length ? pts.reduce((s, p) => s + p.lon, 0) / pts.length : 0;

  // 2) 항로 선 — 지점 사이를 대권으로 이어 그린다 (긴 구간이 휘어 보이도록 60NM 간격)
  const line = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], A = [a.lat, a.lon], B = [b.lat, b.lon];
    const n = Math.max(1, Math.ceil(distNM(A, B) / 60));
    for (let k = 0; k < n; k++) { const q = interpGC(A, B, k / n); line.push([q[0], unwrapTo(q[1], k === 0 ? a.lon : line[line.length - 1][1])]); }
  }
  if (pts.length) line.push([pts[pts.length - 1].lat, pts[pts.length - 1].lon]);

  // 3) 공항 — 출발·도착·교체. 좌표는 항법기록 첫·끝 지점(없으면 기본 공항표)에서 가져온다. 좌표를 모르면 그리지 않는다
  const airports = [];
  const addAp = (icao, role, lat, lon) => {
    if (!icao || airports.some(a => a.icao === icao)) return;
    if (lat == null && AIRPORTS[icao]) [lat, lon] = AIRPORTS[icao];
    if (lat == null) { warnings.push(`${icao} 공항 좌표를 알 수 없어 지도에 표시하지 않았습니다.`); return; }
    const cnt = { rel: 0, rev: 0, exc: 0 };
    for (const n of notams) if (n.sectIcao === icao && (n.sect === 'DEP' || n.sect === 'DEST' || n.sect === 'ALTN')) cnt[n.a.status === 'relevant' ? 'rel' : n.a.status === 'review' ? 'rev' : 'exc']++;
    airports.push({ icao, role, lat, lon: unwrapTo(lon, meanLon), cnt });
  };
  const first = pts[0], last = pts[pts.length - 1];
  addAp(ofp.dep, 'DEP', first && first.name === ofp.dep ? first.lat : null, first && first.name === ofp.dep ? first.lon : null);
  addAp(ofp.dest, 'DEST', last && last.name === ofp.dest ? last.lat : null, last && last.name === ofp.dest ? last.lon : null);
  if (ofp.altn) addAp(ofp.altn, 'ALTN', null, null);

  // 4) NOTAM 도형 — FIR·항로 NOTAM에서 읽은 좌표만. 상태(관련/검토/제외)는 목록과 같은 판정을 그대로 쓴다
  const shapes = [];
  const fixPts = ps => { let p0 = meanLon; return ps.map(([la, lo]) => { const x = unwrapTo(lo, p0); p0 = x; return [la, x]; }); };
  for (const n of notams) {
    if (n.sect !== 'FIR' && n.sect !== 'ENR') continue;
    (n.a.shapes || []).forEach((s, si) => {
      const near = s.nearIdx != null ? ctx.route[s.nearIdx] : null;
      const base = { id: `${n.key}#${si}`, key: n.key, notamId: n.id, loc: n.loc, status: n.a.status, minNM: s.minNM ?? null, eto: near && ctx.eto ? ctx.eto(near.cum) : null, nearName: near ? ctx.pts[near.near]?.name || '' : '' };
      if (s.type === 'circle') shapes.push({ ...base, type: 'circle', c: [s.c[0], unwrapTo(s.c[1], meanLon)], r: s.r });
      else if (s.type === 'point') shapes.push({ ...base, type: 'point', c: [s.c[0], unwrapTo(s.c[1], meanLon)] });
      else if (s.type === 'polygon' || s.type === 'line') shapes.push({ ...base, type: s.type, pts: fixPts(s.pts) });
    });
  }
  const noShape = notams.filter(n => (n.sect === 'FIR' || n.sect === 'ENR') && n.a.status !== 'excluded' && !(n.a.shapes || []).length).length;

  // 5) 처음 화면 범위 — 항로와 공항만 (멀리 떨어진 NOTAM 도형이 화면을 끌고 가지 않게)
  const fit = [...pts, ...airports].map(p => [p.lat, p.lon]);
  return { pts, line, airports, shapes, noShape, meanLon, fit, warnings, etd: ctx.etd, eta: ctx.eta, z: t => (t == null ? '----' : fmtZ(t, false)) };
}
