import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { calculateRoi } from '@shared/engine/roi';
import { ROI_PRESETS } from '@shared/engine/roi-presets';
import { findManifests } from '@shared/registry/build';

const demoIds = findManifests(join(process.cwd(), 'projects'))
  .map((f) => JSON.parse(readFileSync(f, 'utf8')) as { id: string; type: string })
  .filter((m) => m.type === 'live-demo')
  .map((m) => m.id);

describe('ROI 데모별 프리셋', () => {
  it('모든 라이브 데모에 프리셋이 있고, 없는 데모의 프리셋은 없다', () => {
    expect(Object.keys(ROI_PRESETS).sort()).toEqual([...demoIds].sort());
  });
  it('모든 프리셋은 계산 가능하고 자동화 후가 더 빠르며, 비용은 0(지어내지 않음)이라 ROI 는 산출 불가', () => {
    for (const [id, p] of Object.entries(ROI_PRESETS)) {
      const r = calculateRoi(p);
      expect(r.ok, id).toBe(true);
      if (!r.ok) continue;
      expect(r.result.savedHours, id).toBeGreaterThan(0);
      expect([p.buildCost, p.apiMonthly, p.infraMonthly, p.maintenanceMonthly], id).toEqual([0, 0, 0, 0]);
      expect(r.result.year1Roi, id).toEqual({ ok: false, reason: 'no-cost' });
    }
  });
});
