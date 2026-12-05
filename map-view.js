// map-view.js — "지도" 탭 화면: 항로·지점·NOTAM 도형을 오프라인 지도 위에 그린다
// - 투영: 웹 메르카토르(경도 그대로, 위도만 늘림). 날짜변경선을 넘는 항로는 map.js가 경도를 이어 펼쳐 둔다
// - 배경 데이터(해안선·국경선·호수·FIR)는 mapdata/ 폴더의 별도 파일. mapdata/manifest.js에 적힌 것만 읽고, 없으면 격자 위에 항로·NOTAM만 그린다
// - 확대 단계: 같은 레이어에 파일이 여러 개면 minK(화면 1° 당 픽셀 수) 이상일 때 더 정밀한 파일로 바꾼다
// - 외부 서버 요청 없음. 모든 파일은 서비스워커 캐시에서 읽는다
import { esc } from './interp.js';

const R2D = 180 / Math.PI, D2R = Math.PI / 180;
const mercY = lat => { const p = Math.max(-85, Math.min(85, lat)) * D2R; return Math.log(Math.tan(Math.PI / 4 + p / 2)) * R2D; };
const unmercY = y => (2 * Math.atan(Math.exp(-y * D2R)) - Math.PI / 2) * R2D; // 화면 y(=−mercY) → 위도
const SVGNS = 'http://www.w3.org/2000/svg';
const S = (tag, a = {}, kids = []) => { const e = document.createElementNS(SVGNS, tag); for (const k in a) e.setAttribute(k, a[k]); for (const c of kids) e.appendChild(c); return e; };
const K_MAX = 400;
const LAYER_KO = { land: '해안선', borders: '국경', lakes: '호수', fir: 'FIR', grat: '격자' };
const STAT_KO = { rel: '관련', rev: '검토', exc: '제외' };
const SKEY = { relevant: 'rel', review: 'rev', excluded: 'exc' };

/* ---------- 배경 데이터 (mapdata/) ---------- */
let MANIFEST = null;
const FILES = new Map(); // file → {kind, d, items}
const LOADING = new Set();
async function manifest() {
  if (MANIFEST) return MANIFEST;
  try { MANIFEST = (await import('./mapdata/manifest.js')).default || []; } catch { MANIFEST = []; }
  return MANIFEST;
}
function decRing(a) { // [x0,y0,dx,dy,…] (0.01° 단위, 첫 점 이후는 앞 점과의 차이) → [[lon,lat],…]
  const out = []; let x = a[0], y = a[1]; out.push([x / 100, y / 100]);
  for (let i = 2; i + 1 < a.length; i += 2) { x += a[i]; y += a[i + 1]; out.push([x / 100, y / 100]); }
  return out;
}
const f3 = v => Math.round(v * 1000) / 1000;
function toD(paths, closed) {
  let d = '';
  for (const a of paths) {
    const r = decRing(a); if (r.length < 2) continue;
    d += 'M' + r.map(([lo, la]) => `${f3(lo)} ${f3(-mercY(la))}`).join('L') + (closed ? 'Z' : '');
  }
  return d;
}
async function loadFile(ent, done) {
  if (FILES.has(ent.file) || LOADING.has(ent.file)) return;
  LOADING.add(ent.file);
  try {
    const m = (await import(ent.file)).default;
    if (m.items) FILES.set(ent.file, { kind: m.kind, items: m.items.map(it => ({ n: it.n, c: it.c, d: toD(it.paths, m.kind === 'fir') })), credit: ent.credit });
    else FILES.set(ent.file, { kind: m.kind, d: toD(m.paths, m.kind === 'poly'), credit: ent.credit });
  } catch (e) { console.warn('지도 파일을 읽지 못했습니다:', ent.file, e); FILES.set(ent.file, { kind: 'none', d: '' }); }
  LOADING.delete(ent.file);
  done();
}
// 레이어의 현재 확대(k)에 맞는 항목: minK가 k 이하인 것 중 가장 정밀한 것. 아직 못 읽었으면 읽기 시작하고, 읽은 것 중 가장 정밀한 것을 임시로 쓴다
function pick(mf, layer, k, done) {
  const c = mf.filter(e => e.layer === layer).sort((a, b) => a.minK - b.minK);
  if (!c.length) return null;
  const want = [...c].reverse().find(e => e.minK <= k) || c[0];
  if (!FILES.has(want.file)) loadFile(want, done);
  return [...c].reverse().find(e => e.minK <= want.minK && FILES.has(e.file) && FILES.get(e.file).kind !== 'none') || null;
}

/* ---------- 화면 뼈대 ---------- */
export function renderMap(M, ms) {
  const chips = (obj, names) => Object.keys(names).map(k => `<button type="button" class="mp-chip${obj[k] ? ' on' : ''}" data-t="${k}">${names[k]}</button>`).join('');
  const cnt = { rel: 0, rev: 0, exc: 0 };
  for (const s of M.shapes) cnt[SKEY[s.status]]++;
  const warn = M.warnings.map(w => `<div class="warn">${esc(w)}</div>`).join('');
  return `${warn}<div class="mp-wrap">
    <div class="mp-bar" id="mpStat">${Object.keys(STAT_KO).map(k => `<button type="button" class="mp-chip st-${k}${ms.show[k] ? ' on' : ''}" data-s="${k}">${STAT_KO[k]} <b>${cnt[k]}</b></button>`).join('')}<span class="mp-sp"></span><span id="mpLyr" class="mp-lyr"></span></div>
    <div class="mp-box" id="mpBox">
      <div class="mp-ctl"><button type="button" id="mpIn" aria-label="확대">＋</button><button type="button" id="mpOut" aria-label="축소">－</button><button type="button" id="mpFit" aria-label="항로 전체 보기" title="항로 전체 보기">⌖</button></div>
      <div class="mp-info" id="mpInfo"></div>
    </div>
    <div class="mp-leg"><span><i class="lg lg-route"></i>항로</span><span><i class="lg lg-rel"></i>관련</span><span><i class="lg lg-rev"></i>검토</span><span><i class="lg lg-exc"></i>제외</span><span><i class="lg lg-fir"></i>FIR 경계</span></div>
    <div id="mpDetail" class="panel mp-detail"></div>
    <p class="note">지도에는 NOTAM 본문에서 좌표가 읽힌 것만 그려집니다${M.noShape ? ` (관련·검토 중 좌표가 없어 지도에 없는 NOTAM ${M.noShape}건)` : ''}. 지점·항로 이름으로 관련된 NOTAM은 경로·FIR 탭에서 확인하세요. 도형 꼭짓점 사이는 직선으로 그리며, 항로 선은 지점 사이를 대권으로 이었습니다. 참고용이며 항법에는 사용하지 마세요.</p>
    <p class="note" id="mpCredit"></p>
  </div>`;
}

/* ---------- 동작 ---------- */
// ms: 앱이 들고 있는 지도 상태 {k,tx,ty,show,layers,sel}. hooks: {detail(id)→html, openList(key), openAirport(), save(ms) — 칩을 바꿀 때만 호출}
export async function bindMap(root, M, ms, hooks) {
  const box = root.querySelector('#mpBox'), info = root.querySelector('#mpInfo'), det = root.querySelector('#mpDetail');
  const W0 = () => Math.max(280, box.clientWidth), H0 = () => Math.max(300, Math.min(Math.round(innerHeight * 0.62), 720));
  let W = W0(), H = H0();
  box.style.height = H + 'px';
  const svg = S('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': '항로와 NOTAM 지도' });
  svg.setAttribute('class', 'mp-svg');
  const sea = S('rect', { x: 0, y: 0, width: W, height: H, class: 'mp-sea' });
  const vp = S('g'), gBase = S('g'), gGrat = S('g'), gFir = S('g'), gShp = S('g'), gRoute = S('g'), gPts = S('g'), gLbl = S('g');
  vp.append(gBase, gGrat, gFir, gShp, gRoute, gPts, gLbl);
  svg.append(sea, vp);
  box.insertBefore(svg, box.firstChild);

  const P = (lat, lon) => [lon, -mercY(lat)];
  const mf = await manifest();
  const anyBase = mf.length > 0;
  const ctr = () => { const x = (W / 2 - ms.tx) / ms.k, y = (H / 2 - ms.ty) / ms.k; return [x, y]; };

  /* 보기 맞춤: 항로·공항이 화면에 들어오게 */
  const fitView = () => {
    const ps = M.fit.map(([la, lo]) => P(la, lo));
    if (!ps.length) { ms.k = W / 360 * 1.2; ms.tx = W / 2 - 127 * ms.k; ms.ty = H / 2 + 36 * ms.k; return; }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const [x, y] of ps) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const pad = 28, bw = Math.max(x1 - x0, 0.5), bh = Math.max(y1 - y0, 0.5);
    ms.k = Math.min(K_MAX, Math.min((W - 2 * pad) / bw, (H - 2 * pad) / bh));
    ms.tx = W / 2 - ((x0 + x1) / 2) * ms.k; ms.ty = H / 2 - ((y0 + y1) / 2) * ms.k;
  };
  const kMin = () => Math.max(0.4, W / 420);
  if (ms.k == null) fitView();
  ms.k = Math.min(K_MAX, Math.max(kMin(), ms.k));

  /* 도형·항로 요소 (한 번 만들고, 확대에 따라 크기만 바꾼다) */
  const markers = [];   // {el, kind} — 확대해도 화면 크기가 같아야 하는 것
  const shapeEls = new Map();
  const order = { excluded: 0, review: 1, relevant: 2 };
  for (const s of [...M.shapes].sort((a, b) => order[a.status] - order[b.status])) {
    const cls = `mp-shp s-${SKEY[s.status]}`;
    let el;
    if (s.type === 'circle') {
      const [x, y] = P(s.c[0], s.c[1]), rr = (s.r / 60) / Math.cos(Math.max(-85, Math.min(85, s.c[0])) * D2R);
      el = S('g', { 'data-sel': s.id, 'data-st': SKEY[s.status] });
      el.append(S('circle', { cx: x, cy: y, r: rr, class: cls }), S('circle', { cx: x, cy: y, r: 5, class: `mp-dot s-${SKEY[s.status]}` }));
      markers.push({ el: el.lastChild, r: 5 });
    } else if (s.type === 'point') {
      const [x, y] = P(s.c[0], s.c[1]);
      el = S('g', { 'data-sel': s.id, 'data-st': SKEY[s.status] });
      el.append(S('circle', { cx: x, cy: y, r: 8, class: 'mp-hit' }), S('circle', { cx: x, cy: y, r: 5, class: `mp-dot s-${SKEY[s.status]}` }));
      markers.push({ el: el.firstChild, r: 12 }, { el: el.lastChild, r: 5 });
    } else {
      const d = s.pts.map(([la, lo]) => { const [x, y] = P(la, lo); return `${f3(x)} ${f3(y)}`; }).join('L');
      el = S('g', { 'data-sel': s.id, 'data-st': SKEY[s.status] });
      el.append(S('path', { d: 'M' + d + (s.type === 'polygon' ? 'Z' : ''), class: cls + (s.type === 'line' ? ' ln' : '') }), S('path', { d: 'M' + d + (s.type === 'polygon' ? 'Z' : ''), class: 'mp-hit ln' }));
    }
    shapeEls.set(s.id, el); gShp.appendChild(el);
  }
  if (M.line.length > 1) gRoute.appendChild(S('path', { d: 'M' + M.line.map(([la, lo]) => { const [x, y] = P(la, lo); return `${f3(x)} ${f3(y)}`; }).join('L'), class: 'mp-route' }));
  const ptEls = M.pts.map((p, i) => {
    const [x, y] = P(p.lat, p.lon);
    const g = S('g', { 'data-sel': `W:${i}` });
    g.append(S('circle', { cx: x, cy: y, r: 10, class: 'mp-hit' }), S('circle', { cx: x, cy: y, r: p.bdry ? 2.5 : 3.5, class: 'mp-wp' + (p.bdry ? ' bd' : '') }));
    markers.push({ el: g.firstChild, r: 11 }, { el: g.lastChild, r: p.bdry ? 2.5 : 3.5 });
    gPts.appendChild(g); return { p, x, y, g };
  });
  const apEls = M.airports.map(a => {
    const [x, y] = P(a.lat, a.lon), worst = a.cnt.rel ? 'rel' : a.cnt.rev ? 'rev' : 'exc';
    const g = S('g', { 'data-sel': `A:${a.icao}` });
    g.append(S('circle', { cx: x, cy: y, r: 14, class: 'mp-hit' }), S('rect', { x: x, y: y, width: 1, height: 1, class: `mp-ap a-${a.cnt.rel || a.cnt.rev ? worst : 'none'}` }));
    gPts.appendChild(g); return { a, x, y, g, sq: g.lastChild };
  });

  /* 변환 · 격자 · 라벨 */
  const applyT = () => vp.setAttribute('transform', `translate(${f3(ms.tx)} ${f3(ms.ty)}) scale(${ms.k})`);
  const niceStep = k => [0.5, 1, 2, 5, 10, 20, 30, 45].find(s => s * k >= 70) || 90;
  let pend = false;
  const schedule = () => { if (!pend) { pend = true; requestAnimationFrame(() => { pend = false; refresh(); }); } };
  const baseUse = (id, cls) => [-360, 0, 360].map(dx => { const u = S('use', { href: '#' + id, x: dx, class: cls }); u.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', '#' + id); return u; }); // 옛 Safari는 xlink:href만 읽는다
  const baseKey = {}; // 레이어 → 지금 그려 둔 파일
  function drawBase() {
    if (!anyBase) return;
    const credits = new Set();
    for (const layer of ['land', 'lakes', 'borders']) {
      const on = ms.layers[layer] !== false;
      let g = gBase.querySelector(`[data-l="${layer}"]`);
      if (!on) { if (g) g.remove(); baseKey[layer] = null; continue; }
      const ent = pick(mf, layer, ms.k, schedule);
      if (!ent) continue;
      const f = FILES.get(ent.file); if (f.credit) credits.add(f.credit);
      if (baseKey[layer] === ent.file && g) continue;
      if (g) g.remove();
      g = S('g', { 'data-l': layer });
      const id = `mpb-${layer}-${Math.random().toString(36).slice(2, 7)}`;
      g.appendChild(S('defs', {}, [S('path', { id, d: f.d, class: `mp-${layer}` })]));
      baseUse(id, `mp-${layer}`).forEach(u => g.appendChild(u));
      // 땅 → 호수 → 국경 순서로 쌓는다
      const idx = ['land', 'lakes', 'borders'].indexOf(layer);
      const before = [...gBase.children].find(c => ['land', 'lakes', 'borders'].indexOf(c.dataset.l) > idx);
      gBase.insertBefore(g, before || null); baseKey[layer] = ent.file;
    }
    // FIR 경계
    const fe = ms.layers.fir !== false ? pick(mf, 'fir', ms.k, schedule) : null;
    if (!fe) { gFir.textContent = ''; baseKey.fir = null; }
    else if (baseKey.fir !== fe.file) {
      gFir.textContent = ''; baseKey.fir = fe.file;
      const f = FILES.get(fe.file); if (f.credit) credits.add(f.credit);
      for (const it of f.items) {
        const id = `mpf-${Math.random().toString(36).slice(2, 7)}`;
        const g = S('g'); g.appendChild(S('defs', {}, [S('path', { id, d: it.d, class: 'mp-fir' })]));
        baseUse(id, 'mp-fir').forEach(u => g.appendChild(u)); gFir.appendChild(g);
      }
    } else { const f = FILES.get(fe.file); if (f.credit) credits.add(f.credit); }
    const cr = root.querySelector('#mpCredit'); if (cr) cr.textContent = credits.size ? `지도 데이터: ${[...credits].join(' · ')}` : '';
  }
  function refresh() {
    const k = ms.k;
    applyT();
    svg.style.setProperty('--ik', 1 / k); // 선 굵기는 CSS에서 calc(var(--ik)*Npx) — 확대해도 화면 굵기가 같다
    for (const m of markers) m.el.setAttribute('r', m.r / k);
    for (const e of apEls) { const s = 11 / k; e.sq.setAttribute('x', e.x - s / 2); e.sq.setAttribute('y', e.y - s / 2); e.sq.setAttribute('width', s); e.sq.setAttribute('height', s); }
    drawBase();
    // 격자 + 가장자리 좌표
    gGrat.textContent = '';
    if (ms.layers.grat !== false) {
      const st = niceStep(k), x0 = (0 - ms.tx) / k, x1 = (W - ms.tx) / k, y0 = (0 - ms.ty) / k, y1 = (H - ms.ty) / k;
      const lat0 = unmercY(y1), lat1 = unmercY(y0);
      let d = '';
      for (let lo = Math.ceil(x0 / st) * st; lo <= x1; lo += st) d += `M${f3(lo)} ${f3(y0)}V${f3(y1)}`;
      for (let la = Math.ceil(lat0 / st) * st; la <= lat1 + 1e-9; la += st) { const y = -mercY(la); d += `M${f3(x0)} ${f3(y)}H${f3(x1)}`; }
      gGrat.appendChild(S('path', { d, class: 'mp-grat' }));
      const fs = 10.5 / k;
      for (let lo = Math.ceil(x0 / st) * st; lo <= x1; lo += st) { const L = ((lo + 540) % 360) - 180; const t = S('text', { x: lo + 3 / k, y: y0 + 12 / k, 'font-size': fs, class: 'mp-gl' }); t.textContent = `${Math.abs(L)}°${L < 0 ? 'W' : 'E'}`; gGrat.appendChild(t); }
      for (let la = Math.ceil(lat0 / st) * st; la <= lat1 + 1e-9; la += st) { const t = S('text', { x: x0 + 3 / k, y: -mercY(la) - 3 / k, 'font-size': fs, class: 'mp-gl' }); t.textContent = `${Math.abs(la)}°${la < 0 ? 'S' : 'N'}`; gGrat.appendChild(t); }
    }
    // 지점 이름: 겹치면 숨김 (공항·양끝 우선, 그다음 경로 순서). 확대하면 ETO(Z)도 표시
    gLbl.textContent = '';
    const taken = [], fs = 11 / k, showEto = k >= 9;
    const place = (x, y, text, cls, dy) => {
      const sx = x * k + ms.tx, sy = y * k + ms.ty;
      if (sx < -40 || sx > W + 40 || sy < -20 || sy > H + 20) return false;
      const w = text.length * 6.4 + 6, bx = [sx + 7, sy + dy - 11, sx + 7 + w, sy + dy + 3];
      if (taken.some(b => bx[0] < b[2] && bx[2] > b[0] && bx[1] < b[3] && bx[3] > b[1])) return false;
      taken.push(bx);
      const t = S('text', { x: x + 7 / k, y: y + dy / k, 'font-size': fs, 'stroke-width': 3 / k, class: cls }); t.textContent = text; gLbl.appendChild(t); return true;
    };
    for (const e of apEls) place(e.x, e.y, e.a.icao, 'mp-lb ap', -6);
    const n = ptEls.length;
    const prio = ptEls.map((e, i) => i).sort((a, b) => (a === 0 || a === n - 1 ? -1 : 0) - (b === 0 || b === n - 1 ? -1 : 0) || (ptEls[a].p.bdry - ptEls[b].p.bdry) || a - b);
    for (const i of prio) {
      const e = ptEls[i]; if (e.p.bdry && k < 6) continue;
      if (/^\d/.test(e.p.name) && k < 7) continue; // 좌표 지점(40N70 등)은 확대했을 때만
      const ok = place(e.x, e.y, e.p.name, 'mp-lb', -6);
      if (ok && showEto && e.p.eto != null) place(e.x, e.y, M.z(e.p.eto), 'mp-lb eto', 8);
    }
    // 선택 표시, 상태 필터
    for (const [id, el] of shapeEls) { el.style.display = ms.show[el.dataset.st] ? '' : 'none'; el.classList.toggle('sel', ms.sel === id); }
    for (const e of ptEls) e.g.classList.toggle('sel', ms.sel === e.g.dataset.sel);
    for (const e of apEls) e.g.classList.toggle('sel', ms.sel === e.g.dataset.sel);
    // 축척 막대·좌표
    const [cx, cy] = ctr(), lat = unmercY(cy), nmPer = 60 / k * Math.cos(lat * D2R);
    const nice = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000].filter(v => v / nmPer <= 130).pop() || 1;
    const lo = ((cx + 540) % 360) - 180;
    info.textContent = `${nice} NM ━ (${Math.round(nice / nmPer)}px) · 중심 ${Math.abs(lat).toFixed(1)}°${lat < 0 ? 'S' : 'N'} ${Math.abs(lo).toFixed(1)}°${lo < 0 ? 'W' : 'E'} · ×${k < 10 ? k.toFixed(1) : Math.round(k)}`;
  }

  /* 칩: 상태 / 레이어 */
  const lyrBox = root.querySelector('#mpLyr');
  const lyrBtns = () => {
    const have = new Set(mf.map(e => e.layer)), keys = ['grat', ...['land', 'borders', 'lakes', 'fir'].filter(l => have.has(l))];
    lyrBox.innerHTML = keys.map(k => `<button type="button" class="mp-chip${ms.layers[k] !== false ? ' on' : ''}" data-l="${k}">${LAYER_KO[k]}</button>`).join('');
    if (!anyBase) lyrBox.insertAdjacentHTML('beforeend', '<span class="note" style="margin-left:6px">배경 지도 파일 없음</span>');
  };
  lyrBtns();
  root.querySelector('#mpStat').onclick = e => { const b = e.target.closest('button[data-s]'); if (!b) return; ms.show[b.dataset.s] = !ms.show[b.dataset.s]; b.classList.toggle('on', ms.show[b.dataset.s]); hooks.save(ms); refresh(); };
  lyrBox.onclick = e => { const b = e.target.closest('button[data-l]'); if (!b) return; ms.layers[b.dataset.l] = ms.layers[b.dataset.l] === false; baseKey[b.dataset.l] = null; if (b.dataset.l === 'fir') baseKey.fir = null; lyrBtns(); hooks.save(ms); refresh(); };

  /* 확대·이동 */
  const clampT = () => { ms.k = Math.min(K_MAX, Math.max(kMin(), ms.k)); };
  const zoomAt = (px, py, f) => { const nk = Math.min(K_MAX, Math.max(kMin(), ms.k * f)), r = nk / ms.k; ms.tx = px - (px - ms.tx) * r; ms.ty = py - (py - ms.ty) * r; ms.k = nk; schedule(); };
  root.querySelector('#mpIn').onclick = () => zoomAt(W / 2, H / 2, 1.8);
  root.querySelector('#mpOut').onclick = () => zoomAt(W / 2, H / 2, 1 / 1.8);
  root.querySelector('#mpFit').onclick = () => { fitView(); ms.sel = null; showDetail(); schedule(); };
  svg.addEventListener('wheel', e => { e.preventDefault(); const r = svg.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0018)); }, { passive: false });
  const ptrs = new Map(); let moved = false, lastTap = null, g0 = null;
  const loc = e => { const r = svg.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  svg.addEventListener('pointerdown', e => {
    ptrs.set(e.pointerId, loc(e)); moved = false;
    if (ptrs.size === 1) g0 = { tx: ms.tx, ty: ms.ty, p: loc(e) };
    if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; g0 = { k: ms.k, tx: ms.tx, ty: ms.ty, d: Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }; moved = true; }
  });
  const onMove = e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, loc(e));
    if (ptrs.size === 1 && g0) { const p = loc(e), dx = p[0] - g0.p[0], dy = p[1] - g0.p[1]; if (!moved && Math.hypot(dx, dy) < 6) return; moved = true; ms.tx = g0.tx + dx; ms.ty = g0.ty + dy; schedule(); }
    else if (ptrs.size === 2 && g0 && g0.d) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const nk = Math.min(K_MAX, Math.max(kMin(), g0.k * d / g0.d)), r = nk / g0.k;
      ms.k = nk; ms.tx = m[0] - (g0.m[0] - g0.tx) * r; ms.ty = m[1] - (g0.m[1] - g0.ty) * r; schedule();
    }
  };
  const onUp = e => {
    if (!ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    if (ptrs.size === 1) { const [p] = [...ptrs.values()]; g0 = { tx: ms.tx, ty: ms.ty, p }; }
    if (ptrs.size === 0) g0 = null;
  };
  addEventListener('pointermove', onMove); addEventListener('pointerup', onUp); addEventListener('pointercancel', onUp);
  // 화면이 사라지면(탭 이동·다시 그리기) 전역 리스너 정리
  const bye = new MutationObserver(() => { if (!document.contains(svg)) { removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); removeEventListener('pointercancel', onUp); bye.disconnect(); ro.disconnect(); } });
  bye.observe(document.body, { childList: true, subtree: true });

  /* 탭: NOTAM·지점·공항 선택, 빈 곳은 좌표 표시, 빠르게 두 번 탭하면 확대 */
  const ll = (la, lo) => { const L = ((lo + 540) % 360) - 180; return `${Math.abs(la).toFixed(2)}°${la < 0 ? 'S' : 'N'} ${Math.abs(L).toFixed(2)}°${L < 0 ? 'W' : 'E'}`; };
  function showDetail(blank) {
    const id = ms.sel;
    if (blank) { det.innerHTML = `<div class="note">지도 좌표 ${esc(ll(blank[0], blank[1]))}</div>`; return; }
    if (!id) { det.innerHTML = '<div class="note">NOTAM 도형·지점·공항을 누르면 내용이 여기에 열립니다. 두 번 빠르게 누르면 확대합니다.</div>'; return; }
    if (id.startsWith('W:')) {
      const p = M.pts[+id.slice(2)]; if (!p) return;
      det.innerHTML = `<div class="mp-dh"><b>${esc(p.name)}</b> <span class="note">${p.bdry ? 'FIR 경계' : '경로 지점'}</span></div>
        <div class="note">${esc(ll(p.lat, p.lon))}${p.fl != null ? ` · FL${String(p.fl).padStart(3, '0')}` : ''}${p.eto != null ? ` · ETO ${esc(M.z(p.eto))}Z` : ''}${p.fir ? ` · ${esc(p.fir)}` : ''}</div>`;
    } else if (id.startsWith('A:')) {
      const a = M.airports.find(x => x.icao === id.slice(2)); if (!a) return;
      const ko = { DEP: '출발', DEST: '도착', ALTN: '교체' }[a.role];
      det.innerHTML = `<div class="mp-dh"><b>${esc(a.icao)}</b> <span class="note">${ko} 공항</span></div>
        <div class="note">공항 NOTAM — 관련 ${a.cnt.rel} · 검토 ${a.cnt.rev} · 제외 ${a.cnt.exc}. 활주로·유도로 폐쇄 등은 출발·도착·교체 탭에서 확인하세요.</div>
        <button type="button" class="mp-open" data-ap="1">출발·도착·교체 탭 열기</button>`;
    } else det.innerHTML = hooks.detail(id) || '';
  }
  svg.addEventListener('click', e => {
    if (moved) { moved = false; return; }
    const t = e.target.closest('[data-sel]');
    const r = svg.getBoundingClientRect(), px = e.clientX - r.left, py = e.clientY - r.top, now = Date.now();
    if (lastTap && now - lastTap.t < 320 && Math.hypot(px - lastTap.x, py - lastTap.y) < 24) { lastTap = null; zoomAt(px, py, 2.2); return; }
    lastTap = { t: now, x: px, y: py };
    if (t) { ms.sel = ms.sel === t.dataset.sel ? null : t.dataset.sel; schedule(); showDetail(); if (ms.sel) det.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    else { ms.sel = null; schedule(); const y = (py - ms.ty) / ms.k, x = (px - ms.tx) / ms.k; showDetail([unmercY(y), x]); }
  });
  det.onclick = e => {
    const vb = e.target.closest('.mp-vw button'); if (vb) { hooks.setView(vb.dataset.v); showDetail(); return; }
    if (e.target.closest('.mp-open')) { const b = e.target.closest('.mp-open'); if (b.dataset.ap) hooks.openAirport(); else hooks.openList(b.dataset.k); }
  };

  /* 화면 크기가 바뀌면(가로·세로 전환) 중심을 유지한 채 다시 맞춘다 */
  const ro = new ResizeObserver(() => {
    const w = W0(), h = H0(); if (w === W && h === H) return;
    const [cx, cy] = ctr(); W = w; H = h; box.style.height = H + 'px';
    svg.setAttribute('width', W); svg.setAttribute('height', H); svg.setAttribute('viewBox', `0 0 ${W} ${H}`); sea.setAttribute('width', W); sea.setAttribute('height', H);
    ms.tx = W / 2 - cx * ms.k; ms.ty = H / 2 - cy * ms.k; clampT(); schedule();
  });
  ro.observe(box);
  showDetail(); refresh();
}
