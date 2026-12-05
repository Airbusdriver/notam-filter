// wx.js — OFP "WEATHER BRIEFING"의 TAF(·METAR/SPECI)를 공항별로 뽑는다 (DOM 없음, 브라우저·Node 공용)
// 출발(DEP)·도착(DEST)·목적지 교체(ALTN) 공항을 OFP 머리의 ICAO로 찾는다. 특정 편명·공항 값은 쓰지 않는다.
// 변화 그룹(BECMG/TEMPO/PROB/FM)이 주어진 시각에 유효한지만 판정한다 — 예보 내용은 해석하지 않고 원문 그대로 보여준다.
const MIN = 60000;
export const WX_WIN_MIN = 60; // 기준 시각 앞뒤로 이 시간 안에 걸치는 변화 그룹은 "±1h 이내"로 표시

// 일(DD)·시·분 → UTC ms. 월·연은 기준 시각(ref) 가까운 쪽으로 정한다 (월 경계 처리). 시 24 = 다음날 00시
function ddToMs(dd, hh, mm, ref) {
  const r = new Date(ref);
  let best = null;
  for (const off of [-1, 0, 1]) {
    const t = Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + off, +dd, +hh, +mm);
    if (best == null || Math.abs(t - ref) < Math.abs(best - ref)) best = t;
  }
  return best;
}

const SEC_RE = /^(DEPARTURE|ARRIVAL|ALTERNATE|ENROUTE) WEATHER\b/;
const REC_RE = /^(TAF|METAR|SPECI)\b/;
const GRP_RE = /^(BECMG|TEMPO|INTER|PROB\d{2}(?:\s+TEMPO)?|FM\d{6})\b/;
const STOP_RE = /^(w in te m|s ig w x|a s c\b|c ro s s|NOTAM PACKAGE|DISPATCH RELEASE)/i;

export function parseWx(T, ofp = {}) {
  const r = { warnings: [], altnMin: null, ok: false, dep: null, dest: null, altn: null, extra: [], all: [] };
  const s = T.findIndex(t => /^WEATHER BRIEFING\b/.test(t.trim()));
  if (s < 0) { r.warnings.push('OFP에서 WEATHER BRIEFING을 찾지 못했습니다.'); return r; }
  const ref = ofp.etd ?? ofp.date ?? Date.now();
  // 교체공항까지 비행시간: OFP 머리 연료표 "ALTN/xxxx 연료 HH.MM" (예: 00.59 = 59분). 값이 없으면 null — 추측하지 않는다
  for (const t of T) {
    const m = /^\s*ALTN\/([A-Z]{4})\s+\d{4}\s+(\d{1,2})\.(\d{2})\b/.exec(t);
    if (m && (!ofp.altn || m[1] === ofp.altn)) { r.altnMin = +m[2] * 60 + +m[3]; break; }
    if (/^DIST LATITUDE/.test(t.trim())) break;
  }

  let sec = null, cur = null;
  for (let i = s + 1; i < T.length; i++) {
    const t = T[i].trim();
    if (!t || /^-{5,}$/.test(t)) continue;
    const sm = SEC_RE.exec(t);
    if (sm) { if (sm[1] === 'ENROUTE') break; sec = sm[1]; cur = null; continue; } // 항로 중 기상은 쓰지 않음
    if (STOP_RE.test(t)) break;
    if (!sec) continue;
    const rm = REC_RE.exec(t);
    if (rm) {
      cur = { kind: rm[1], sec, raw: [], lines: [] };
      r.all.push(cur);
      if (cur.kind === 'TAF') {
        const m = /^TAF\s+(?:(AMD|COR)\s+)?([A-Z]{4})\s+(\d{2})(\d{2})(\d{2})Z\s+(\d{2})(\d{2})\/(\d{2})(\d{2})\b/.exec(t);
        if (m) {
          cur.icao = m[2]; cur.amd = m[1] || '';
          cur.issued = ddToMs(m[3], m[4], m[5], ref);
          cur.from = ddToMs(m[6], m[7], 0, ref); cur.to = ddToMs(m[8], m[9], 0, ref);
          cur.lines.push({ kind: 'BASE', raw: t.replace(/=$/, '').trim() });
        } else { // 헤더 형식을 못 읽음(NIL 등) — 원문만 보관
          cur.icao = (/^TAF\s+(?:(?:AMD|COR)\s+)?([A-Z]{4})/.exec(t) || [])[1] || null;
          cur.lines.push({ kind: 'BASE', raw: t.replace(/=$/, '').trim() });
          cur.unparsed = true;
        }
      } else { // METAR / SPECI
        const m = /^(?:METAR|SPECI)\s+(?:COR\s+)?([A-Z]{4})\s+(\d{2})(\d{2})(\d{2})Z/.exec(t);
        cur.icao = m ? m[1] : null;
        cur.obs = m ? ddToMs(m[2], m[3], m[4], ref) : null;
        cur.lines.push({ kind: 'OBS', raw: t.replace(/=$/, '').trim() });
      }
      cur.raw.push(t);
      continue;
    }
    if (!cur) continue;
    cur.raw.push(t);
    const gm = cur.kind === 'TAF' && GRP_RE.exec(t);
    if (gm) {
      const line = { kind: gm[1].startsWith('PROB') ? 'PROB' : gm[1].startsWith('FM') ? 'FM' : gm[1], raw: t.replace(/=$/, '').trim() };
      const fm = /^FM(\d{2})(\d{2})(\d{2})/.exec(t);
      const per = /\b(\d{2})(\d{2})\/(\d{2})(\d{2})\b/.exec(t);
      if (fm) line.start = ddToMs(fm[1], fm[2], fm[3], ref);
      else if (per) { line.start = ddToMs(per[1], per[2], 0, ref); line.end = ddToMs(per[3], per[4], 0, ref); }
      cur.lines.push(line);
    } else { // 앞 줄에 이어지는 줄 (예: TX15/0205Z TN06/0222Z, 줄바꿈된 구름·시정)
      const last = cur.lines[cur.lines.length - 1];
      if (last) last.raw += ' ' + t.replace(/=$/, '').trim();
    }
  }

  const pick = icao => icao ? r.all.find(x => x.icao === icao && x.kind === 'TAF') || null : null;
  r.dep = pick(ofp.dep); r.dest = pick(ofp.dest); r.altn = pick(ofp.altn);
  const used = new Set([r.dep, r.dest, r.altn].filter(Boolean));
  // 출발·도착·교체 어디에도 안 쓰인 공항(REFILE 공항 등): 같은 공항의 중복 TAF도 여기에 둔다
  r.extra = r.all.filter(x => !used.has(x));
  // METAR/SPECI가 있으면 해당 공항에 붙인다
  for (const [k, ic] of [['dep', ofp.dep], ['dest', ofp.dest], ['altn', ofp.altn]]) {
    if (r[k]) r[k].obsList = r.all.filter(x => x.kind !== 'TAF' && x.icao === ic);
  }
  r.extra = r.extra.filter(x => x.kind === 'TAF');

  for (const [lbl, ic, rec] of [['출발', ofp.dep, r.dep], ['도착', ofp.dest, r.dest], ['목적지 교체', ofp.altn, r.altn]]) {
    if (ic && !rec) r.warnings.push(`${lbl}공항 ${ic}의 TAF를 OFP WEATHER BRIEFING에서 찾지 못했습니다.`);
  }
  if (!r.all.length) r.warnings.push('WEATHER BRIEFING에서 TAF를 하나도 읽지 못했습니다.');
  r.ok = !!(r.dep || r.dest || r.altn);
  return r;
}

// 한 TAF의 각 줄이 시각 t(ms)에 어떤 상태인지: base / at(그 시각 유효) / near(±WX_WIN_MIN 이내) / prior(이미 완료된 BECMG·FM) / past / future / unk
export function classifyTaf(rec, t, winMin = WX_WIN_MIN) {
  const w = winMin * MIN;
  const fms = rec.lines.filter(l => l.kind === 'FM' && l.start != null).sort((a, b) => a.start - b.start);
  return rec.lines.map(l => {
    if (l.kind === 'BASE' || l.kind === 'OBS') return { ...l, st: 'base' };
    if (l.start == null) return { ...l, st: 'unk' };
    let end = l.end;
    if (l.kind === 'FM') { const nx = fms.find(f => f.start > l.start); end = nx ? nx.start : rec.to; }
    const covers = l.start <= t && t < end;
    const overlap = l.start < t + w && end > t - w;
    // BECMG/FM은 끝난 뒤에도 다음 그룹 전까지 그 상태가 이어지므로 'prior'(흐리게 하지 않음)로 둔다
    const st = covers ? 'at' : overlap ? 'near' : end <= t ? (l.kind === 'BECMG' || l.kind === 'FM' ? 'prior' : 'past') : 'future';
    return { ...l, end, st };
  });
}
