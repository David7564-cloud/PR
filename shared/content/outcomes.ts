import type { Localized } from '@shared/registry/schema';
export const outcomeNote: Localized = {ko:'실제 업무 성과는 본인 제공 수치입니다. 측정 기간과 원자료는 비공개이며 독립 검증되지 않았습니다. 공개 데모의 테스트 결과와는 별개입니다.',en:'Self-reported workplace figures, separate from public-demo tests. Measurement periods and original records are not public or independently verified.'};
export const outcomes = [
{id:'revenue-analytics',title:{ko:'매출 분석 자동화',en:'Revenue analysis automation'},value:'95%',detail:{ko:'일평균 60분 → 3분 (57분 절감)',en:'60 → 3 min/day (57 min saved)'},before:60,after:3},
{id:'launch-calendar',title:{ko:'출시 캘린더',en:'Release schedule'},value:'96.7%',detail:{ko:'일평균 30분 → 1분 (29분 절감)',en:'30 → 1 min/day (29 min saved)'},before:30,after:1},
{id:'market-watch',title:{ko:'정기 시장 리포트 생성 성공률',en:'Scheduled market report generation success'},value:'100%',detail:{ko:'기존 수동 확인 일평균 30분 · 측정 기간 및 실행 건수 미제공',en:'Previously 30 min/day manually; period and run count not provided'}},
{id:'adoption',title:{ko:'업무 개선 및 활용',en:'Work improvements and adoption'},value:'8 / 20',detail:{ko:'업무 개선 도구 8개 · 실제 활용 인원 20명',en:'8 work improvement tools · 20 actual users'}},
{id:'partner-outreach',title:{ko:'파트너 후보 발굴',en:'Partner discovery'},value:'60+',detail:{ko:'기존 후보 탐색 일평균 60분 이상 · 개선 후 시간과 후보 확보 건수 미확인',en:'Previously 60+ min/day; new time and qualified lead count not provided'}}
];
export const combined: Localized = {ko:'매출 분석과 출시 일정 관리 합산: 일평균 90분 → 4분, 86분 절감 (95.6%). 다른 업무는 합산하지 않았습니다.',en:'Revenue analysis and release scheduling combined: 90 → 4 min/day, saving 86 min (95.6%). Other tasks are excluded.'};
