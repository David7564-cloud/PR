import { defineConfig, normalizePath, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

// 저장소 루트를 실제 경로(드라이브 문자 대소문자 포함)로 한 번 고정한다. cwd 가 `d:` 처럼 소문자면
// import.meta.url 기반 경로와 realpath 된 모듈 id 가 갈려 같은 모듈이 두 번 번들되고 React context 가 쪼개진다.
// outDir 는 아직 없을 수 있으므로 각 경로를 realpath 하지 않고 루트에서 join 한다.
const ROOT = realpathSync.native(fileURLToPath(new URL('.', import.meta.url)));
const r = (p: string) => normalizePath(join(ROOT, p));

export const CSP =
  "default-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' data: blob:; " +
  "font-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'self'; form-action 'self'";

function cspPlugin(): Plugin {
  return {
    name: 'inject-csp',
    apply: 'build',
    transformIndexHtml() {
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' }];
    },
  };
}

export const THEME_INIT_FILE = 'theme-init.js';

/** 테마·언어 초기화 classic 스크립트를 빌드 산출물로 내보내고(개발 서버는 미들웨어로 제공) <head> 에 연결한다. */
function themeInitPlugin(): Plugin {
  const source = () => readFileSync(r(`./apps/portfolio/${THEME_INIT_FILE}`), 'utf8');
  return {
    name: 'theme-init',
    configureServer(server) {
      server.middlewares.use(`/${THEME_INIT_FILE}`, (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        res.end(source());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: THEME_INIT_FILE, source: source() });
    },
    transformIndexHtml() {
      return [{ tag: 'script', attrs: { src: `./${THEME_INIT_FILE}` }, injectTo: 'head-prepend' }];
    },
  };
}

export const aliases = {
  '@app': r('./apps/portfolio/src'),
  '@shared': r('./shared'),
  '@projects': r('./projects'),
  '@synthetic': r('./synthetic-data'),
  '@security': r('./security'),
};

export default defineConfig(({ mode }) => ({
  root: r('./apps/portfolio'),
  base: './',
  publicDir: false,
  plugins: [react(), themeInitPlugin(), cspPlugin()],
  resolve: { alias: aliases },
  build: {
    outDir: r(mode === 'e2e' ? './dist-e2e' : './dist'),
    emptyOutDir: true,
    sourcemap: false,
  },
  server: { port: 5173, strictPort: true, fs: { allow: [r('.')] } },
  preview: { port: 4173, strictPort: true },
}));
