// wx-view.js — "WX" 탭 화면: 출발·도착·목적지 교체공항 TAF를 ETD/ETA 시각 기준으로 표시
import { esc } from './interp.js';
import { fmtZ } from './core.js';
import { classifyTaf, WX_WIN_MIN } from './wx.js';

const ST_LBL = { at: '이 시각 유효', near: `±${WX_WIN_MIN}분 이내` };

function tafBlock(rec, t) {
  const rows = classifyTaf(rec, t);
  const per = rec.from != null ? ` · 유효 ${fmtZ(rec.from)}–${fmtZ(rec.to)}` : '';
  let h = `<div class="wx-per note">${rec.amd ? esc(rec.amd) + ' · ' : ''}${rec.issued != null ? '발표 ' + fmtZ(rec.issued) : ''}${esc(per)}</div>`;
  if (rec.from != null && (t < rec.from || t >= rec.to)) h += `<div class="warn">기준 시각 ${fmtZ(t)}이(가) 이 TAF 유효기간 밖입니다. 최신 TAF/METAR를 확인하세요.</div>`;
  h += `<div class="wx-taf">` + rows.map(l => {
    const lbl = ST_LBL[l.st];
    return `<div class="wx-l wx-${l.st}${l.kind === 'BASE' ? ' wx-base' : ''}"><span class="wx-mk">${lbl ? `<span class="chip wx-chip">${lbl}</span>` : ''}</span><span class="mono">${esc(l.raw)}</span></div>`;
  }).join('') + `</div>`;
  return h;
}

function panel(title, icao, rec, t, tLbl) {
  let h = `<div class="panel wx-p"><div class="wx-h"><b class="wx-ic">${esc(icao || '')}</b> <span>${esc(title)}</span>
    <span class="wx-t">${esc(tLbl)} <b>${t != null ? fmtZ(t, false) : '—'}</b></span></div>`;
  if (!icao) h += `<div class="warn">OFP에서 ${esc(title)} 공항을 찾지 못했습니다.</div>`;
  else if (!rec) h += `<div class="warn">OFP WEATHER BRIEFING에 ${esc(icao)} TAF가 없습니다.</div>`;
  else h += tafBlock(rec, t);
  return h + `</div>`;
}

export function renderWx(w, ofp, ctx) {
  if (!w || !w.ok) return (w?.warnings?.length ? w.warnings : ['WEATHER BRIEFING을 찾지 못했습니다.']).map(x => `<div class="warn">${esc(x)}</div>`).join('');
  let h = w.warnings.map(x => `<div class="warn">${esc(x)}</div>`).join('');
  h += `<div class="rc-sum chk wx-sum"><span>ETD <b>${fmtZ(ctx.etd, false)}</b> ${esc(ofp.dep || '')}</span><span>ETA <b>${fmtZ(ctx.eta, false)}</b> ${esc(ofp.dest || '')}</span>
    <span class="note">${fmtZ(ctx.etd)} → ${fmtZ(ctx.eta)}${w.altnMin != null ? ` · ALTN ${esc(ofp.altn || '')} 도착 ${fmtZ(ctx.eta + w.altnMin * 60000, false)}` : ''} · 이륙시간 입력 시 자동 반영</span></div>`;
  h += panel('출발', ofp.dep, w.dep, ctx.etd, 'ETD');
  h += panel('도착', ofp.dest, w.dest, ctx.eta, 'ETA');
  const am = w.altnMin;
  const at = am != null ? ctx.eta + am * 60000 : ctx.eta;
  h += panel('목적지 교체', ofp.altn, w.altn, at, am != null ? `ETA+${am}분 도착` : 'ETA 기준');
  if (am == null) h += `<div class="warn">OFP에서 교체공항까지 비행시간(ALTN)을 찾지 못해 ETA 기준으로 표시했습니다.</div>`;
  if (w.extra.length) {
    h += `<details class="panel"><summary class="orig-lbl" style="cursor:pointer">그 외 공항 TAF (${w.extra.length}) — REFILE 공항 등</summary>`
      + w.extra.map(r => `<div class="grp">${esc(r.icao || '')} <span class="note">${esc(r.sec)}</span><span class="ln"></span></div>${tafBlock(r, ctx.eta)}`).join('') + `</details>`;
  }
  h += `<p class="note">OFP에 실린 TAF 기준입니다 (METAR 없음). 표시는 해당 시각에 유효한 변화 그룹 강조일 뿐 예보를 해석하지 않으므로 원문으로 판단하세요. 출발 전 최신 METAR/TAF·ATIS를 확인하세요. TEMPO·PROB 그룹은 그 시간대 중 일부에만 해당합니다.</p>`;
  return h;
}
