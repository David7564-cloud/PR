import { GATE_KEYS } from './constants';
import type { Manifest } from './schema';

export type RegistryMode = 'production' | 'development';
export interface RegistryEntry extends Manifest { ready: boolean; sourceDir: string }
export interface StackCount { name: string; count: number }
export interface RegistryStats {
  projects: number;
  liveDemos: number;
  caseStudies: number;
  categories: number;
  features: number;
  liveFeatures: number;
  simulatedFeatures: number;
  automations: number;
  stack: StackCount[];
}
export interface RegistryFile { mode: RegistryMode; entries: RegistryEntry[]; stats: RegistryStats }

export function isReady(m: Manifest): boolean {
  return GATE_KEYS.filter((k) => k !== 'publishApproved').every((k) => m.gate[k]);
}

/** 레지스트리 입력 항목. includePending=true 면 production 에서도 게이트 미완 항목을 남긴다(E2E 전용). */
export interface RegistryItem { manifest: Manifest; sourceDir: string; includePending?: boolean }

export function selectEntries(items: RegistryItem[], mode: RegistryMode): RegistryEntry[] {
  return items
    .map(({ manifest, sourceDir, includePending }) => ({
      entry: { ...manifest, sourceDir, ready: isReady(manifest) },
      keep: mode === 'development' || includePending === true,
    }))
    .filter(({ entry, keep }) => keep || entry.ready)
    .map(({ entry }) => entry)
    .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

export function computeStats(entries: RegistryEntry[]): RegistryStats {
  const categories = new Set(entries.flatMap((e) => [e.category, ...e.secondaryCategories]));
  const stackMap = new Map<string, number>();
  for (const e of entries) for (const s of e.stack) stackMap.set(s, (stackMap.get(s) ?? 0) + 1);
  // 구현 기능·자동화 수는 라이브 데모만 센다. 사례 카드의 기능은 원래 업무의 설명이고(설계 단계 포함)
  // 이 포트폴리오에서 구현한 기능이 아니다.
  const demos = entries.filter((e) => e.type === 'live-demo');
  const features = demos.flatMap((e) => e.features);
  return {
    projects: entries.length,
    liveDemos: demos.length,
    caseStudies: entries.filter((e) => e.type === 'case-study').length,
    categories: categories.size,
    features: features.length,
    liveFeatures: features.filter((f) => f.kind === 'live').length,
    simulatedFeatures: features.filter((f) => f.kind === 'simulated').length,
    automations: demos.reduce((n, e) => n + e.automations.length, 0),
    stack: [...stackMap.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
  };
}

/**
 * 프로덕션 번들 안전장치: production 모드 빌드에 게이트 미완(ready=false) 항목이 들어 있으면 시작할 때 던진다.
 * (예: `npm run typecheck` 가 만든 development 레지스트리를 그대로 `vite build` 한 경우.) e2e·개발 모드는 통과.
 */
export function assertPublishable(file: RegistryFile, env: { prod: boolean; mode: string }): void {
  if (!env.prod || env.mode !== 'production') return;
  const pending = file.entries.filter((e) => !e.ready).map((e) => e.id);
  if (pending.length > 0) {
    throw new Error(`[registry] 프로덕션 빌드에 공개 준비가 안 된 항목이 있습니다: ${pending.join(', ')} (npm run build 로 다시 빌드)`);
  }
}
