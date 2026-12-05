import { defineConfig, devices } from '@playwright/test';

const BASE = 'http://localhost:4173';

export default defineConfig({
  testDir: 'tests/e2e',
  // build:e2e 가 fixture 프로젝트를 넣어 만든 레지스트리를 끝난 뒤 production 레지스트리로 되돌린다.
  globalTeardown: './tests/e2e/global-teardown.ts',
  fullyParallel: true,
  // 기본값(코어 수의 절반)은 이 개발 PC에서 8개라 호스트가 멈칫해 페이지 생성에만 24초가 걸리는 일이 있었다(시간 초과 실패).
  // 4 에서도 다른 작업이 많은 호스트에서는 미리보기 서버 첫 응답·긴 흐름 테스트가 가끔 30초를 넘어 3 으로 줄였다(2026-12-01).
  workers: process.env.CI ? 2 : 3,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: BASE, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { browserName: 'chromium', viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
  webServer: {
    command: 'npm run build:e2e && npm run preview:e2e',
    url: BASE,
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
