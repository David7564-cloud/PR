import { describe, expect, it } from 'vitest';
import { previousRange, recentMonths, runningTotal, yearOverlay } from '../compare';
import { row } from './helpers';

describe('previousRange·runningTotal', () => {
  it('같은 길이의 바로 앞 기간', () => {
    expect(previousRange({ from: '2026-06-01', to: '2026-06-07' })).toEqual({ from: '2026-05-25', to: '2026-05-31' });
    expect(previousRange({ from: '2026-03-01', to: '2026-03-01' })).toEqual({ from: '2026-02-28', to: '2026-02-28' });
  });
  it('누적 합은 null 을 건너뛰고 null 로 둔다', () => {
    expect(runningTotal([1, 2, null, 3])).toEqual([1, 3, null, 6]);
  });
});

describe('recentMonths', () => {
  it('기준일 달과 앞 두 달, 31칸, 그 달에 없는 날과 기준일 뒤는 null', () => {
    const rows = [row('2026-04-30', 'ttl-001', 'ch-dom', 5), row('2026-03-01', 'ttl-001', 'ch-dom', 7), row('2026-03-03', 'ttl-001', 'ch-dom', 3), row('2026-05-02', 'ttl-001', 'ch-dom', 9), row('2026-05-03', 'ttl-001', 'ch-dom', 100)];
    const [may, apr, mar] = recentMonths(rows, '2026-05-02');
    expect([may.key, apr.key, mar.key]).toEqual(['2026-05', '2026-04', '2026-03']);
    expect(may.daily.slice(0, 3)).toEqual([0, 9, null]);
    expect(may.cumulative.slice(0, 3)).toEqual([0, 9, null]);
    expect(apr.daily[29]).toBe(5);
    expect(apr.daily[30]).toBeNull();
    expect(mar.cumulative.slice(0, 3)).toEqual([7, 7, 10]);
    expect(mar.cumulative[30]).toBe(10);
    expect(may.daily).toHaveLength(31);
  });
});

describe('yearOverlay', () => {
  const rows = [row('2025-01-10', 'ttl-001', 'ch-dom', 100), row('2025-03-05', 'ttl-001', 'ch-dom', 50), row('2026-01-10', 'ttl-001', 'ch-dom', 150), row('2026-03-05', 'ttl-001', 'ch-dom', 60)];
  it('연도별 1~12월 선. 데이터 밖 달은 null, 기준일 뒤는 세지 않는다', () => {
    const y = yearOverlay(rows, '2024-12-01', '2026-03-04');
    expect(y.lines.map((l) => l.key)).toEqual(['2024', '2025', '2026']);
    expect(y.lines[0].values).toEqual([null, null, null, null, null, null, null, null, null, null, null, 0]);
    expect(y.lines[1].values.slice(0, 4)).toEqual([100, 0, 50, 0]);
    expect(y.lines[2].values).toEqual([150, 0, 0, null, null, null, null, null, null, null, null, null]);
  });
  it('전년 성장률: 올해 1월 1일~기준일 ÷ 작년 같은 구간. 작년 1월 1일이 데이터 전이면 null', () => {
    const y = yearOverlay(rows, '2024-12-01', '2026-03-04');
    expect(y.growth).toBe(0.5);
    expect(y.current).toEqual({ from: '2026-01-01', to: '2026-03-04' });
    expect(y.previous).toEqual({ from: '2025-01-01', to: '2025-03-04' });
    const late = yearOverlay(rows, '2025-02-01', '2026-03-04');
    expect(late.growth).toBeNull();
    expect(late.lines[0].values[0]).toBeNull();
  });
  it('2월 29일 기준이면 작년은 2월 28일까지', () => {
    expect(yearOverlay([], '2023-01-01', '2028-02-29').previous).toEqual({ from: '2027-01-01', to: '2027-02-28' });
  });
});

describe('엔진 규칙 고정(변이 시험에서 발견)', () => {
  it('성장률: 작년 1월 1일이 데이터 시작일과 같으면 null 이 아니다', () => {
    const rows = [row('2025-01-02', 'ttl-001', 'ch-dom', 5), row('2026-01-02', 'ttl-001', 'ch-dom', 10)];
    expect(yearOverlay(rows, '2025-01-01', '2026-03-01').growth).toBe(1);
  });
  it('기준일이 1일인 달은 그 달에 기준일 행이 있으므로 null 이 아니다', () => {
    const y = yearOverlay([row('2026-03-01', 'ttl-001', 'ch-dom', 5)], '2024-01-01', '2026-03-01');
    expect(y.lines[2].values[2]).toBe(5);
    expect(y.lines[2].values[3]).toBeNull();
  });
  it('데이터 시작일이 말일인 달은 그 달에 시작일 행이 있으므로 null 이 아니다', () => {
    const y = yearOverlay([row('2024-07-31', 'ttl-001', 'ch-dom', 5)], '2024-07-31', '2025-01-10');
    expect(y.lines[0].values[6]).toBe(5);
    expect(y.lines[0].values[5]).toBeNull();
  });
});
