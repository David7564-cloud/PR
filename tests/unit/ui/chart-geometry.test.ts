import { describe, expect, it } from 'vitest';
import {
  arcMid, arcPath, areaPath, axisMax, bandX, donutSlices, heatLevel, linePath, nearestIndex, plotBox, pointX, shareOf, sliceAt, yScale,
} from '@shared/components/charts/geometry';

const BOX = plotBox(600, 240);

describe('그림 영역과 x 좌표', () => {
  it('plotBox 는 바깥 여백(위 12, 오른쪽 48, 아래 30, 왼쪽 52)을 뺀다', () => {
    expect(BOX).toEqual({ left: 52, top: 12, width: 500, height: 198 });
    expect(plotBox(40, 20)).toEqual({ left: 52, top: 12, width: 0, height: 0 });
  });
  it('bandX 는 칸 가운데, pointX 는 양 끝을 잇는다', () => {
    expect(bandX(0, 4, BOX)).toBe(114.5);
    expect(bandX(3, 4, BOX)).toBe(489.5);
    expect([pointX(0, 3, BOX), pointX(1, 3, BOX), pointX(2, 3, BOX)]).toEqual([52, 302, 552]);
    expect(pointX(0, 1, BOX)).toBe(302);
  });
  it('nearestIndex 는 포인터 x 에서 가장 가까운 칸·점, 밖이면 끝으로 붙인다', () => {
    expect(nearestIndex(120, 4, BOX, 'band')).toBe(0);
    expect(nearestIndex(480, 4, BOX, 'band')).toBe(3);
    expect(nearestIndex(10, 4, BOX, 'band')).toBe(0);
    expect(nearestIndex(290, 3, BOX, 'point')).toBe(1);
    expect(nearestIndex(999, 3, BOX, 'point')).toBe(2);
    expect(nearestIndex(100, 0, BOX, 'point')).toBe(-1);
  });
});

describe('y 축', () => {
  it('axisMax 는 유한한 값만 보고 1·2·5·10 단위로 올린다', () => {
    expect(axisMax([3, 45, Number.NaN])).toBe(50);
    expect(axisMax([])).toBe(1);
    expect(axisMax([-5, 0])).toBe(1);
  });
  it('yScale 은 0 을 아래 끝, max 를 위 끝에 두고 음수는 0 으로 그린다', () => {
    const y = yScale(50, BOX);
    expect(y(0)).toBe(210);
    expect(y(50)).toBe(12);
    expect(y(-3)).toBe(210);
    expect(y(30)).toBeCloseTo(91.2, 6);
  });
});

describe('경로', () => {
  it('linePath 는 빈 값(null·NaN)에서 선을 끊는다', () => {
    expect(linePath([1, null, 3, 4], (i) => i * 10, (v) => v)).toBe('M0.0 1.0 M20.0 3.0 L30.0 4.0');
    expect(linePath([Number.NaN, 2], (i) => i, (v) => v)).toBe('M1.0 2.0');
    expect(linePath([], (i) => i, (v) => v)).toBe('');
  });
  it('areaPath 는 위 선을 따라가고 아래 선을 거꾸로 돌아와 닫는다', () => {
    expect(areaPath([1, 2], [0, 0], (i) => i * 10, (v) => v)).toBe('M0.0 1.0 L10.0 2.0 L10.0 0.0 L0.0 0.0 Z');
  });
  it('shareOf 는 합계 0 이면 모두 0', () => {
    expect(shareOf([1, 3])).toEqual([0.25, 0.75]);
    expect(shareOf([0, 0])).toEqual([0, 0]);
  });
});

describe('도넛', () => {
  it('donutSlices 는 12시에서 시계 방향으로 비중만큼 각을 나눈다', () => {
    const s = donutSlices([1, 1, 2]);
    expect(s.map((x) => [x.start, x.end])).toEqual([
      [0, Math.PI / 2],
      [Math.PI / 2, Math.PI],
      [Math.PI, 2 * Math.PI],
    ]);
    expect(donutSlices([0, 0]).every((x) => x.start === 0 && x.end === 0)).toBe(true);
  });
  it('arcPath 는 바깥 호 → 안쪽 호로 닫고, 거의 한 바퀴면 반 바퀴 두 개로 나눈다', () => {
    expect(arcPath(100, 100, 50, 30, 0, Math.PI / 2)).toBe('M100.00 50.00 A50 50 0 0 1 150.00 100.00 L130.00 100.00 A30 30 0 0 0 100.00 70.00 Z');
    const full = arcPath(100, 100, 50, 30, 0, 2 * Math.PI);
    expect(full.split('Z').filter((p) => p.trim() !== '')).toHaveLength(2);
  });
  it('arcMid 와 sliceAt', () => {
    const m = arcMid(100, 100, 40, 0, Math.PI / 2);
    expect(m.x).toBeCloseTo(100 + 40 * Math.SQRT1_2, 6);
    expect(m.y).toBeCloseTo(100 - 40 * Math.SQRT1_2, 6);
    const s = donutSlices([1, 1, 2]);
    expect([sliceAt(0.1, s), sliceAt(2, s), sliceAt(4, s), sliceAt(7, s)]).toEqual([0, 1, 2, -1]);
  });
});

describe('열지도 단계', () => {
  it('0 은 0단계, 그 밖은 1~5단계', () => {
    expect([heatLevel(0, 10), heatLevel(1, 10), heatLevel(5, 10), heatLevel(9.9, 10), heatLevel(10, 10), heatLevel(3, 0)]).toEqual([0, 1, 3, 5, 5, 0]);
  });
});

describe('좌표 보호 장치', () => {
  const FLAT = { left: 10, top: 0, width: 0, height: 100 };
  it('폭이 0 이하면 nearestIndex 는 0, 항목이 없으면 bandX 는 왼쪽 값', () => {
    expect(nearestIndex(50, 4, FLAT, 'band')).toBe(0);
    expect(nearestIndex(50, 4, FLAT, 'point')).toBe(0);
    expect(bandX(0, 0, BOX)).toBe(BOX.left);
  });
});
