import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, sep } from 'node:path';
import { computeStats, isReady, selectEntries, type RegistryFile, type RegistryItem, type RegistryMode } from './aggregate';
import { parseManifest, PLACEHOLDER } from './schema';

const toPosix = (p: string) => p.split(sep).join('/');
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** 앞에 붙은 UTF-8 BOM(U+FEFF)을 떼어 낸다. */
export const stripBom = (text: string): string => (text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);

/** 탐색 중 문제(링크·읽기 실패)를 절대 경로와 함께 알린다. */
export type WalkErrorHandler = (absPath: string, message: string) => void;

/**
 * root 아래의 manifest.json 을 찾는다.
 * - 심볼릭 링크·junction 은 따라가지 않고 onError 로 알린다(루프·저장소 밖 탈출 방지).
 * - manifest.json 이 있는 폴더는 프로젝트 루트로 보고 더 내려가지 않는다(하위 public/manifest.json 등 무시).
 * - 숨김 폴더와 node_modules 는 건너뛴다. 파일시스템 오류는 던지지 않고 onError 로 알린다.
 */
export function findManifests(root: string, onError: WalkErrorHandler = () => {}): string[] {
  if (!existsSync(root)) return [];
  const out: string[] = [];
  const isLink = (abs: string): boolean => {
    if (!lstatSync(abs).isSymbolicLink()) return false;
    onError(abs, '심볼릭 링크는 허용되지 않음');
    return true;
  };
  const walk = (dir: string) => {
    let names: string[];
    try {
      names = readdirSync(dir, { withFileTypes: true })
        .map((d) => d.name)
        .sort();
    } catch (e) {
      onError(dir, `폴더 읽기 실패 (${message(e)})`);
      return;
    }
    if (names.includes('manifest.json')) {
      const abs = join(dir, 'manifest.json');
      try {
        if (!isLink(abs) && lstatSync(abs).isFile()) out.push(abs);
      } catch (e) {
        onError(abs, `확인 실패 (${message(e)})`);
      }
      return;
    }
    for (const name of names) {
      if (name === 'node_modules' || name.startsWith('.')) continue;
      const abs = join(dir, name);
      try {
        if (isLink(abs)) continue;
        if (lstatSync(abs).isDirectory()) walk(abs);
      } catch (e) {
        onError(abs, `확인 실패 (${message(e)})`);
      }
    }
  };
  try {
    if (isLink(root)) return [];
  } catch (e) {
    onError(root, `확인 실패 (${message(e)})`);
    return [];
  }
  walk(root);
  return out.sort();
}

export interface BuildOptions {
  roots: string[];
  mode: RegistryMode;
  cwd: string;
  /** production 이어도 게이트 미완 항목을 남길 root 목록(E2E 레지스트리 전용). roots 에 있는 문자열과 같아야 한다. */
  includePendingRoots?: string[];
}
export interface BuildResult { file: RegistryFile; errors: string[] }

/** cwd 기준 POSIX 상대 경로. cwd 밖(.. 또는 다른 드라이브의 절대 경로)이면 null. */
function relInside(cwd: string, abs: string): string | null {
  const r = relative(cwd, abs);
  if (isAbsolute(r) || r === '..' || r.startsWith(`..${sep}`)) return null;
  return toPosix(r);
}

const PLACEHOLDER_TEXTS: readonly string[] = [PLACEHOLDER.ko, PLACEHOLDER.en];

export function buildRegistry(opts: BuildOptions): BuildResult {
  const errors: string[] = [];
  const items: RegistryItem[] = [];
  const firstFile = new Map<string, string>();
  const label = (abs: string) => relInside(opts.cwd, abs) ?? toPosix(abs);
  for (const root of opts.roots) {
    const includePending = opts.includePendingRoots?.includes(root) === true;
    const files = findManifests(root, (abs, msg) => errors.push(`${label(abs)}: ${msg}`));
    for (const file of files) {
      const rel = relInside(opts.cwd, file);
      const sourceDir = relInside(opts.cwd, dirname(file));
      if (rel === null || sourceDir === null) {
        errors.push(`${toPosix(file)}: cwd 밖 경로는 허용되지 않음`);
        continue;
      }
      let json: unknown;
      try {
        json = JSON.parse(stripBom(readFileSync(file, 'utf8')));
      } catch (e) {
        errors.push(`${rel}: JSON 파싱 실패 (${message(e)})`);
        continue;
      }
      const r = parseManifest(json);
      if (!r.ok) {
        errors.push(...r.errors.map((e) => `${rel}: ${e}`));
        continue;
      }
      const first = firstFile.get(r.manifest.id);
      if (first !== undefined) {
        errors.push(`${rel}: id 중복 "${r.manifest.id}" (${first} 와 충돌)`);
        continue;
      }
      firstFile.set(r.manifest.id, rel);
      // 공개 빌드에 실릴 항목(ready)에 스캐폴드 자리표시자가 남아 있으면 막는다. 준비 안 된 항목은 어차피 제외된다.
      if (opts.mode === 'production' && isReady(r.manifest)) {
        const serialized = JSON.stringify(r.manifest);
        if (PLACEHOLDER_TEXTS.some((p) => serialized.includes(p))) {
          errors.push(`${rel}: 작성되지 않은 자리표시자 ${PLACEHOLDER_TEXTS.map((p) => `"${p}"`).join('/')} 가 남아 있음`);
          continue;
        }
      }
      // 공개 대상(ready)은 모드와 상관없이 개편 필드(업무 영역·상태·스토리)를 갖춰야 한다.
      if (isReady(r.manifest)) {
        const missing = (['focusAreas', 'status', 'story'] as const).filter((k) => r.manifest[k] === undefined);
        if (missing.length > 0) {
          errors.push(`${rel}: 공개 대상은 focusAreas·status·story 가 필요함(없음: ${missing.join(', ')})`);
          continue;
        }
      }
      items.push({ manifest: r.manifest, sourceDir, includePending });
    }
  }
  const entries = selectEntries(items, opts.mode);
  return { file: { mode: opts.mode, entries, stats: computeStats(entries) }, errors };
}
