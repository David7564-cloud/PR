// 첫 페인트 전에 저장된 테마·언어를 <html> 에 적용한다(테마 깜빡임 방지).
// CSP script-src 'self' 를 지키려고 인라인이 아닌 별도 classic 스크립트로 내보낸다.
// 저장값이 없으면 다크로 시작한다(사용자 결정: 기본 다크, OS 색 설정은 보지 않는다). 기본값은 저장하지 않는다.
(function () {
  var d = document.documentElement;
  var t = null;
  var l = null;
  try {
    t = localStorage.getItem('dp:theme');
    l = localStorage.getItem('dp:lang');
  } catch (e) {
    /* 저장소 접근 불가 환경은 기본값 유지 */
  }
  d.setAttribute('data-theme', t === 'light' || t === 'dark' ? t : 'dark');
  if (l === 'ko' || l === 'en') d.lang = l;
})();
