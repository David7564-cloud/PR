import { describe, expect, it } from 'vitest';
import type { RegistryFile } from '@shared/registry/aggregate';
import { plannedShots } from '../../../scripts/lib/shots';

const fakeRegistry = (entries: { id: string; type: string; route?: string }[]) => ({ mode: 'production', entries, stats: {} }) as unknown as RegistryFile;

describe('plannedShots', () => {
  it('페이지 6개 + 라이브 데모마다 다크·한국어와 라이트·영어 한 장씩, 홈 모바일 한 장', () => {
    const shots = plannedShots(
      fakeRegistry([
        { id: 'a-demo', type: 'live-demo', route: '/demo/a-demo' },
        { id: 'b-case', type: 'case-study' },
      ]),
    );
    expect(shots).toHaveLength((6 + 1) * 2 + 1);
    expect(new Set(shots.map((s) => s.file)).size).toBe(shots.length);
    expect(shots.find((s) => s.file === 'demo-a-demo-dark-ko.png')).toMatchObject({ path: '/demo/a-demo?seed=42', theme: 'dark', lang: 'ko', mobile: false });
    expect(shots.find((s) => s.file === 'demo-a-demo-light-en.png')).toMatchObject({ theme: 'light', lang: 'en' });
    expect(shots.find((s) => s.file === 'home-dark-ko-mobile.png')).toMatchObject({ path: '/', mobile: true });
    expect(shots.some((s) => s.file.includes('b-case'))).toBe(false);
    expect(shots.find((s) => s.file === 'ai-automation-dark-ko.png')).toMatchObject({ path: '/ai-technology/automation' });
    expect(shots.some((s) => s.path === '/ai-automation')).toBe(false);
    expect(shots.find((s) => s.file === 'career-dark-ko.png')).toMatchObject({ path: '/career' });
    expect(shots.find((s) => s.file === 'impact-light-en.png')).toMatchObject({ path: '/impact' });
  });
  it('거래액 분석·출시 캘린더 데모의 데스크톱 샷만 더 큰 세로 높이를 갖는다', () => {
    const shots = plannedShots(
      fakeRegistry([
        { id: 'revenue-analytics', type: 'live-demo', route: '/demo/revenue-analytics' },
        { id: 'launch-calendar', type: 'live-demo', route: '/demo/launch-calendar' },
        { id: 'other-demo', type: 'live-demo', route: '/demo/other-demo' },
      ]),
    );
    for (const f of ['demo-revenue-analytics-dark-ko.png', 'demo-revenue-analytics-light-en.png', 'demo-launch-calendar-dark-ko.png', 'demo-launch-calendar-light-en.png']) {
      const h = shots.find((s) => s.file === f)?.height;
      expect(h, f).toBeGreaterThan(900);
    }
    expect(shots.filter((s) => s.height !== undefined)).toHaveLength(4);
  });
});
