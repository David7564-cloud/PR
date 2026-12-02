import type { RegistryFile } from '@shared/registry/aggregate';

export type Theme = 'dark' | 'light';
export type Lang = 'ko' | 'en';
export interface Shot { file: string; path: string; theme: Theme; lang: Lang; mobile: boolean }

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

/** 페이지마다 다크·한국어 + 라이트·영어, 그리고 홈 모바일(다크·한국어). */
export function plannedShots(file: RegistryFile): Shot[] {
  const demos: [string, string][] = file.entries
    .filter((e) => e.type === 'live-demo' && e.route)
    .map((e) => [`demo-${e.id}`, `${e.route}?seed=${SHOT_SEED}`]);
  const shots: Shot[] = [];
  for (const [name, path] of [...PAGES, ...demos]) {
    shots.push({ file: `${name}-dark-ko.png`, path, theme: 'dark', lang: 'ko', mobile: false });
    shots.push({ file: `${name}-light-en.png`, path, theme: 'light', lang: 'en', mobile: false });
  }
  shots.push({ file: 'home-dark-ko-mobile.png', path: '/', theme: 'dark', lang: 'ko', mobile: true });
  return shots;
}
