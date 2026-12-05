export interface SimClock {
  now: () => Date;
  iso: () => string;
  advance: (ms: number) => void;
  sleep: (ms: number) => Promise<void>;
}

/**
 * 가상 시계. 실제로 기다리지 않고 시각만 앞으로 옮긴다.
 * JobRunner 의 now·sleep 에 넣으면 시도 시간과 재시도 간격이 실제 대기 없이 기록된다.
 */
export function createSimClock(startIso: string): SimClock {
  let t = Date.parse(startIso);
  if (!Number.isFinite(t)) throw new RangeError(`잘못된 시각: ${startIso}`);
  const move = (ms: number) => {
    if (!(Number.isFinite(ms) && ms >= 0)) throw new RangeError(`시간은 0 이상이어야 합니다: ${ms}`);
    t += ms;
  };
  return {
    now: () => new Date(t),
    iso: () => new Date(t).toISOString(),
    advance: move,
    sleep: async (ms) => move(ms),
  };
}
