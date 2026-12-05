// mapdata/manifest.js — 지도 배경 파일 목록 (tools/build-mapdata.mjs가 만든다)
// layer: land(해안선·땅) | lakes(호수) | borders(국경선) | fir(FIR 경계)
// minK: 화면에서 경도 1°가 이 픽셀 수 이상일 때 이 파일을 쓴다. 같은 layer에 파일이 여러 개면 확대할수록 정밀한 것으로 바뀐다
// 목록이 비어 있으면 지도 탭은 격자 위에 항로와 NOTAM만 그린다
export default [];
