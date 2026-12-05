# CLAUDE.md — OFP SUMMARY (저장소 이름: ofp)

이 파일은 Claude Code가 이 저장소에서 작업할 때마다 먼저 읽는 지침이다.
아래 내용은 claude.ai 프로젝트 "OFP 추출"에서 사용자와 정한 사항을 옮겨 적은 것이다.

## 프로젝트 목적
비행할 때 쓰는 OFP 안의 데이터를 뽑아서 비행 중에 편하게 쓰는 것이 목적이다. 예를 들면:
- NOTAM이 너무 많으므로 해당되는 것만 골라서 원문(raw)과 해석본으로 보여준다.
- OFP 요약 내용을 FMS에 입력하기 좋은 형태로 정리한다.

## 사용 환경 (중요)
- **주 사용 기기: 회사 EFB로 쓰는 iPad. 브라우저는 Safari와 Chrome을 모두 쓴다 (홈 화면 PWA 포함).**
- iPad의 Chrome도 Safari와 같은 WebKit 엔진이므로, 새 기능은 Safari와 Chrome(iPad) 양쪽에서 확인한다. Chrome 데스크톱 전용 API(File System Access API 등)는 쓰지 않는다.
- 저장 데이터(번역 파일, 설정, 이륙시간 입력값)는 브라우저·홈 화면 앱마다 따로 저장되어 서로 공유되지 않는다.
- 기내에서는 네트워크가 없을 수 있으므로 모든 기능은 **오프라인으로, 기기 안에서만** 동작해야 한다. 외부 서버나 API로 데이터를 보내지 않는다.
- 회사가 관리하는 기기라서 설치·저장소·파일 접근에 MDM 제한이 걸려 있을 수 있다. 새 기능을 만들 때는 iPad 브라우저 기본 기능(File input, localStorage/IndexedDB, Service Worker)만 쓰고, 별도 앱 설치나 프로필이 필요한 방식은 쓰지 않는다.
- 화면은 iPad 터치 조작 기준(손가락으로 누르기 좋은 버튼 크기, 가로/세로 모두)으로 만든다. 야간(적색) 모드를 지원한다.
- 회사 OFP 원본(PDF·txt)은 **저장소에 커밋하지 않는다** (`.gitignore`로 제외, 로컬에만 보관). 공개 저장소(GitHub Pages)이기 때문이다.

## 저장소와 배포
- 저장소: https://github.com/Airbusdriver/ofp (main 브랜치 루트)
- 웹 주소: https://airbusdriver.github.io/ofp/
- 현재 버전: v1.20.0 (2026-12-05, 정보줄 출발·도착·교체 공항 이름 한국어/영어) — v1.19.1 지도에서 NOTAM 누르면 해석·원문 전체 표시, v1.19.0 지도 탭(배경 레이어는 mapdata/ 별도 파일), v1.18.0 NOTAM 그룹 모두 접기/모두 펼치기, v1.17.1 정보줄 3줄 재배치 + 등록부호, v1.17.0 NOTAM 그룹 머리 접기/펼치기, v1.16.1 FPL EET 읽기 수정, v1.16.0 출발·도착·교체 탭 ETD/ETA/교체공항 ETA 고정 칩, v1.14.1 탭 줄 순서 OFP(위)→NOTAM(아래), v1.14.0 FIR 칩 이동·개수 뱃지·상단 고정·맨 위로 버튼, v1.13.1 INIT 순항고도 FPL 15항 기준 / 이전 v1.12.1 (2026-11-20) — 탭을 NOTAM / OFP 두 줄로 정리 (v1.12.0 SR 탭, v1.11.3 아이콘 OFP, v1.11.2 앱 이름 "OFP SUMMARY", 저장소·주소는 v1.19.1 이후 ofp로 변경)
- 오프라인 주의: 주소는 반드시 끝에 / 를 붙인 https://airbusdriver.github.io/ofp/ 로 연다. / 없는 주소는 서비스워커 범위 밖이라 오프라인에서 열리지 않는다(GitHub 리디렉트가 온라인에서만 동작).
- **반영 방식(사용자 결정):** 앱 동작에 영향이 없는 변경(CLAUDE.md·README·.gitignore 등 문서·설정)은 PR 없이 main에 바로 올린다. 앱 코드(HTML·JS·sw.js 등)를 바꾸는 변경은 브랜치에서 PR을 열어 사용자 확인을 받은 뒤 합친다.
- **업데이트 규칙:** 파일을 수정하면 `sw.js`의 `VERSION` 값을 올려야 설치된 홈 화면 앱이 새 버전을 받는다. 새 파일은 `sw.js`의 `FILES`에도 추가한다.

## 사용자가 정한 원칙
- **추가 비용이 드는 API(AI) 번역은 쓰지 않는다** (v1.4.0에서 제거). 해석은 오프라인 전문 직역과, Claude 대화(구독)에서 만든 번역 파일을 함께 쓴다.
- **NOTAM 해석은 축약하지 않는다.**
- 파서에 특정 편명·노선 값을 하드코딩하지 않는다. 실제로는 사용자가 매번 새 OFP를 올린다. AAR541·AAR204는 검증용일 뿐이다.
- OFP에 없는 값은 추측해서 채우지 않는다 (빈칸 또는 "끝 잘림?" 같은 표시).
- FMS 관련 탭은 **FMS 초기 셋업 전용**이다. 로드시트 입력이나 재계산은 고려하지 않는다.

## 하는 일
OFP PDF(아시아나 Jeppesen Dataplan + NOTAM PACKAGE 1~3 형식)를 열면 FPL 항로, navlog 지점, 좌표 구역, FIR 진입시각(EET), 통과 고도, D) 운용시간으로 NOTAM을 관련 / 검토 / 제외로 나누고, 원문과 해석을 함께 보여준다. 처리는 모두 기기 안(iPad Safari·Chrome)에서 오프라인으로 한다.

### 탭 순서
경로·FIR / 출발·도착·교체 / REFILE·ERA / 제외됨 / 전체 / 지도 / 항로 대조 / MEL/CDL / WX / INIT / FUEL & LOAD / (EDTO) / (REFILE 연료) / SR
(EDTO·REFILE 탭은 해당 비행일 때만 보인다. SR 탭은 항상 맨 오른쪽)
- 화면 배치(v1.12.1, 줄 순서 v1.14.1): 탭을 두 줄로 나눈다 — **OFP 줄이 위**(항로 대조 ~ SR), **NOTAM 줄이 아래**(경로·FIR ~ 전체). 줄마다 칸 너비 균등, 탭 이름 아래에 숫자, 버튼 높이 50px(터치). 폭 640px 이하에서는 4열로 줄바꿈

## FIR 칩 · 출발·도착·교체 칩 (v1.14.0 ~ v1.16.1)
- **FIR 칩**(메인 정보줄 아래, 출발·도착·교체 탭 제외): FPL 18항 EET의 FIR + 패키지 `FIR:` 줄 첫 FIR(출발 FIR). 칩마다 FIR 진입시각과 NOTAM 개수 뱃지(관련+검토 = 경로·FIR 탭에 보이는 건수; 관련 있으면 초록, 검토만이면 노랑), 0건이면 흐리게
- 칩을 누르면 해당 FIR NOTAM 그룹으로 스크롤. 현재 탭에 없으면 경로·FIR 탭, 제외된 NOTAM만 있으면 제외됨 탭으로 이동, 전혀 없으면 이동하지 않는다. OFP 탭에서 눌러도 동작
- 본문 칩이 화면 위로 사라지면 한 줄짜리 고정 바(가로 스크롤)가 헤더 아래에 따라오고, 누른 칩이 가운데로 온다. 400px 이상 스크롤하면 오른쪽 아래 '맨 위로' 버튼. 인쇄 때는 고정 바·버튼 숨김
- **출발·도착·교체 탭**에서는 FIR 칩 대신 `ETD 출발공항` · `ETA 도착공항` · `ALTN ETA 교체공항` 칩을 헤더 아래에 고정(sticky)한다. 이륙시간 입력이 반영된다. ALTN ETA = ETA + OFP 연료표 `ALTN/xxxx` 비행시간(WX 탭과 같은 값, wx.js의 altnMin). 값이 없으면 `—`로 흐리게(추측하지 않음)
- **그룹 접기/펼치기(v1.17.0):** NOTAM 목록의 그룹 머리(FIR·공항)를 누르면 그 그룹 카드를 접고 펼친다(▾/▸, 높이 44px, 개수는 접어도 표시). 접은 상태는 탭마다 따로 기억하고(state.grpClosed, 키 `탭|그룹`) 새 OFP를 열면 초기화. 접힌 FIR을 FIR 칩으로 이동하면 자동으로 펼친다. 검색 중에는 전부 펼쳐 보이고 접기는 비활성, 인쇄할 때는 모두 펼친다(beforeprint/afterprint). Enter·Space로도 동작
- **모두 접기 / 모두 펼치기(v1.18.0):** NOTAM 탭 도구줄(해석/원문 버튼 오른쪽, 좁으면 아래줄 오른쪽)의 버튼. 현재 탭 목록의 그룹 전체를 state.grpClosed에 넣거나 뺀다(grpAll). 다른 탭엔 영향 없음, 누른 버튼 위치는 스크롤로 보정. 검색 중엔 두 버튼 비활성. OFP 탭에는 없음
- **EET 읽기 규칙(v1.16.1):** EET/ 항목에는 FIR 코드 외에 지점 이름(EMRON0200)·좌표(160E0252)·ADIZ0820 같은 항목이 섞인다. 다음 18항 키워드(SEL/ RMK/ …) 앞까지 전부 읽고, FIR 시간창에는 영문 4글자 코드만 쓴다(ADIZ는 제외). 지점·좌표 항목에서 읽기를 멈추면 뒤쪽 FIR이 빠진다

## 메인 정보줄 (v1.8.1 ~ v1.17.1)
- **v1.17.1 배치(3줄):** ① 편명 구간 [비행 종류] [등록부호 HLxxxx] / ② 날짜 · ETD · 이륙 [입력칸] · ETA · 비행시간 (시간 줄) / ③ ALTN · CFP PLAN · INITIAL 상승 (운항 정보 줄). 등록부호는 DISPATCH RELEASE의 "I HEREBY RELEASE THE FLIGHT …, HL7771, ETD"에서 읽고(mel.js의 reg), 없으면 표시하지 않는다
- 비행 종류: OFP 첫 장 `ATTN CAPT.  7771  REFILE` 줄의 끝 단어(EDTO, REFILE, 또는 둘 다). 없으면 표시하지 않는다.
- **CFP PLAN 번호를 표시한다** (`CFP PLAN 7445` 줄). 노선코드(R13/NR14)는 화면에서 빼고 INIT CPNY RTE와 회사 영향노선 판정에만 쓴다.
- 이륙 입력칸(UTC HHMM): 값을 넣으면 navlog 누적시간을 그 시각부터 적용해서 지점 ETO, FIR 시간, ETA, NOTAM 판정, EDTO/REFILE 탭 시각을 다시 계산한다. 비우면 OFP 계획 ETD를 쓴다. 같은 OFP를 다시 열면 입력값을 유지하고, 새 OFP를 열면 초기화한다. '계획으로' 버튼으로 되돌린다. 잘못된 값은 빨간 칸으로 표시하고 계산에 반영하지 않는다.

## EDTO / REFILE 탭
- **EDTO 비행:** EEP · ETP · EXP 좌표와 EDTO 교체공항을 뽑아 보여준다 (OZ204 OFP로 테스트).
- **EDTO가 아닌 REFILE 비행:** REFILE 데이터(결심점 연료 요약 등)를 보여준다. VFR 값은 **'VFR + ½ FINAL RES'(NAR 요구량)로 수정했다고 표시**한다. 근거: FOM 5장 (135), FLEET NOTICE.

## SR 탭 (v1.12.0, sr.js · sr-view.js) — 맨 오른쪽 탭
- 출처: OFP 본 navlog(첫 "DIST LATITUDE MC" ~ "ROUTE TO ALTN")의 SR(Shear Rate) 열. REFILE navlog는 제외
- navlog 각 기록 첫 줄의 값은 '이전 지점 → 해당 지점' 구간 값. 줄 끝에서부터 B/O·ZT·TAS·SR 순으로 읽는다(WIND/COMP에 "21020 000"처럼 공백이 들어갈 수 있음)
- **사용자 기준: SR 5 이상** 구간을 연속 구간으로 묶어 표시(구간 시작·끝 지점, 지점별 SR, 고도, 거리, ETO). 기준값은 sr.js의 SR_LIMIT
- 최대 SR 지점 표시(같은 값이면 모두). 상승·강하(..)는 값 없음. 전체 구간 SR 표는 접어서 제공
- ETO는 이륙시간 입력이 있으면 그 기준으로 다시 계산(ctx.eto)
- 탭 숫자: "n구간·최대값" (5 이상 구간이 없으면 "최대n")

## 지도 탭 (v1.19.0, map.js · map-view.js · mapdata/) — NOTAM 줄 맨 오른쪽
- 표시: OFP 항로(지점 사이는 대권), 지점·ETO, 출발·도착·교체 공항(NOTAM 개수), 본문에서 좌표가 읽힌 FIR/ENR NOTAM 도형(원·다각형·선). 색: 관련 빨강 / 검토 노랑 / 제외 회색(칩으로 켜고 끔). 리스트의 초록 관련 칩과 색이 다르다(지도 색은 index.html의 `--mp-rel`). 이륙시간 입력이 ETO·판정에 반영된다
- 조작: 핀치·드래그·휠·＋/－/항로 전체 보기·두 번 눌러 확대. 선 두께는 CSS 변수 `--ik`(=1/k)로 화면에서 일정. 도형을 누르면 아래 패널에 목록 카드와 같은 내용(요약·전문 해석·직역/번역 파일·메타·영문 디코딩·원문)이 열린다(v1.19.1, app.js의 cardBody 공용). 패널의 해석/원문/둘 다 버튼은 목록의 보기 설정(nf.view)과 같이 바뀐다. 누르면 패널이 보이도록 스크롤하고, "전체 탭에서 보기" 버튼도 있다
- 좌표가 없는 NOTAM은 그리지 않고 화면에 안내한다(경로·FIR 탭에서 확인). 참고용이며 항법에는 쓰지 않는다
- **배경 지도 데이터(mapdata/):** 해안선(land)·호수(lakes)·국경선(borders)·FIR 경계(fir)를 레이어마다 따로 파일로 둔다(0.01° 정수 델타 인코딩). `mapdata/manifest.js`가 {layer, file, minK, credit} 목록이고, 같은 layer에 파일이 여러 개면 확대할수록 정밀한 파일로 바뀐다(LOD). 목록이 비면 격자 위에 항로·NOTAM만 그린다
- 파일 만들기: `node tools/build-mapdata.mjs <land|lakes|borders|fir> <입력.geojson> <이름> [--minK=N] [--credit="출처"] [--tol=0.02]` → mapdata/<이름>.js와 manifest 갱신. **새 파일은 sw.js FILES에 추가하고 VERSION을 올린다.** 레이어 하나만 다시 만들어 교체할 수 있다
- 기기 밖으로 데이터를 보내지 않는다(온라인 배경 지도는 만들지 않기로 함). FIR 경계 데이터는 출처·라이선스를 확인하고 참고용으로 표시한다
- 검증(v1.19.0, 간이 OFP PDF·헤드리스 Chrome 1180×820): 탭이 NOTAM 줄에 보임, 항로·도형·공항 표시, ＋/－/전체 보기·이동·휠 확대, 탭 왕복 후 시야 유지, 이륙 0610 입력 시 ETO 라벨 변경·관련 4→3, 합성 GeoJSON으로 만든 land·borders 파일 로드, 콘솔 오류·외부 요청 없음. **실제 배경 데이터와 iPad Safari/Chrome 실기 확인은 아직**
- v1.19.1 확인(간이 OFP PDF): 도형 탭 → 해석·메타·디코딩·원문 표시, 원문 버튼 → 해석 숨김·원문만, 목록 탭 카드 정상, 콘솔 오류 없음

## 공항 이름 (v1.20.0, airnames.js · tools/airnames-list.mjs)
- 메인 정보줄 제목 아래에 `출발 / 도착 / 교체` 3줄로 `ICAO 한국어 도시명+공항명 / ENGLISH CITY+AIRPORT`(한국어 먼저)를 표시한다. 교체 공항은 `ofp.altn`
- 출처: PA 책자(기장 방송 가이드 Rev.33) 5.1 국제·5.2 국내 공항 공식명칭. 책자 코드는 IATA 3글자라서 ICAO↔IATA 연결표를 airnames.js에 직접 만들었다(행: `ICAO|IATA|한국어 도시|한국어 공항|EN 도시|EN 공항|b/x`). 책자 규칙대로 공항명에 도시명이 들어 있으면 공항명만 쓴다
- **src=x(책자 외)** 공항은 사용자 지시로 일반 지식으로 채웠다(예: EDFH, KONT). 화면에 `책자 외` 칩을 붙여 구분한다. 이름표에 없는 공항은 ICAO만 두고 "이름표에 없는 공항"으로 표시한다(추측하지 않음)
- 국내 공항은 책자 표기(예: `서울 인천 국제공항 / INCHEON INTERNATIONAL AIRPORT`)를 그대로 쓴다
- 새 공항을 넣으려면 airnames.js ROWS에 한 줄 추가. 검증 목록은 `node tools/airnames-list.mjs > airnames-check.md` (ICAO·IATA·한영 이름·좌표표 일치 표)
- core.js AIRPORTS(좌표표)의 `KHNL`은 호놀룰루의 올바른 ICAO(PHNL)가 아니다 — 지도 좌표에 영향. 이름표는 PHNL 기준

## 항로 대조 탭 (v1.5.x, route.js · route-view.js)
- 비교 대상: OFP 상단 company route 문자열(`RKSI..NOPIK Y697 … DEBH2B EDDF` 형식) ↔ ATS FPL 15항
- 지점 이름과 각 지점으로 들어오는 항로(또는 DCT)를 LCS로 정렬해서 비교한다. 출발·SID·STAR·목적지는 따로 비교한다.
- 좌표 표기 통일: 39N160E = N39E160 = navlog ARINC 약식(39E60, 40N70은 navlog 위경도로 변환)
- 절차명 ARINC 6자 약식(DEBH2B ↔ DEBHI2B)은 "일치(약식 표기)"로 처리한다.
- **사용자 규칙:** step climb/descent 때문에 FPL에 지점이 추가돼도 같은 항로 안(W28 KEVOB W28)이면 일치로 표시한다. navlog에서 앞뒤 지점 사이에 있는지 확인하고, 없으면 "확인"으로 표시한다.
- 미터 고도(S/M)는 회사 China/Mongolia METER/FEET CONVERSION TABLE 기준으로 미터와 FL·ft를 함께 쓴다.
- 속도·고도 변경점 표: navlog에서 그 지점 뒤 처음 도달하는 순항 FL과 비교한다(±1은 ≈).
- OFP 안에 있는 ATS FPL 사본끼리 15항이 다르면 경고한다.
- 항로 DB가 없어서 항로 안쪽 경유 지점은 검증하지 않는다.

## MEL/CDL 탭 (v1.8.0, mel.js · mel-view.js) — INIT 탭 왼쪽
- 출처: DISPATCH RELEASE INFORMATION 페이지의 "n. MEL / CDL ITEMS"부터 다음 번호 머리("4. FUEL BURN ADJUSTMENT") 앞까지
- 항목 형식 `- MEL 21-59-01A : 설명` / `- CDL 27-21 : 설명` → 구분, 번호, OFP 원문, ATA 장 이름(참고용 표)
- 등록부호: "I HEREBY RELEASE THE FLIGHT …, HL7771, ETD …" 줄
- 디스패치 노트 중 MEL/CDL 문장(예: CHECKED ABOVE MEL (NO RESTRICTION ON FLIGHT PLANNING))도 함께 보여준다.
- OFP가 설명을 약 40자에서 잘라 출력하므로, 설명이 36자 이상이거나 따옴표·괄호 짝이 맞지 않으면 "끝 잘림?"으로 표시한다. 잘린 문구는 추측해서 채우지 않는다.
- 항목이 없거나 NIL이면 "MEL / CDL 항목 없음 (NIL)", 머리 자체가 없으면 경고한다. 탭 숫자 = 항목 수

## WX 탭 (v1.15.0, wx.js · wx-view.js) — MEL/CDL과 INIT 사이
- 출처: OFP "WEATHER BRIEFING"의 DEPARTURE / ARRIVAL / ALTERNATE WEATHER 아래 TAF (ENROUTE는 제외). OFP에는 METAR가 없어 TAF만 보여준다(METAR/SPECI가 있으면 파서가 읽도록 해 둠)
- 공항: 머리의 출발·도착·ALTN/xxxx ICAO로 찾는다. 그 외 공항(REFILE 공항 등)은 접힌 "그 외 공항 TAF"에 둔다
- 맨 위에 ETD·ETA(이륙시간 입력 반영, ctx.etd/ctx.eta). 출발은 ETD, 도착은 ETA, 교체공항은 ETA + ALTN 비행시간(머리 연료표 "ALTN/xxxx 연료 HH.MM", 없으면 ETA 기준+경고) 시각 기준으로 TAF 변화 그룹(BECMG/TEMPO/PROB/FM)에서 그 시각에 유효한 줄을 강조하고 ±60분 이내 줄은 표시한다. 예보 내용은 해석하지 않고 원문 그대로 둔다
- 기준 시각이 TAF 유효기간 밖이면 경고. 완료된 BECMG·FM은 상태가 이어지므로 흐리게 하지 않는다
- 탭 숫자: ✓ / 확인(경고 있음) / ?

## INIT 탭 (v1.7.x, init.js · init-view.js) — FUEL & LOAD 탭 왼쪽
- A350 FMS ACTIVE/INIT 페이지 배치대로 표시한다.
- 값 출처:
  - FLT NBR = FLIGHT RELEASE 편명
  - FROM/TO = FLIGHT RELEASE
  - ALTN = ALTN/xxxx
  - **CPNY RTE = OFP 머리표 ROUTE 칸 노선코드 그대로** (사용자 확인: AAR204 = NR14, AAR541 = R13), 도시쌍도 함께 표시
  - CRZ FL = ATS FPL 15항 첫 순항 FL, 변경 지점 목록도 FPL 15항 기준(미터 고도 S/M은 환산표로 FL 변환). 15항이 없을 때만 navlog 사용
  - MODE = ECON
  - CI = SPEED SKD "CRZ- nn"
  - TRIP WIND · CRZ TEMP = 머리표 AVG WIND/TEMP (M039/M56 → HD039, −56°C; P는 TL)
- TROPO: OFP에 값이 없으므로 ISA 기본값 36090 FT(점선 칸). OFP에 TROPO 값이 생기면 그 값을 쓴다.
- ALTN RTE: 빈칸, 옆에 OFP "ROUTE TO ALTN" 경로를 표시한다.

## FUEL & LOAD 탭 (v1.6.x, fuel.js · fuel-view.js)
- 용도(사용자 결정): FMS 초기 셋업 전용. 로드시트 입력·재계산 없음(v1.6.1에서 제거). OFP 계획값만 표시한다.
- 파싱 대상: OFP CFP 머리(FLIGHT RELEASE ~ DIST LATITUDE)의 연료표(TRIP · RESERVE · ALTN/xxxx · FINAL RES · n PCT CONT · REFILE RES · RQD TAKEOFF · DISC · TANKERING · PLN TAKEOFF · TAXI · RAMP OUT · FOD)와 무게 열(ZFW · MZFW · TOW · MTOW · LDW · MLDW · TOF · TIF · PLD · SOW · PLAN AGTOW)
- 단위: 헤더 UNIT 값(100LBS/100KGS) 그대로 쓰고, 화면에는 ÷10 (예: 1935 → 193.5 = ×1000 LB)
- 값 출처(사용자 확정):
  - ZFW = OFP ZFW · BLOCK = RAMP OUT · TAXI · TRIP(연료/시간)
  - RTE RSV = n PCT CONT 값 (%는 TRIP 대비 자동 계산)
  - ALTN = ALTN/xxxx · FINAL = FINAL RES · CI = SPEED SKD "CRZ- nn"
  - TOW = ZFW + BLOCK − TAXI · LW = TOW − TRIP
  - MIN FUEL AT DEST = ALTN + FINAL
  - EXTRA = BLOCK − TAXI − TRIP − RSV − ALTN − FINAL (= DISC + TANKERING)
- **EFOB 규칙:** EFOB DEST = OFP FOD, EFOB ALTN = FOD − ALTN FUEL. 계산값 BLOCK − TAXI − TRIP과 다르면 검증표에 ✗
- **PAX NBR 규칙:** DISPATCH RELEASE INFORMATION > PAX/CARGO RESERVATION의 "PASSENGERS: FIRST a/x BUSINESS b/y ECONOMY c/z"에서 a+b+c (예: 0+27+283)
- ZFWCG는 OFP에 없으므로 빈칸
- OFP 합계 검증(RESERVE · RQD · PLN TAKEOFF · RAMP · FOD · EFOB DEST · TOF · TOW · LDW · ZFW · EXTRA)과 무게 제한 여유(MZFW · MTOW · PLAN AGTOW · MLDW)를 보여준다.
- 참고 정보: REFILE 결심점 필요/계획 연료, CCF(DISC 포함), DISC 사유, PERF FACTOR, PAX NBR 계산식, PAYLOAD, 노선 TRIP 통계
- n PCT CONT 값이 REFILE 기준일 때(예: AAR541의 5 PCT CONT 0.9 = REFILE TEGRI→EDDF 기준, TRIP의 0.5%) 화면에 설명을 표시한다.

## NOTAM 해석 구성
1. 요약 (한국어 한 줄, 규칙 기반) — interp.js
2. 전문 해석 — 설정에서 방식 선택: 번역 파일 우선(없으면 직역, 기본) / 번역 파일 + 직역 함께 / 직역만
   - 전문 직역: literal.js, 오프라인, 축약 없음 (어순은 영어식)
   - 번역 파일: Claude 대화(구독)에서 만든 자연스러운 전문 번역 JSON을 불러와 기기에 저장 — trfile.js
3. 영문 디코딩 (ICAO Doc 8400·FAA 약어 풀어쓰기) — decode.js. 조종사가 흔히 쓰는 약어(DME, ILS, SID 등)는 그대로 둔다.

## 번역 파일 만드는 절차
1. 사용자가 OFP PDF를 주면 `node tools/export.mjs <OFP.pdf> to-translate.json` 실행 (앱과 같은 판정, 제외·ERA 항목 제외)
2. 각 항목을 축약 없이 자연스러운 한국어로 전문 번역해 `ko`에 채운다. 식별부호·주파수·좌표·FL·시각은 원문 그대로 둔다.
3. 형식: `{"format":"notam-ko-v1","flight","dep","dest","date","items":[{"loc","id","h","ko"}]}`
   파일명은 영문 (예: `AAR541_RKSI-EDDF_20261102_ko.json`). **번역 파일도 OFP 내용을 담으므로 커밋하지 않는다.**
4. 사용자는 iPad 앱에서 PDF와 함께 선택하거나 설정 → 번역 파일 불러오기. 해시(h)가 같으면 정확히 연결된다.

## 기본 설정
판정 폭 25NM · 시간 여유 통과 전 30분 / 후 120분 · 고도 여유 2000ft · 화면 모드 자동/라이트/다크/야간(적색). 이륙시간은 메인 정보줄에서 입력한다.

## 파일 구성
- `index.html` · `app.js` · `core.js`(파싱·경로 매칭)
- `route.js` / `route-view.js` (항로 대조)
- `mel.js` / `mel-view.js` (MEL/CDL)
- `init.js` / `init-view.js` (INIT)
- `fuel.js` / `fuel-view.js` (FUEL & LOAD)
- `edto.js` / `edto-view.js` · `refile.js` / `refile-view.js`
- `sr.js` / `sr-view.js` (SR)
- `map.js` / `map-view.js` (지도) · `mapdata/` (배경 레이어 파일) · `tools/build-mapdata.mjs`
- `airnames.js`(공항 이름표) · `tools/airnames-list.mjs`(검증 목록)
- `interp.js`(요약) · `literal.js`(전문 직역) · `decode.js`(영문 디코딩) · `trfile.js`(번역 파일)
- `tools/export.mjs`
- `pdf.min.mjs` / `pdf.worker.min.mjs` (pdf.js)
- `sw.js` · manifest · 아이콘

## 검증 방법
- 검증용 OFP는 로컬 폴더에만 둔다 (커밋하지 않음). pdftotext 추출본과 앱(pdf.js)의 줄 구성이 다를 수 있으므로 앱 검증은 원본 PDF로 한다.
- 수정 후에는 헤드리스 Chrome으로 PDF를 열고 모든 탭을 오가며 오류가 없는지 확인한다.

### 검증 기록 (기대값)
- AAR541 RKSI→EDDF 02NOV26 (96쪽, NOTAM 243건): FIR NOTAM 85건 중 관련 8 / 검토 26 / 제외 51. v1.1.0 최적화 후 결과 동일, 판정 계산 약 310ms → 55ms.
- v1.4.0 번역 파일 불러오기: 샘플 번역 파일(경로·FIR 34건) 34건 모두 해시 일치.
- v1.5.0 항로 대조: AAR541(30지점, step 지점 KEVOB·FKG·NEBIT·ASPAT, STAR DEBH2B/DEBHI2B 약식) 일치. AAR204 RKSI→KLAX(17지점, OTR7·좌표 지점, LESBU step) 일치. 인위적으로 만든 불일치는 모두 검출.
- v1.6.x FUEL & LOAD (AAR541): ZFW 395.8 · BLOCK 193.5 · TAXI 1.2 · TRIP 176.1/13:04 · RSV 0.9 · ALTN EDFH 5.0/00:19 · FINAL 5.1/00:30 · PAX 310 · CI 40 · TOW 588.1 · LW 412.0 · EFOB DEST 16.2(FOD) / ALTN 11.2 · MIN DEST 10.1 · EXTRA 5.2. OFP 합계 11항목 모두 일치.
- v1.7.x INIT:
  - AAR541: AAR541 · RKSI/EDDF/EDFH · R13 · FL320(→321→361→381→380→400) · CI 40 · HD039 · −56°C · 36090
  - AAR204 RKSI→KLAX 14NOV26: AAR204 · RKSI/KLAX/KONT · NR14 · FL330(→350→370→390, FPL N0500F330 일치) · CI 40 · TL104(P104) · −55°C · 36090 · ALTN 경로 KLAX..LAX J96 PDZ..KONT
- v1.8.0 MEL/CDL:
  - AAR541: MEL 3건 21-59-01A · 30-81-01A · 50-20-01A (3건 모두 끝 잘림), 노트 CHECKED ABOVE MEL, HL7771
  - AAR204: CDL 2건 27-21(잘림) · 27-23, 노트 CHECKED ABOVE CDL, HL8360
- v1.12.0 SR (원본 PDF로 검증, pdftotext 독립 추출과 SR 5 이상 값 일치):
  - AAR541: 154구간, 최대 SR 7 AGAVO→IKEKA. 5 이상 3구간 — AGAVO→IKEKA(7) · SEBLI→HCH(WEH 6 · FZ 6 · TEKAM 5 · HCH 5) · PIGAL→TIRBA(5). 이륙 0610 입력 시 IKEKA ETO 0640Z
  - AAR204: 58구간, 최대 SR 7 (TATAM · BEKEN · ADNAP · 40E80 · ETP2 · 39N60). 5 이상 6구간 — LESBU→BUSKO · IGOBI→TATAM · SDE→BEKEN · OATIS→EMRON · 40E70→40E80 · 40N70→39N60
  - 이륙시간 입력칸이 NOTAM 이외 탭(항로 대조~SR)에서 동작하지 않던 문제 수정 (v1.12.0)
- v1.15.0 WX (AAR511 RKSI→LEBL 04DEC, ALTN LEMD): ETD 0300Z · ETA 1709Z. 출발 RKSI BECMG 0402/0404 강조, 도착 LEBL·교체 LEMD는 기본 문구 외 모두 완료(TEMPO·PROB 흐림). 그 외 LIRF·LIPZ
- v1.18.0 모두 접기/펼치기 (AAR204 가로 1180·세로 820): 경로·FIR 5그룹 모두 접기→카드 0장, 펼치기→6·9·13·3·13건, 탭별 독립, 검색(GPS) 중 비활성→해제 시 복귀, 공항 탭 동작, INIT 탭엔 버튼 없음, 콘솔 오류 없음
- v1.17.0 그룹 접기 (AAR204 경로·FIR 5그룹 6·9·13·3·13건): 접은 그룹 카드 0장, 머리 위치 변화 0px, 탭 왕복 후 유지, 접힌 RJJJ를 FIR 칩으로 이동하면 펼침, 검색(GPS) 중 전체 펼침 후 복귀, 공항 탭(RKSI 6 · KLAX 43 · KONT 22) 동작
- v1.16.1 FIR 칩 (AAR204 RKSI→KLAX 14NOV26, 원본 64쪽 PDF): 칩 5개 RKRR 1230Z · RJJJ 1309Z · KZAK 1549Z · KZOA 2109Z · KZLA 2148Z (패키지 `FIR:` 줄과 일치, EET RJJJ0039·KZAK0319·KZOA0839·KZLA0918과 일치). 경로·FIR 탭 44 = 6+9+13+3+13. 수정 전에는 RKRR·RJJJ 두 개뿐이었음
- v1.16.0 출발·도착·교체 칩 (AAR204): ETD RKSI 1230Z · ETA KLAX 2220Z · ALTN ETA KONT 2242Z(ALTN/KONT 00.22). AAR541 기본 ETA 1529Z → ALTN ETA EDFH 1548Z, 이륙 0610 입력 시 ETD 0610 · ETA 1914Z · ALTN ETA 1933Z
- v1.11.0 이륙시간 입력 (AAR541): 기본 ETA 1529Z. 이륙 0610 입력 시 ETA 1914Z · RKRR 0610Z · ZSHA 0634Z…, FIR NOTAM 관련 8→6. 잘못된 값(2575)은 빨간 칸, 계산 미반영.

## 앞으로 할 것
- PERF(T.O PERF) 입력용 요약 화면

## 하지 않기로 한 것
- 부기장이 만든 FMS 셋업용 HTML 페이지는 가져오지 않는다. FMS 입력은 이 앱의 INIT 탭과 FUEL & LOAD 탭을 보고 한다 (사용자 결정, 2026-11-20).
