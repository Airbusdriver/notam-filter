import * as pdfjs from './pdf.min.mjs';
import { extractLines, prepare, evaluate, fmtZ, DEFAULTS, CORE_VERSION, cleanLines } from './core.js';
import { compareRoutes } from './route.js';
import { renderRouteCheck } from './route-view.js';
import { parseFuel } from './fuel.js';
import { renderFuel } from './fuel-view.js';
import { parseInit } from './init.js';
import { findInitClimb, SEOUL_INIT_CLIMB_SRC } from './depclimb.js';
import { renderInit } from './init-view.js';
import { parseMel } from './mel.js';
import { renderMel } from './mel-view.js';
import { parseWx } from './wx.js';
import { renderWx } from './wx-view.js';
import { parseEdto } from './edto.js';
import { renderEdto } from './edto-view.js';
import { parseRefile } from './refile.js';
import { renderRefile } from './refile-view.js';
import { parseSr } from './sr.js';
import { renderSr } from './sr-view.js';
import { buildMap } from './map.js';
import { airName } from './airnames.js';
import { renderMap, bindMap } from './map-view.js';
import { interpret, CAT_KO, esc, sectKo } from './interp.js';
import { decodeEN } from './decode.js';
import { literalKO } from './literal.js';
import { trStore } from './trfile.js';

pdfjs.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', import.meta.url).href;
const APP_VERSION = '1.20.0';
const $ = s => document.querySelector(s);

/* ---------- 저장소 (실패해도 동작) ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
let settings = { ...DEFAULTS, ...store.get('nf.settings', {}) };
let state = { decOpen: store.get('nf.decOpen', true), lines: null, prep: null, name: '', R: null, tab: 'route', view: store.get('nf.view', 'both'), q: '', open: new Set(), grpClosed: new Set(), printAll: false };

/* ---------- 오프라인 / 서비스워커 ---------- */
// 상태 표시: '오프라인 사용 가능'은 이 페이지가 실제로 서비스워커 제어 아래에 있고 캐시에 index.html이 있을 때만 표시
// (브라우저·홈 화면 앱마다 캐시가 따로이므로, Safari·Chrome 각각 온라인에서 한 번 열어 이 표시를 확인해야 함)
let swState = '';
const swMsg = () => { $('#offline').textContent = (navigator.onLine ? '' : '오프라인 · ') + swState; };
async function checkOffline() {
  if (!('serviceWorker' in navigator)) { swState = '이 브라우저는 오프라인 저장 미지원'; return swMsg(); }
  if (location.protocol !== 'https:') return;
  navigator.serviceWorker.register('./sw.js').catch(() => {}); // 오프라인에서는 업데이트 확인이 실패해도 무시
  try {
    const ok = !!navigator.serviceWorker.controller && !!(await caches.match('./index.html'));
    swState = ok ? '오프라인 사용 가능' : '오프라인 준비 중 — 온라인에서 한 번 새로고침';
  } catch { swState = '오프라인 저장 실패'; }
  swMsg();
}
checkOffline();
navigator.serviceWorker?.addEventListener('controllerchange', checkOffline);
// 저장 공간이 부족할 때 브라우저가 캐시를 지우지 않도록 요청 (지원하는 브라우저만)
try { navigator.storage?.persist?.(); } catch {}
const updOnline = () => swMsg();
addEventListener('online', updOnline); addEventListener('offline', updOnline); updOnline();
// 화면 모드: 자동(기기 설정) / 라이트 / 다크 / 야간(적색)
const THEME_BG = { light: '#f4f5f7', dark: '#0f1720', night: '#000000' };
function applyTheme(t) {
  const h = document.documentElement;
  h.classList.remove('light', 'dark', 'night');
  if (t !== 'auto') h.classList.add(t);
  const dark = t === 'dark' || t === 'night' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name="theme-color"]').content = t === 'auto' ? (dark ? THEME_BG.dark : THEME_BG.light) : THEME_BG[t];
}
let theme = store.get('nf.theme', store.get('nf.night', false) ? 'night' : 'auto');
applyTheme(theme);
$('#selTheme').value = theme;
$('#selTheme').onchange = e => { theme = e.target.value; store.set('nf.theme', theme); applyTheme(theme); };
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => { if (theme === 'auto') applyTheme('auto'); });

/* ---------- 파일 열기 ---------- */
$('#btnOpen').onclick = () => $('#file').click();
$('#file').onchange = async e => {
  const files = [...e.target.files]; e.target.value = '';
  const json = files.filter(f => /\.json$/i.test(f.name)), pdfs = files.filter(f => !/\.json$/i.test(f.name));
  if (json.length) await importTranslations(json);
  if (pdfs.length) await loadFiles(pdfs);
};
const drop = $('#drop');
drop.addEventListener('dragover', e => { e.preventDefault(); });
drop.addEventListener('drop', e => { e.preventDefault(); const f = [...e.dataTransfer.files].filter(x => /pdf$/i.test(x.name)); if (f.length) loadFiles(f); });

const last = store.get('nf.last', null);
if (last && last.lines) { const b = $('#btnLast'); b.hidden = false; b.textContent = `마지막 OFP 다시 열기 (${last.name})`; b.onclick = () => { state.lines = last.lines; state.prep = null; state.tko = null; state.name = last.name; analyzeAndRender(); }; }

async function loadFiles(files) {
  const st = $('#status'), pg = $('#prog'), bar = pg.querySelector('i');
  $('#result').hidden = true; drop.hidden = false; pg.hidden = false; bar.style.width = '0';
  const t0 = performance.now();
  try {
    let all = [];
    for (let k = 0; k < files.length; k++) {
      st.textContent = `${files[k].name} 읽는 중…`;
      const buf = new Uint8Array(await files[k].arrayBuffer());
      const lines = await extractLines(pdfjs, buf, (p, n) => { bar.style.width = `${Math.round(((k + p / n) / files.length) * 100)}%`; st.textContent = `${files[k].name} — ${p}/${n} 페이지`; });
      all = all.concat(lines.map(l => ({ t: l.t, p: l.p, f: k })));
    }
    // OFP가 먼저, NOTAM 패키지가 뒤에 오도록 파일 순서 정리
    const hasPkg = k => all.some(l => l.f === k && /^NOTAM PACKAGE \d/.test(l.t));
    if (files.length > 1) { const order = files.map((_, k) => k).sort((a, b) => hasPkg(a) - hasPkg(b)); all = order.flatMap(k => all.filter(l => l.f === k)); }
    state.lines = all.map(({ t, p }) => ({ t, p })); state.prep = null; state.tko = null;
    state.name = files.map(f => f.name).join(' + ');
    if (!store.set('nf.last', { name: state.name, lines: state.lines, at: Date.now() })) console.warn('저장 공간 부족 — 마지막 OFP 저장 생략');
    state.readMs = Math.round(performance.now() - t0);
    analyzeAndRender();
  } catch (err) {
    console.error(err); st.textContent = `PDF를 읽지 못했습니다: ${err.message || err}`;
  } finally { pg.hidden = true; }
}

/* ---------- 분석 ---------- */
// 이륙시간(UTC HHMM): 입력이 없으면 OFP 계획 ETD를 그대로 사용
const tkoKey = ofp => `${ofp.flight || ''}|${ofp.date ?? ''}`;
function validHHMM(v) { return /^\d{4}$/.test(v) && +v.slice(0, 2) < 24 && +v.slice(2) < 60; }
function parseEtd(ofp) {
  const v = (state.tko || '').trim();
  if (!validHHMM(v) || ofp.date == null) return undefined;
  let t = ofp.date + (+v.slice(0, 2)) * 3600000 + (+v.slice(2)) * 60000;
  if (ofp.etd != null && t < ofp.etd - 12 * 3600000) t += 86400000;
  return t;
}
function analyzeAndRender() {
  const t0 = performance.now();
  if (!state.prep) { // PDF 파싱은 한 번만
    state.prep = prepare(state.lines);
    state.grpClosed = new Set(); // 새 OFP: 접어 둔 그룹 초기화
    const T = cleanLines(state.lines).map(l => l.t);
    try { state.rc = compareRoutes(T, state.prep.ofp); } catch (e) { console.error(e); state.rc = null; }
    try { state.fu = parseFuel(T, state.prep.ofp); } catch (e) { console.error(e); state.fu = null; }
    try { state.it = parseInit(T, state.prep.ofp); } catch (e) { console.error(e); state.it = null; }
    try { state.mel = parseMel(T); } catch (e) { console.error(e); state.mel = null; }
    try { state.wx = parseWx(T, state.prep.ofp); } catch (e) { console.error(e); state.wx = null; }
    try { state.ed = parseEdto(T, state.prep.ofp); } catch (e) { console.error(e); state.ed = null; }
    try { state.rf = parseRefile(T, state.prep.ofp); } catch (e) { console.error(e); state.rf = null; }
    try { state.sr = parseSr(T); } catch (e) { console.error(e); state.sr = null; }
    state.rfFob = '';
    state.map = null; state.mapR = null; state.mapM = null; // 새 OFP: 지도 보기 초기화
  }
  if (state.tko == null) { const s = store.get('nf.tko', {}); state.tko = s.k === tkoKey(state.prep.ofp) ? s.v : ''; }
  const etdOverride = parseEtd(state.prep.ofp);
  state.R = evaluate(state.prep, etdOverride != null ? { ...settings, etdOverride } : settings);
  state.ms = Math.round(performance.now() - t0);
  drop.hidden = true; $('#result').hidden = false;
  render();
}

/* ---------- 렌더링 ---------- */
const STATUS_KO = { relevant: '관련', review: '검토', excluded: '제외' };
const TABS = [
  ['route', '경로·FIR'], ['airport', '출발·도착·교체'], ['alt', 'REFILE·ERA'], ['excluded', '제외됨'], ['all', '전체'], ['map', '지도'], ['rte', '항로 대조'], ['mel', 'MEL/CDL'], ['wx', 'WX'], ['init', 'INIT'], ['fuel', 'FUEL & LOAD'], ['edto', 'EDTO'], ['refile', 'REFILE 연료'], ['sr', 'SR'],
];
const NOTAM_TABS = ['route', 'airport', 'alt', 'excluded', 'all', 'map'];
function tabOfRaw(n) {
  if (n.sect === 'FIR' || n.sect === 'ENR') return 'route';
  if (n.sect === 'DEP' || n.sect === 'DEST' || n.sect === 'ALTN') return 'airport';
  return 'alt';
}
function tabOf(n) {
  if (n.a.status === 'excluded') return 'excluded';
  if (n.sect === 'FIR' || n.sect === 'ENR') return 'route';
  if (n.sect === 'DEP' || n.sect === 'DEST' || n.sect === 'ALTN') return 'airport';
  return 'alt';
}


// 출발·도착·교체 공항 이름줄 (PA 책자 공항 공식명칭, 한국어 / 영어 순). 이름표에 없는 공항은 ICAO만 표시(추측하지 않음)
function airLine(lbl, icao) {
  if (!icao) return '';
  const n = airName(icao);
  const nm = n ? `${esc(n.ko)} / ${esc(n.en)}${n.book ? '' : ' <span class="chip nobook" title="PA 책자에 없는 공항 — 일반 지식으로 채운 이름이라 참고용입니다">책자 외</span>'}` : '<span class="note">이름표에 없는 공항</span>';
  return `<div class="apn"><span class="apl">${lbl}</span> <b class="apc">${esc(icao)}</b> <span class="apname">${nm}</span></div>`;
}

function render() {
  const { ofp, notams, ctx, sections } = state.R;
  const el = $('#result');
  const counts = { relevant: 0, review: 0, excluded: 0 };
  const inTab = n => state.tab === 'all' || state.tab === 'excluded' || tabOf(n) === state.tab || (n.a.status === 'excluded' && tabOfRaw(n) === state.tab);
  notams.filter(inTab).forEach(n => counts[n.a.status]++);
  const tabN = {}; for (const [k] of TABS) tabN[k] = k === 'all' ? notams.length : notams.filter(n => tabOf(n) === k).length;
  const rc = state.rc, rcBad = rc && rc.counts ? rc.counts.bad : null;
  tabN.rte = !rc || !rc.coStr || !rc.fplStr ? '?' : rcBad ? `✗${rcBad}` : rc.counts.chk ? `확인${rc.counts.chk}` : '✓';
  const fu = state.fu, fuOk = fu && fu.ok;
  tabN.fuel = !fuOk ? '?' : fu.warnings.length ? '확인' : '✓';
  const it = state.it;
  tabN.init = !it || !it.ok ? '?' : it.warnings.length ? '확인' : '✓';
  const mel = state.mel;
  tabN.mel = !mel || !mel.ok ? '?' : mel.items.length;
  const wx = state.wx;
  tabN.wx = !wx || !wx.ok ? '?' : wx.warnings.length ? '확인' : '✓';
  const ed = state.ed, hasEd = !!(ed && ed.isEdto);
  tabN.edto = !hasEd ? '' : !ed.ok ? '?' : ed.checks.some(c => c.st === 'bad') ? '✗' : ed.warnings.length || ed.checks.some(c => c.st === 'chk') ? '확인' : ed.etps.length ? `ETP${ed.etps.length}` : '✓';
  const rf = state.rf, hasRf = !!(rf && rf.isRefile);
  tabN.refile = !hasRf ? '' : !rf.ok ? '?' : (rf.rfPlan ?? 0) < (rf.R.rqrd?.f ?? 0) ? '✗' : rf.warnings.length || rf.checks.some(c => c.st !== 'ok') ? '확인' : '✓';
  tabN.map = notams.filter(n => (n.sect === 'FIR' || n.sect === 'ENR') && n.a.status !== 'excluded' && (n.a.shapes || []).length).length; // 지도에 그려지는(좌표가 읽힌) 관련·검토 NOTAM 수
  const sr = state.sr;
  tabN.sr = !sr || !sr.ok ? '?' : sr.segs.length ? `${sr.segs.length}구간·${sr.max}` : `최대${sr.max}`;
  // 비행 종류 탭: EDTO 비행이면 EDTO, REFILE 비행이면 REFILE 연료 (해당 없으면 숨김)
  const tabs = TABS.filter(([k]) => (k !== 'edto' || hasEd) && (k !== 'refile' || hasRf));
  if ((state.tab === 'edto' && !hasEd) || (state.tab === 'refile' && !hasRf)) state.tab = 'route';
  const isFuel = state.tab === 'fuel', isInit = state.tab === 'init', isMel = state.tab === 'mel', isWx = state.tab === 'wx', isEd = state.tab === 'edto', isRf = state.tab === 'refile', isSr = state.tab === 'sr', isMap = state.tab === 'map';
  const isRc = state.tab === 'rte' || isMap || isFuel || isInit || isMel || isWx || isEd || isRf || isSr;

  if (isMap) { // 지도 탭: 모델은 판정이 바뀔 때(이륙시간 입력 등)만 다시 만들고, 확대·이동 상태는 탭을 오가도 유지
    if (!state.map) { const sv = store.get('nf.map', {}); state.map = { k: null, tx: 0, ty: 0, show: { rel: true, rev: true, exc: false, ...(sv.show || {}) }, layers: sv.layers || {}, sel: null }; }
    if (state.mapR !== state.R) { try { state.mapM = buildMap(state.R); } catch (e) { console.error(e); state.mapM = null; } state.mapR = state.R; }
  }
  const fir = Object.entries(ctx.firWin).filter(([k]) => (ofp.eet || []).some(e => e.fir === k) || k === (ofp.pkgFirs || [])[0])
    .sort((a, b) => a[1][0][0] - b[1][0][0]);
  // FIR별 NOTAM 개수 (관련·검토 = 경로·FIR 탭에 보이는 건수, 제외는 제외됨 탭)
  const firCnt = {};
  for (const n of notams) {
    if (n.sect !== 'FIR' && n.sect !== 'ENR') continue;
    const c = firCnt[n.sectIcao] || (firCnt[n.sectIcao] = { rel: 0, rev: 0, exc: 0 });
    c[n.a.status === 'relevant' ? 'rel' : n.a.status === 'review' ? 'rev' : 'exc']++;
  }
  const firChip = ([k, w]) => {
    const c = firCnt[k] || { rel: 0, rev: 0, exc: 0 }, n = c.rel + c.rev;
    return `<button type="button" class="chip firchip${n ? '' : ' dim'}" data-fir="${esc(k)}" title="${esc(k)} · 관련 ${c.rel} · 검토 ${c.rev} · 제외 ${c.exc}"><b>${esc(k)}</b> <span class="ft">${w.map(x => fmtZ(x[0], false)).join('/')}</span><span class="fcn ${c.rel ? 'r' : c.rev ? 'v' : ''}">${n}</span></button>`;
  };
  const tkoSet = validHHMM(state.tko || '');
  const ic = findInitClimb(ofp);
  const plannedZ = ofp.etd != null ? fmtZ(ofp.etd, false).slice(0, 4) : '';
  let h = '';
  for (const w of ofp.warnings || []) h += `<div class="warn">${esc(w)}</div>`;
  if (!notams.length) h += `<div class="warn">NOTAM 패키지를 찾지 못했습니다. NOTAM이 들어 있는 PDF도 함께 선택하세요.</div>`;
  h += `<div class="panel">
    <div class="flt">
      <span class="big">${esc(ofp.flight || '—')} ${esc(ofp.dep || '')} → ${esc(ofp.dest || '')}</span>
      ${(ofp.flightType || []).map(t => `<span class="ftype">${esc(t)}</span>`).join('')}
      ${(state.mel && state.mel.reg) ? `<span class="reg" title="항공기 등록부호 (DISPATCH RELEASE)">${esc(state.mel.reg)}</span>` : ''}
    </div>
    <div class="apnames">${airLine('출발', ofp.dep)}${airLine('도착', ofp.dest)}${airLine('교체', ofp.altn)}</div>
    <div class="flt sub">
      <span class="kv">날짜 <b>${ofp.date != null ? fmtZ(ofp.date).slice(0, 5) + String(new Date(ofp.date).getUTCFullYear()).slice(2) : '—'}</b></span>
      <span class="kv">ETD <b>${ofp.etd != null ? fmtZ(ofp.etd, false) : '—'}</b></span>
      <span class="kv tkobox noprint-in">이륙 <input id="tko" class="tko${tkoSet ? ' set' : ''}" type="text" inputmode="numeric" maxlength="4" autocomplete="off"
        placeholder="${plannedZ}" value="${esc(state.tko || '')}" aria-label="이륙시간 UTC HHMM"><b>Z</b>${tkoSet ? ' <button id="tkoClr" class="mini" title="계획 ETD로 되돌리기">계획으로</button>' : ''}</span>
      <span class="kv">ETA <b>${fmtZ(ctx.eta, false)}</b>${tkoSet ? ' <span class="chip">이륙 기준</span>' : ''}</span>
      <span class="kv">비행시간 <b>${ofp.flightMin != null ? `${Math.floor(ofp.flightMin / 60)}:${String(ofp.flightMin % 60).padStart(2, '0')}` : '—'}</b></span>
    </div>
    <div class="flt sub">
      <span class="kv">ALTN <b>${esc(ofp.altn || '—')}</b></span>
      <span class="kv">CFP PLAN <b>${esc(ofp.cfpPlan || '—')}</b></span>
      ${ic ? `<span class="kv" title="${esc(SEOUL_INIT_CLIMB_SRC)}">INITIAL 상승 <b>FL${ic.fl}</b> <span class="note">${esc(ic.fix)}</span></span>` : ''}
    </div>
    <div class="route">${esc(ofp.item15 || '')}</div>
    <div class="note" style="margin-top:6px">${esc(state.name)} ·${state.readMs ? ` PDF 읽기 ${(state.readMs / 1000).toFixed(1)}초 ·` : ''} 항법점 ${ofp.wpts.length}개 · 항로 ${ofp.airways.size}개 · NOTAM ${notams.length}건 · 판정 ${state.ms}ms · 판정 폭 ${settings.bufferNM}NM · 시간여유 −${settings.before}/+${settings.after}분</div>
  </div>`;
  // FIR 칩: 본문에는 전체를 줄바꿈으로 보여주고, 아래로 스크롤하면 같은 칩이 한 줄 바(상단 고정)로 따라온다. 누르면 해당 FIR NOTAM으로 이동
  // 출발·도착·교체 탭: FIR 칩 대신 ETD · ETA · 교체공항 ETA 칩을 헤더 아래에 고정(sticky)으로 보여준다 (교체공항 ETA = ETA + OFP ALTN 비행시간, 값이 없으면 —)
  if (state.tab === 'airport') {
    const am = state.wx && state.wx.altnMin != null ? state.wx.altnMin : null;
    const apChip = (lbl, ic, t, tip) => `<span class="chip apchip${t == null ? ' dim' : ''}" title="${esc(tip)}"><span class="apl">${lbl}</span> <b>${esc(ic || '—')}</b> <span class="apt">${t == null ? '—' : fmtZ(t, false)}</span></span>`;
    h += `<div class="apbar" id="apbar">
      ${apChip('ETD', ofp.dep, ctx.etd, tkoSet ? '이륙시간 입력 기준' : 'OFP 계획 ETD')}
      ${apChip('ETA', ofp.dest, ctx.eta, tkoSet ? '이륙시간 입력 기준' : 'OFP 계획 ETA')}
      ${apChip('ALTN ETA', ofp.altn, ofp.altn && am != null ? ctx.eta + am * 60000 : null, am != null ? `ETA + ALTN 비행시간 ${Math.floor(am / 60)}:${String(am % 60).padStart(2, '0')}` : 'OFP에 ALTN 비행시간 없음')}
    </div>`;
  } else if (fir.length) {
    const chips = fir.map(firChip).join('');
    h += `<div class="firs firs-full" id="firfull">${chips}</div><div class="firbar noprint" id="firbar" hidden><div class="firs">${chips}</div></div>`;
  }
  h += `<div class="toolbar">
    <div class="tabs" id="tabs">${[['OFP', null], ['NOTAM', NOTAM_TABS]].map(([g, keys]) => {
      const bs = tabs.filter(([k]) => keys ? keys.includes(k) : !NOTAM_TABS.includes(k));
      return `<div class="tabrow"><span class="tabgrp">${g}</span><div class="tabbtns">${bs.map(([k, l]) => `<button data-t="${k}" class="${state.tab === k ? 'on' : ''}${k === 'rte' && rcBad ? ' rc-alert' : ''}"><span class="tl">${l}</span><span class="n">${tabN[k] ?? ''}</span></button>`).join('')}</div></div>`;
    }).join('')}</div>
    ${isRc ? '' : `<div class="counts" title="현재 탭 기준">${state.tab === 'excluded' ? '' : `<span class="count c-rel">관련 ${counts.relevant}</span><span class="count c-rev">검토 ${counts.review}</span>`}<span class="count c-exc">제외 ${counts.excluded}</span></div>
    <span class="grow"></span>
    <input id="q" type="search" placeholder="검색 (ID·지점·단어)" value="${esc(state.q)}" style="width:190px">
    <div class="seg" id="view">${[['both', '해석+원문'], ['ko', '해석'], ['raw', '원문']].map(([k, l]) => `<button data-v="${k}" class="${state.view === k ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="seg" id="grpAll" title="그룹 머리(FIR·공항)를 모두 접거나 펼칩니다"><button type="button" data-a="close"${state.q.trim() ? ' disabled' : ''}>모두 접기</button><button type="button" data-a="open"${state.q.trim() ? ' disabled' : ''}>모두 펼치기</button></div>`}
  </div>`;
  h += isMap ? (state.mapM ? `<div id="map">${renderMap(state.mapM, state.map)}</div>` : '<div class="warn">지도 데이터를 만들지 못했습니다.</div>') : isSr ? `<div id="sr">${renderSr(sr, ctx)}</div>` : isRf ? `<div id="refile">${renderRefile(rf, ctx, notams, state.rfFob)}</div>` : isEd ? `<div id="edto">${renderEdto(ed, ctx, notams)}</div>` : isWx ? `<div id="wx">${renderWx(wx, ofp, ctx)}</div>` : isMel ? `<div id="mel">${renderMel(mel)}</div>` : isInit ? `<div id="init">${renderInit(it, ofp, findInitClimb(ofp))}</div>` : isFuel ? `<div id="fuel">${renderFuel(fu, ofp, ctx)}</div>` : isRc ? `<div id="rc">${renderRouteCheck(rc)}</div>` : `<div id="list">${renderList()}</div>`;
  h += `<p class="note noprint" style="margin-top:20px">규칙 기반 자동 분류·해석입니다. 공식 브리핑을 대신하지 않으며, '검토'·'제외' 항목도 최종 확인은 원문으로 하세요. · v${APP_VERSION}/${CORE_VERSION}</p>`;
  el.innerHTML = h;
  syncStickyTop(); updFirBar();
  const lst = el.querySelector('#list');
  const ga = el.querySelector('#grpAll');
  if (ga) ga.onclick = e => { const b = e.target.closest('button[data-a]'); if (b && !b.disabled) grpAll(b.dataset.a, b); };
  if (lst) { lst.onclick = grpToggle; lst.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('grp')) { e.preventDefault(); grpToggle(e); } }; }

  el.querySelector('#tabs').onclick = e => { const b = e.target.closest('button'); if (!b) return; state.tab = b.dataset.t; render(); };
  for (const box of el.querySelectorAll('#firfull, #firbar')) box.onclick = e => { const c = e.target.closest('.firchip'); if (c) goFir(c.dataset.fir); };
  if (isRf) { // FOB 입력: 판정 줄만 다시 그림 (입력 포커스 유지)
    const inp = el.querySelector('#rfFob');
    if (inp) inp.oninput = () => { state.rfFob = inp.value; const tmp = document.createElement('div'); tmp.innerHTML = renderRefile(rf, ctx, notams, state.rfFob); el.querySelector('#rfVerdict').innerHTML = tmp.querySelector('#rfVerdict').innerHTML; };
  }
  // 이륙시간 입력은 모든 탭에서 동작 (SR·EDTO·REFILE 탭 ETO도 다시 계산)
  const tko = el.querySelector('#tko');
  if (tko) {
    const apply = v => { state.tko = v; store.set('nf.tko', { k: tkoKey(ofp), v }); analyzeAndRender(); };
    tko.oninput = () => { const v = tko.value.replace(/\D/g, '').slice(0, 4); tko.value = v; tko.classList.toggle('bad', v.length === 4 && !validHHMM(v));
      if ((v.length === 4 && validHHMM(v)) || (v === '' && state.tko)) apply(v); };
    tko.onkeydown = e => { if (e.key === 'Enter') tko.blur(); };
    const clr = el.querySelector('#tkoClr'); if (clr) clr.onclick = () => apply('');
  }
  if (isMap && state.mapM) bindMap(el.querySelector('#map'), state.mapM, state.map, mapHooks()).catch(e => console.error('지도 오류', e));
  if (isRc) return;
  el.querySelector('#view').onclick = e => { const b = e.target.closest('button'); if (!b) return; state.view = b.dataset.v; store.set('nf.view', state.view); render(); };
  const q = el.querySelector('#q');
  q.oninput = () => { state.q = q.value; refreshList(); for (const b of document.querySelectorAll('#grpAll button')) b.disabled = !!state.q.trim(); }; // 검색 중에는 모두 펼쳐 보이므로 접기 버튼도 끈다
  bindCards();
}

/* ---------- 지도 탭 연결 ---------- */
function mapHooks() {
  return {
    save: ms => store.set('nf.map', { show: ms.show, layers: ms.layers }), // 칩(상태·레이어)만 저장. 확대·이동은 저장하지 않음
    detail: mapDetail,
    openList: key => { const n = state.R.notams.find(x => x.key === key); if (!n) return; state.q = n.id; state.tab = 'all'; render(); document.querySelector('#list')?.scrollIntoView({ block: 'start' }); },
    openAirport: () => { state.tab = 'airport'; render(); },
    setView: v => { state.view = v; store.set('nf.view', v); },
  };
}
function mapDetail(id) {
  const s = state.mapM && state.mapM.shapes.find(x => x.id === id); if (!s) return '';
  const n = state.R.notams.find(x => x.key === s.key); if (!n) return '';
  if (n._Ir !== state.R) { n._I = interpret(n, state.R.ctx); n._Ir = state.R; }
  const I = n._I, a = n.a;
  const near = s.minNM == null ? '' : `경로 최근접 ${s.minNM === 0 ? '구역 통과' : s.minNM + 'NM'}${s.nearName ? ` (${s.nearName} 부근)` : ''}${s.eto != null ? ` · 그 지점 ETO ${fmtZ(s.eto, false)}Z` : ''}`;
  const meta = I.meta.filter(([k]) => ['유효기간', '고도', '본 비행'].includes(k));
  const why = [...a.reasons.map(r => `<span class="chip">${esc(r)}</span>`), ...a.excl.map(r => `<span class="chip x">${esc(r)}</span>`), ...a.notes.map(r => `<span class="chip nt">${esc(r)}</span>`)].join('');
  return `<div class="mp-dh"><span class="pill p-${a.status}">${STATUS_KO[a.status]}</span> <b>${esc(n.loc)} ${esc(n.id)}</b> <span class="note">${esc(CAT_KO[n.cat] || n.cat)}</span></div>
    ${near ? `<div class="note">${esc(near)}</div>` : ''}
    <ul class="mp-sum">${I.summary.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
    <dl class="meta">${meta.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <div class="why">${why}</div>
    <div class="mp-vw">${[['ko', '해석'], ['raw', '원문'], ['both', '둘 다']].map(([v, t]) => `<button type="button" data-v="${v}" class="${state.view === v ? 'on' : ''}">${t}</button>`).join('')}</div>
    <article class="card ${a.status} mp-card">${cardBody(n, state.view)}</article>
    <button type="button" class="mp-open" data-k="${esc(n.key)}">목록에서 보기 (전체 탭)</button>`;
}

function refreshList() { $('#list').innerHTML = renderList(); bindCards(); }
// 그룹 머리 접기/펼치기 — 누른 머리가 화면에서 움직이지 않도록 스크롤을 보정한다
function grpToggle(e) {
  const g = e.target.closest('.grp[data-g]'); if (!g || g.classList.contains('dis')) return;
  const k = g.dataset.g, top = g.getBoundingClientRect().top;
  if (state.grpClosed.has(k)) state.grpClosed.delete(k); else state.grpClosed.add(k);
  refreshList();
  const g2 = [...document.querySelectorAll('#list .grp[data-g]')].find(x => x.dataset.g === k);
  if (g2) { scrollBy(0, g2.getBoundingClientRect().top - top); if (e.type === 'keydown') g2.focus({ preventScroll: true }); } // 키보드로 눌렀으면 포커스 유지
}
// 모두 접기 / 모두 펼치기 — 지금 목록에 있는 그룹 전부. 누른 버튼이 화면에서 움직이지 않도록 스크롤을 보정한다
function grpAll(act, btn) {
  const top = btn.getBoundingClientRect().top;
  for (const g of document.querySelectorAll('#list .grp[data-g]')) { if (act === 'close') state.grpClosed.add(g.dataset.g); else state.grpClosed.delete(g.dataset.g); }
  refreshList();
  scrollBy(0, btn.getBoundingClientRect().top - top);
}
addEventListener('beforeprint', () => { if (state.grpClosed.size && document.getElementById('list')) { state.printAll = true; refreshList(); } });
addEventListener('afterprint', () => { if (state.printAll) { state.printAll = false; if (document.getElementById('list')) refreshList(); } });

/* ---------- FIR 칩 이동 · 상단 고정 · 맨 위로 ---------- */
// 고정 칩 바가 헤더 바로 아래에 붙도록 헤더 높이를 CSS 변수로 전달
function syncStickyTop() {
  const hd = document.querySelector('header');
  if (hd) document.documentElement.style.setProperty('--hdrH', hd.offsetHeight + 'px');
}
// 본문의 FIR 칩이 헤더 위로 스크롤돼 사라지면 한 줄 고정 바를 보여준다
function updFirBar() {
  const full = document.getElementById('firfull'), bar = document.getElementById('firbar');
  if (!bar) return;
  const hd = document.querySelector('header');
  bar.hidden = !(full && full.getBoundingClientRect().bottom <= (hd ? hd.offsetHeight : 0));
  if (!bar.hidden && pendingFir) { centerFirChip(pendingFir); pendingFir = null; }
}
let pendingFir = null; // 바가 아직 숨겨져 있을 때 눌렀으면, 나타나는 순간 해당 칩을 가운데로
function centerFirChip(k) { // 한 줄 바는 가로 스크롤이므로 누른 칩이 가운데 오도록 맞춘다
  const bar = document.getElementById('firbar'); if (!bar || bar.hidden) return false;
  const strip = bar.querySelector('.firs'), c = [...strip.children].find(x => x.dataset.fir === k); if (!c) return false;
  const r = c.getBoundingClientRect(), s = strip.getBoundingClientRect();
  strip.scrollLeft += (r.left + r.width / 2) - (s.left + s.width / 2);
  return true;
}
function firBarHeight() { // 숨겨져 있어도 높이를 잰다
  const b = document.getElementById('firbar'); if (!b) return 0;
  const was = b.hidden; b.hidden = false; const h = b.offsetHeight; b.hidden = was; return h;
}
function findFirGroup(k) { return [...document.querySelectorAll('#list .grp[data-fir]')].find(g => g.dataset.fir === k); }
function scrollToFir(g, k) {
  const hd = document.querySelector('header');
  const off = (hd ? hd.offsetHeight : 0) + firBarHeight() + 8;
  scrollTo({ top: Math.max(0, g.getBoundingClientRect().top + scrollY - off), behavior: 'smooth' });
  if (!centerFirChip(k)) { pendingFir = k; setTimeout(() => { pendingFir = null; }, 2000); }
}
function goFir(k) {
  const mine = state.R.notams.filter(n => (n.sect === 'FIR' || n.sect === 'ENR') && n.sectIcao === k);
  let g = NOTAM_TABS.includes(state.tab) ? findFirGroup(k) : null;
  if (!g) { // 현재 탭에 없으면: 관련·검토가 있으면 경로·FIR 탭, 제외뿐이면 제외됨 탭으로 이동
    const to = mine.some(n => n.a.status !== 'excluded') ? 'route' : mine.length ? 'excluded' : null;
    if (!to) return; // NOTAM이 전혀 없는 FIR
    state.tab = to; render(); g = findFirGroup(k);
    if (!g && state.q) { state.q = ''; render(); g = findFirGroup(k); } // 검색어 때문에 가려진 경우
  }
  if (g && g.classList.contains('closed')) { state.grpClosed.delete(g.dataset.g); refreshList(); g = findFirGroup(k); } // 접힌 FIR이면 펼치고 이동
  if (g) scrollToFir(g, k);
}
addEventListener('resize', () => { syncStickyTop(); updFirBar(); });
addEventListener('orientationchange', () => { syncStickyTop(); updFirBar(); });
{
  const toTop = $('#toTop');
  let tick = false;
  const upd = () => { tick = false; toTop.hidden = scrollY < 400; updFirBar(); };
  addEventListener('scroll', () => { if (!tick) { tick = true; requestAnimationFrame(upd); } }, { passive: true });
  toTop.onclick = () => scrollTo({ top: 0, behavior: 'smooth' });
}
function bindCards() {
  document.querySelectorAll('.card.compact .ch, .card .ch[data-k]').forEach(ch => ch.onclick = () => {
    const k = ch.dataset.k; if (state.open.has(k)) state.open.delete(k); else state.open.add(k);
    const card = ch.closest('.card'); card.classList.toggle('compact', !state.open.has(k) && card.dataset.cmp === '1');
  });
}

function currentList() {
  const q = state.q.trim().toUpperCase();
  let list = state.R.notams.filter(n => state.tab === 'all' || tabOf(n) === state.tab);
  if (q) list = list.filter(n => (n.id + ' ' + n.loc + ' ' + n.raw + ' ' + n.a.reasons.join(' ')).toUpperCase().includes(q));
  return list;
}
function renderList() {
  const { ctx } = state.R;
  let list = currentList();
  if (!list.length) return `<div class="empty">해당 항목이 없습니다.</div>`;

  // 그룹: 경로 탭은 비행 순서(FIR), 공항 탭은 공항별
  const groups = new Map();
  const firOrder = k => { const w = ctx.firWin[k]; return w ? w[0][0] : Infinity; };
  const keyOf = n => n.sect === 'FIR' || n.sect === 'ENR' ? `FIR|${n.sectIcao}` : `${n.sect}|${n.sectIcao}`;
  const sectRank = state.tab === 'excluded' ? { FIR: 0, ENR: 0, DEP: 1, DEST: 2, ALTN: 3, REFILE: 4, ERA: 5 } : { DEP: 0, DEST: 1, ALTN: 2, REFILE: 3, ERA: 4, FIR: 5, ENR: 5 };
  list.sort((a, b) => {
    const ra = sectRank[a.sect] ?? 9, rb = sectRank[b.sect] ?? 9;
    if (ra !== rb) return ra - rb;
    if (a.sect === 'FIR' && b.sect === 'FIR') {
      const fa = firOrder(a.sectIcao), fb = firOrder(b.sectIcao); if (fa !== fb) return fa - fb;
      const sa = { relevant: 0, review: 1, excluded: 2 }[a.a.status], sb = { relevant: 0, review: 1, excluded: 2 }[b.a.status];
      if (sa !== sb) return sa - sb;
      return (a.a.when?.ws ?? 0) - (b.a.when?.ws ?? 0);
    }
    return ra - rb || 0;
  });
  for (const n of list) { const k = keyOf(n); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); }
  let h = '';
  for (const [k, arr] of groups) {
    const [sect, icao] = k.split('|');
    const n0 = arr[0];
    const win = sect === 'FIR' && ctx.firWin[icao] ? ` · ${ctx.firWin[icao].map(w => `${fmtZ(w[0], false)}–${fmtZ(w[1], false)}`).join(', ')}` : '';
    // 그룹 머리를 누르면 접고 펼친다(탭마다 따로 기억). 검색 중에는 결과가 가려지지 않도록 모두 펼쳐 보이고, 인쇄할 때도 모두 펼친다
    const gkey = `${state.tab}|${k}`, searching = !!state.q.trim();
    const closed = !state.printAll && !searching && state.grpClosed.has(gkey);
    h += `<div class="grp${closed ? ' closed' : ''}${searching ? ' dis' : ''}" data-g="${esc(gkey)}" role="button" tabindex="0" aria-expanded="${closed ? 'false' : 'true'}" title="${searching ? '검색 중에는 접을 수 없습니다' : closed ? '펼치기' : '접기'}"${sect === 'FIR' ? ` data-fir="${esc(icao)}"` : ''}><span class="gchev" aria-hidden="true">▾</span><span class="gt">${sect === 'FIR' ? 'FIR' : sectKo(sect)} ${esc(icao)} <span style="font-weight:400">${esc(n0.sectName || '')}${win}</span></span><span class="ln"></span><span class="gcnt">${arr.length}</span></div>`;
    if (closed) continue;
    const compactDefault = state.tab === 'excluded' || (state.tab === 'alt' && n0.sect === 'ERA') || (state.tab === 'all' && n0.a.status === 'excluded');
    for (const n of arr) h += card(n, compactDefault);
  }
  return h;
}

// 카드 본문(해석·원문) — 목록 카드와 지도 상세 패널이 같이 쓴다
function cardBody(n, view) {
  if (n._Ir !== state.R) { n._I = interpret(n, state.R.ctx); n._Ir = state.R; } // 검색 입력 때 재해석 생략
  const I = n._I;
  if (!n._D) n._D = decodeBlock(n);
  const mode = settings.koMode || 'auto';
  const tr = mode === 'literal' ? null : trStore.get(n);
  const showLit = !tr || mode === 'both';
  if (showLit && !n._L) n._L = literalBlock(n);
  const ko = `<div class="ko-pane">
    <div class="lbl">요약</div>
    <ul>${I.summary.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
    ${tr ? `<div class="lbl">전문 번역 · 번역 파일${tr.src ? ` (${esc(tr.src)})` : ''}${tr.exact ? '' : ' <span class="warnc">원문이 바뀌었을 수 있음</span>'}</div><div class="aitr">${esc(tr.ko)}</div>` : ''}
    ${showLit ? `<div class="lbl">전문 직역 (오프라인)</div><div class="lit">${esc(n._L)}</div>` : ''}
    <dl class="meta">${I.meta.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
    <details class="gl" ${state.decOpen ? 'open' : ''}><summary>영문 디코딩 (ICAO·FAA 약어 풀이)</summary><div class="gloss">${n._D}</div></details>
  </div>`;
  const raw = `<div class="orig"><div class="lbl">원문</div><pre>${esc(`${n.startTxt} - ${n.endTxt}${n.est ? ' EST' : ''}  ${n.loc} ${n.id}\n${n.raw}`)}</pre></div>`;
  return `<div class="body ${view === 'both' ? 'both' : ''}">${view === 'ko' ? ko : view === 'raw' ? raw : ko + raw}</div>`;
}
function card(n, compactDefault) {
  const a = n.a;
  const open = state.open.has(n.key), compact = compactDefault && !open;
  const val = `${n.startTxt} – ${n.endTxt}${n.est ? ' EST' : ''}`;
  const why = [
    ...a.reasons.map(r => `<span class="chip">${esc(r)}</span>`),
    ...a.excl.map(r => `<span class="chip x">${esc(r)}</span>`),
    ...a.notes.map(r => `<span class="chip nt">${esc(r)}</span>`),
  ].join('');
  return `<article class="card ${a.status}${compact ? ' compact' : ''}" data-cmp="${compactDefault ? 1 : 0}">
    <div class="ch" data-k="${esc(n.key)}"><span class="pill p-${a.status}">${STATUS_KO[a.status]}</span>
      <span class="nid">${esc(n.loc)} ${esc(n.id)}</span><span class="cat">${esc(CAT_KO[n.cat] || n.cat)}</span><span class="val">${esc(val)}</span></div>
    <div class="why">${why}</div>
    ${cardBody(n, state.view)}
  </article>`;
}

function decodeBlock(n) {
  const parts = [];
  if (n.D) parts.push(`<span class="dl">SCHEDULE</span> ${decodeEN(n.D).html}`);
  parts.push(decodeEN(n.E || n.raw).html);
  if (n.F || n.G) parts.push(`<span class="dl">LIMITS</span> ${decodeEN(`${n.F || ''} - ${n.G || ''}`).html}`);
  if (n.comment) parts.push(`<span class="dl">COMMENT</span> ${decodeEN(n.comment).html}`);
  return parts.join('\n\n');
}

function literalBlock(n) {
  const parts = [];
  if (n.D) parts.push(`[운용시간] ${literalKO(n.D)}`);
  parts.push(literalKO(n.E || n.raw));
  if (n.F || n.G) parts.push(`[고도] ${literalKO(`${n.F || 'SFC'} ~ ${n.G || 'UNL'}`)}`);
  if (n.comment) parts.push(`[회사 COMMENT] ${literalKO(n.comment)}`);
  return parts.join('\n\n');
}
function refreshListKeepScroll() { const y = scrollY; refreshList(); scrollTo(0, y); }

/* ---------- 번역 파일 ---------- */
async function importTranslations(files) {
  const msgs = [];
  for (const f of files) {
    try { const r = trStore.importText(await f.text()); msgs.push(`${f.name}: ${r.added}건 불러옴${r.flight ? ` (${r.flight})` : ''}`); }
    catch (e) { msgs.push(`${f.name}: ${e.message}`); }
  }
  alert(msgs.join('\n'));
  if (state.R) refreshListKeepScroll();
  const c = $('#trCount'); if (c) c.textContent = `저장된 번역 ${trStore.count()}건`;
}

/* ---------- 설정 ---------- */
const dlg = $('#dlg');
function openSettings() {
  $('#sBuf').value = settings.bufferNM; $('#sBefore').value = settings.before; $('#sAfter').value = settings.after;
  $('#sAlt').value = settings.altMargin;
  $('#sKoMode').value = settings.koMode || 'auto';
  $('#sDec').checked = !!state.decOpen;
  $('#trCount').textContent = `저장된 번역 ${trStore.count()}건`;
  dlg.showModal();
}
$('#btnSettings').onclick = openSettings;
$('#sClearTr').onclick = () => { if (confirm('이 기기에 저장된 번역 파일 내용을 모두 지울까요?')) { trStore.clear(); $('#trCount').textContent = '저장된 번역 0건'; if (state.R) refreshList(); } };
$('#sImportTr').onclick = () => $('#trFile').click();
$('#trFile').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) importTranslations(f); };
$('#sReset').onclick = () => { settings = { ...DEFAULTS, koMode: settings.koMode }; store.set('nf.settings', settings); dlg.close(); if (state.lines) analyzeAndRender(); };
$('#sClose').onclick = () => {
  const num = (id, d) => { const v = parseFloat($(id).value); return isFinite(v) && v >= 0 ? v : d; };
  settings.bufferNM = num('#sBuf', DEFAULTS.bufferNM); settings.before = num('#sBefore', DEFAULTS.before);
  settings.after = num('#sAfter', DEFAULTS.after); settings.altMargin = num('#sAlt', DEFAULTS.altMargin);
  settings.koMode = $('#sKoMode').value; delete settings.aiKey; delete settings.aiModel;
  for (const n of state.R?.notams || []) n._L = null;
  state.decOpen = $('#sDec').checked; store.set('nf.decOpen', state.decOpen);
  delete settings.etdHHMM; store.set('nf.settings', settings);
  dlg.close(); if (state.lines) analyzeAndRender();
};
$('#btnPrint').onclick = () => print();
