// '../charts' 는 폴더가 아니라 shared/components/charts.tsx 파일로 풀린다(파일을 폴더보다 먼저 찾는다).
import { niceMax, tickIndexes } from '../charts';

/** 11px 축 글자 한 개의 대략 폭(px). 한글·한자 등 넓은 글자는 글자 크기만큼, 나머지(숫자·영문)는 0.6배. */
const charW = (ch: string): number => ((ch.codePointAt(0) ?? 0) >= 0x1100 ? 11 : 6.6);
/** 라벨 사이 최소 빈칸(px) */
const TICK_GAP = 12;

/**
 * 그림 폭(plotWidth, px)에 맞춰 x축 라벨을 솎는다. 이웃 라벨 가운데 사이가 가장 긴 라벨 폭 + 빈칸보다 좁아지지 않게
 * tickIndexes 의 최대 개수(8 이하)를 줄인다. 점 차트(point)는 끝 라벨을 오른쪽 정렬로 그리므로 라벨 폭의 1.5배를 띄운다.
 * 첫·끝 라벨은 항상 남는다(항목이 2개 이상이면 최소 2개).
 */
export function xTickIndexes(labels: readonly string[], plotWidth: number, kind: 'band' | 'point'): number[] {
  const n = labels.length;
  if (n <= 1) return tickIndexes(n);
  const labelW = Math.max(...labels.map((s) => Array.from(s).reduce((w, ch) => w + charW(ch), 0)));
  const need = (kind === 'point' ? labelW * 1.5 : labelW) + TICK_GAP;
  const unit = Math.max(0, plotWidth) / (kind === 'point' ? n - 1 : n);
  return tickIndexes(n, Math.max(1, Math.min(8, Math.floor((n * unit) / need))));
}

/** 차트 바깥 여백. 오른쪽은 두 번째 축 라벨 자리를 둔다. */
export const PAD = { top: 12, right: 48, bottom: 30, left: 52 } as const;
export interface Box { left: number; top: number; width: number; height: number }

export function plotBox(width: number, height: number): Box {
  return {
    left: PAD.left,
    top: PAD.top,
    width: Math.max(0, width - PAD.left - PAD.right),
    height: Math.max(0, height - PAD.top - PAD.bottom),
  };
}

/** n 칸 중 i 번째 칸의 가운데(막대). */
export const bandX = (i: number, n: number, box: Box): number => (n <= 0 ? box.left : box.left + (box.width / n) * (i + 0.5));

/** n 점 중 i 번째 점(선). 점이 하나면 가운데. */
export const pointX = (i: number, n: number, box: Box): number =>
  n <= 1 ? box.left + box.width / 2 : box.left + (box.width * i) / (n - 1);

/** 포인터 x 에서 가장 가까운 칸·점의 인덱스. 영역 밖이면 가까운 끝, 항목이 없으면 -1. */
export function nearestIndex(x: number, n: number, box: Box, kind: 'band' | 'point'): number {
  if (n <= 0) return -1;
  if (box.width <= 0) return 0;
  const raw = kind === 'band' ? Math.floor((x - box.left) / (box.width / n)) : n === 1 ? 0 : Math.round(((x - box.left) * (n - 1)) / box.width);
  return Math.min(n - 1, Math.max(0, raw));
}

/** 유한한 값의 최댓값을 1·2·5·10 × 10^n 으로 올린다. 0 이하뿐이면 1. */
export const axisMax = (values: readonly number[]): number => niceMax(Math.max(0, ...values.filter((v) => Number.isFinite(v))));

/** 0 → 아래 끝, max → 위 끝. 음수는 0 으로 그린다. */
export function yScale(max: number, box: Box): (v: number) => number {
  const bottom = box.top + box.height;
  return (v) => (max > 0 ? bottom - (Math.max(0, v) / max) * box.height : bottom);
}

const f1 = (v: number) => v.toFixed(1);
const f2 = (v: number) => v.toFixed(2);
const r2 = (v: number) => String(Number(v.toFixed(2)));

/** 선 경로. null·NaN 은 선을 끊는다. 좌표는 소수 한 자리. */
export function linePath(values: readonly (number | null)[], x: (i: number) => number, y: (v: number) => number): string {
  const parts: string[] = [];
  let pen = false;
  values.forEach((v, i) => {
    if (v === null || !Number.isFinite(v)) {
      pen = false;
      return;
    }
    parts.push(`${pen ? 'L' : 'M'}${f1(x(i))} ${f1(y(v))}`);
    pen = true;
  });
  return parts.join(' ');
}

/** 위 선(top)을 따라간 뒤 아래 선(bottom)을 거꾸로 돌아와 닫는 면. */
export function areaPath(top: readonly number[], bottom: readonly number[], x: (i: number) => number, y: (v: number) => number): string {
  const up = top.map((v, i) => `${i === 0 ? 'M' : 'L'}${f1(x(i))} ${f1(y(v))}`);
  const down = bottom.map((_, k) => {
    const i = bottom.length - 1 - k;
    return `L${f1(x(i))} ${f1(y(bottom[i]))}`;
  });
  return [...up, ...down, 'Z'].join(' ');
}

/** 합계 대비 비중. 합계가 0 이하면 모두 0. */
export function shareOf(values: readonly number[]): number[] {
  const total = values.reduce((s, v) => s + Math.max(0, v), 0);
  return values.map((v) => (total > 0 ? Math.max(0, v) / total : 0));
}

export interface ArcSlice { start: number; end: number }

/** 12시에서 시계 방향으로 비중만큼 나눈 각(라디안). */
export function donutSlices(values: readonly number[]): ArcSlice[] {
  let acc = 0;
  return shareOf(values).map((s) => {
    const start = acc;
    acc += s * 2 * Math.PI;
    return { start, end: acc };
  });
}

const at = (cx: number, cy: number, rad: number, a: number) => ({ x: cx + rad * Math.sin(a), y: cy - rad * Math.cos(a) });

/** 도넛 조각 경로: 바깥 호(r) → 안쪽 호(r0) → 닫기. 거의 한 바퀴면 반 바퀴 두 개로 나눠 그린다(시작점과 끝점이 같으면 호가 사라진다). */
export function arcPath(cx: number, cy: number, r: number, r0: number, a0: number, a1: number): string {
  if (a1 - a0 >= 2 * Math.PI - 1e-9) return `${arcPath(cx, cy, r, r0, a0, a0 + Math.PI)} ${arcPath(cx, cy, r, r0, a0 + Math.PI, a1)}`;
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const p0 = at(cx, cy, r, a0);
  const p1 = at(cx, cy, r, a1);
  const q1 = at(cx, cy, r0, a1);
  const q0 = at(cx, cy, r0, a0);
  return `M${f2(p0.x)} ${f2(p0.y)} A${r2(r)} ${r2(r)} 0 ${large} 1 ${f2(p1.x)} ${f2(p1.y)} L${f2(q1.x)} ${f2(q1.y)} A${r2(r0)} ${r2(r0)} 0 ${large} 0 ${f2(q0.x)} ${f2(q0.y)} Z`;
}

/** 조각 가운데 각의 반지름 rad 위치(툴팁 자리). */
export const arcMid = (cx: number, cy: number, rad: number, a0: number, a1: number) => at(cx, cy, rad, (a0 + a1) / 2);

/** 각 angle 을 담은 조각의 인덱스. 없으면 -1. */
export const sliceAt = (angle: number, slices: readonly ArcSlice[]): number => slices.findIndex((s) => angle >= s.start && angle < s.end);

/** 열지도 단계: 0 은 0단계, 나머지는 max 대비 1~5단계. */
export function heatLevel(v: number, max: number): number {
  if (!(max > 0) || !(v > 0)) return 0;
  return 1 + Math.min(4, Math.floor((v / max) * 5));
}
