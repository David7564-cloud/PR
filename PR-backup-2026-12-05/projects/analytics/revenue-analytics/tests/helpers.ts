import type { Catalog, FactRow } from '../domain';

export const NOW = new Date('2026-07-01T09:00:00.000Z');
export const noSleep = async (): Promise<void> => {};
/** 지연 0·무작위 오류 0. 시나리오 규칙(첫 조회 실패 등)만 결정적으로 적용된다. */
export const FAST_API = { latencyMs: [0, 0] as [number, number], sleep: noSleep, errorRate: 0 };
/**
 * 요청 하나를 붙잡을 수 있는 Mock API 지연. hold(n) 뒤 n 개 요청은 통과시키고 그다음 요청 하나만 open() 까지 기다린다.
 * (지연은 핸들러보다 먼저 일어나므로 붙잡힌 요청은 아직 저장소를 읽지 않은 상태다.)
 */
export function gatedSleep() {
  let pass = 0;
  let held = false;
  let armed = false;
  let release = () => {};
  const gate = { current: Promise.resolve() };
  return {
    sleep: async () => {
      if (!armed) return;
      if (pass > 0) {
        pass -= 1;
        return;
      }
      armed = false;
      held = true;
      await gate.current;
    },
    hold(passFirst = 0) {
      pass = passFirst;
      armed = true;
      held = false;
      gate.current = new Promise<void>((r) => (release = r));
    },
    isHeld: () => held,
    open: () => release(),
  };
}

export const CSV_HEADER = 'date,content_id,channel_id,amount,units';

export function row(date: string, contentId: string, channelId: string, amount: number, units = 1): FactRow {
  return { date, contentId, channelId, amount, units };
}

/** 6월 from~to 일의 날짜 목록(테스트 데이터용). */
export function june(from: number, to: number): string[] {
  return Array.from({ length: to - from + 1 }, (_, i) => `2026-06-${String(from + i).padStart(2, '0')}`);
}

export const CATALOG: Catalog = {
  channels: [
    { id: 'mkt-1', name: 'Orbit Channel (Demo)', isHome: true },
    { id: 'mkt-2', name: 'Vela Hub (Demo)', isHome: false },
  ],
  contents: [
    { id: 'ttl-001', name: 'Project Tide 01', partner: 'Studio Iris-01', type: 'Game', releaseDate: '2026-04-01' },
    { id: 'ttl-002', name: 'Project Ember 02', partner: 'Studio Rook-02', type: 'Music', releaseDate: '2026-06-10' },
  ],
  campaigns: [{ id: 'cmp-001', contentId: 'ttl-001', channelId: 'mkt-1', kind: 'coupon', start: '2026-06-11', end: '2026-06-15' }],
  dataStart: '2026-04-02',
  today: '2026-06-30',
};
