import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findManifests, stripBom } from '@shared/registry/build';

interface F { id: string; kind: 'live' | 'simulated'; label: { ko: string; en: string } }
const manifests = findManifests(join(process.cwd(), 'projects')).map(
  (f) => JSON.parse(stripBom(readFileSync(f, 'utf8'))) as { id: string; features: F[] },
);

describe('기능 라벨', () => {
  it('시뮬레이션 기능 라벨은 배지 문구(시뮬레이션 / simulation)로 끝나지 않는다', () => {
    const bad = manifests.flatMap((m) =>
      m.features
        .filter((f) => f.kind === 'simulated')
        .flatMap((f) => [
          /시뮬레이션\s*$/.test(f.label.ko) ? `${m.id}/${f.id} ko` : null,
          /simulat(ion|ed)\s*$/i.test(f.label.en) ? `${m.id}/${f.id} en` : null,
        ])
        .filter((x): x is string => x !== null),
    );
    expect(bad).toEqual([]);
  });
});
