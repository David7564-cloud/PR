import type { RegistryFile } from '@shared/registry/aggregate';

export type Theme = 'dark' | 'light';
export type Lang = 'ko' | 'en';
export interface Shot { file: string; path: string; theme: Theme; lang: Lang; mobile: boolean; height?: number }

/** README 대표 화면 목록(모든 메뉴가 아님). 파일 이름은 README 링크와 맞춰 두고 주소만 새 경로를 쓴다. */
const PAGES: [string, string][] = [
  ['home', '/'],
  ['career', '/career'],
  ['projects', '/projects'],
  ['impact', '/impact'],
  ['ai-automation', '/ai-technology/automation'],
  ['case-studies', '/case-studies'],
];
/** 대표 이미지의 시드. 같은 시드 → 같은 화면. */
export const SHOT_SEED = 42;
/** 필터 바가 있어 기본 900px 에는 KPI·첫 차트가 들어오지 않는 화면의 데스크톱 세로 높이. 칸 폭으로 그린 전체 폭 추이 차트는 범례가 영어 화면에서 1397px, 데이터 표 줄까지 1416px 에 끝난다(2026-12-06 실측). */
export const TALL_SHOT_HEIGHT = 1440;
/** 더 큰 세로 높이로 찍는 데모 화면. 출시 캘린더는 왼쪽 보기와 카드 패널이 화면 높이 안에서 따로 스크롤해 높이가 클수록 더 많이 보인다. */
const TALL_SHOTS: readonly string[] = ['demo-revenue-analytics', 'demo-launch-calendar'];

/** 페이지마다 다크·한국어 + 라이트·영어, 그리고 홈 모바일(다크·한국어). */
export function plannedShots(file: RegistryFile): Shot[] {
  const demos: [string, string][] = file.entries
    .filter((e) => e.type === 'live-demo' && e.route)
    .map((e) => [`demo-${e.id}`, `${e.route}?seed=${SHOT_SEED}`]);
  const shots: Shot[] = [];
  for (const [name, path] of [...PAGES, ...demos]) {
    const height = TALL_SHOTS.includes(name) ? { height: TALL_SHOT_HEIGHT } : {};
    shots.push({ file: `${name}-dark-ko.png`, path, theme: 'dark', lang: 'ko', mobile: false, ...height });
    shots.push({ file: `${name}-light-en.png`, path, theme: 'light', lang: 'en', mobile: false, ...height });
  }
  shots.push({ file: 'home-dark-ko-mobile.png', path: '/', theme: 'dark', lang: 'ko', mobile: true });
  return shots;
}
