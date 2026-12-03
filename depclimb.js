// depclimb.js — 인천/김포 출발 국제선 순항고도 배정절차: 출항지점별 서울 APP INITIAL 상승고도
// 출처: 인천항공교통관제소 「인천/김포공항 국제선 순항고도 배정절차 개선」 정식운영 알림 (운영개시 2018.10.22 00:00 KST)
// 인천·대구 ACC 배정고도는 모두 "항공로상 가용고도".
export const SEOUL_DEP_AIRPORTS = ['RKSI', 'RKSS'];
export const SEOUL_INIT_CLIMB = [
  { fix: 'KARBU', fl: 230, awy: 'Y697 East / G597 East', area: '일본, 미주', since: '2017.9.25' },
  { fix: 'NOPIK', fl: 240, awy: 'Y697 West / G597 West', area: '중국, 유럽', since: '2017.9.25' },
  { fix: 'BINIL', fl: 240, awy: 'Y697 West / G597 West', area: '중국, 유럽', since: '2017.9.25' },
  { fix: 'OSPOT', fl: 250, awy: 'Y782 / A582', area: '남일본, 대양주', since: '2018.6.20' },
  { fix: 'BOPTA', fl: 260, awy: 'Y711', area: '남중국, 동남아', since: '2018.10.22' },
];
export const SEOUL_INIT_CLIMB_SRC = '인천항공교통관제소 순항고도 배정절차 (2018.10.22 시행)';

/** 출발이 인천/김포이고, 출발 직후(인천 FIR 안) 경로에 출항지점이 있으면 그 항목을 돌려준다. */
export function findInitClimb(ofp) {
  if (!ofp || !SEOUL_DEP_AIRPORTS.includes(ofp.dep)) return null;
  const depFir = ofp.wpts?.[0]?.fir || null;
  const early = [];
  for (const w of ofp.wpts || []) {
    if (w.fir && w.fir !== depFir) break; // 출발 FIR(인천)을 벗어나면 중단
    early.push(w.name);
    if (early.length >= 20) break;
  }
  if (!early.length) early.push(...(ofp.fplPoints || []).slice(0, 6));
  for (const name of early) {
    const hit = SEOUL_INIT_CLIMB.find(r => r.fix === name);
    if (hit) { const w = (ofp.wpts || []).find(x => x.name === name); return { ...hit, cum: w?.cum ?? null }; }
  }
  return null;
}
