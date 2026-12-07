const positive = (amounts: readonly number[]) => amounts.filter((a) => a > 0).sort((a, b) => b - a);
const sum = (xs: readonly number[]) => xs.reduce((s, x) => s + x, 0);

/** 허핀달-허쉬만 지수: 점유율(%)의 제곱합. 0~10000, 합계가 0 이면 0. */
export function hhi(amounts: readonly number[]): number {
  const total = sum(positive(amounts));
  if (total <= 0) return 0;
  return positive(amounts).reduce((s, a) => s + ((a / total) * 100) ** 2, 0);
}

/** 큰 순으로 더해 합계의 share(기본 80%) 이상이 되는 최소 개수. 합계가 0 이면 0. */
export function paretoCount(amounts: readonly number[], share = 0.8): number {
  const list = positive(amounts);
  const total = sum(list);
  if (total <= 0) return 0;
  let acc = 0;
  for (let i = 0; i < list.length; i++) {
    acc += list[i];
    if (acc >= share * total - 1e-9) return i + 1;
  }
  return list.length;
}

/** 상위 n 의 점유율(0~1). */
export function topShare(amounts: readonly number[], n: number): number {
  const list = positive(amounts);
  const total = sum(list);
  return total > 0 ? sum(list.slice(0, n)) / total : 0;
}

export interface Concentration { count: number; hhi: number; pareto: number; paretoRatio: number; top: { n: number; share: number }[] }

/** 금액 목록의 집중도. count = 금액이 있는 항목 수, paretoRatio = 파레토 개수 ÷ count. */
export function concentration(amounts: readonly number[], tops: readonly number[] = [1, 3, 5]): Concentration {
  const count = positive(amounts).length;
  const pareto = paretoCount(amounts);
  return { count, hhi: hhi(amounts), pareto, paretoRatio: count > 0 ? pareto / count : 0, top: tops.map((n) => ({ n, share: topShare(amounts, n) })) };
}
