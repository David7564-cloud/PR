import { execSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { preview } from 'vite';
import { pngMetadataChunks } from '@security/scanner/image-meta';
import type { RegistryFile } from '@shared/registry/aggregate';
import { stripPngMetadata } from './lib/png-clean';
import { plannedShots } from './lib/shots';

// 프로덕션 빌드(dist)를 vite preview 로 띄워 대표 화면을 캡처하고, PNG 메타데이터를 지워 screenshots/ 에 쓴다.
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// URL 은 템플릿 문자열로 만들지 않는다(스캐너 infra-url 규칙이 `${...}` 가 든 URL 을 해석하지 못해 실패로 본다).
const PORT = 4174;
const BASE = 'http://localhost:4174';
const outDir = join(root, 'screenshots');

if (!process.argv.includes('--no-build')) execSync('npm run build', { cwd: root, stdio: 'inherit' });
const registry = JSON.parse(readFileSync(join(root, 'apps', 'portfolio', 'src', 'generated', 'registry.json'), 'utf8')) as RegistryFile;
if (registry.mode !== 'production') {
  console.error('[screenshots] production 레지스트리가 아닙니다. npm run build 로 다시 만드세요.');
  process.exit(1);
}
const shots = plannedShots(registry);

const server = await preview({ configFile: join(root, 'vite.config.ts'), preview: { port: PORT, strictPort: true, open: false } });
const browser = await chromium.launch();
const external: string[] = [];
let ok = false;
try {
  mkdirSync(outDir, { recursive: true });
  for (const f of readdirSync(outDir)) if (f.endsWith('.png')) rmSync(join(outDir, f));
  for (const shot of shots) {
    const context = await browser.newContext({
      viewport: shot.mobile ? { width: 375, height: 812 } : { width: 1440, height: shot.height ?? 900 },
      deviceScaleFactor: shot.mobile ? 2 : 1,
      isMobile: shot.mobile,
      hasTouch: shot.mobile,
      colorScheme: shot.theme,
      reducedMotion: 'reduce',
      locale: shot.lang === 'ko' ? 'ko-KR' : 'en-US',
    });
    await context.addInitScript(
      ([theme, lang]) => {
        localStorage.setItem('dp:theme', theme);
        localStorage.setItem('dp:lang', lang);
      },
      [shot.theme, shot.lang] as [string, string],
    );
    context.on('request', (req) => {
      const u = req.url();
      if (!u.startsWith(BASE) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u);
    });
    const page = await context.newPage();
    await page.goto(`${BASE}/#${shot.path}`);
    await page.waitForLoadState('networkidle');
    await page.waitForFunction(() => document.querySelectorAll('.skeleton').length === 0, undefined, { timeout: 15_000 });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await page.waitForTimeout(300);
    const png = stripPngMetadata(await page.screenshot());
    if (pngMetadataChunks(png).length > 0) throw new Error(`메타데이터가 남았습니다: ${shot.file}`);
    writeFileSync(join(outDir, shot.file), png);
    console.log(`[screenshots] ${shot.file}`);
    await context.close();
  }
  if (external.length > 0) throw new Error(`외부 요청 ${external.length}건`);
  ok = true;
} finally {
  await browser.close();
  await new Promise<void>((resolve) => server.httpServer.close(() => resolve()));
  if (!ok) process.exitCode = 1;
}
console.log(`[screenshots] ${ok ? 'OK' : 'FAIL'} — ${shots.length}장`);
