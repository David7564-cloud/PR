import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { aliases } from './vite.config';

export default defineConfig({
  plugins: [react()],
  resolve: { alias: aliases },
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}', 'projects/**/tests/**/*.test.{ts,tsx}'],
    environment: 'node',
    setupFiles: ['tests/unit/setup.ts'],
    // 부하가 큰 실행(test.bat 이 빌드·E2E 와 이어 돌 때)에서 느린 jsdom 테스트가 시간 초과로 실패하지 않게 넉넉히 둔다.
    // Testing Library 의 기다림(asyncUtilTimeout 4초, setup.ts)보다 길어야 기다림 실패가 시간 초과보다 먼저 보인다.
    testTimeout: 10_000,
  },
});
