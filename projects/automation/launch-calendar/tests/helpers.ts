import type { Card } from '../domain';

export const NOW = new Date('2026-07-01T09:00:00.000Z');
export const noSleep = async (): Promise<void> => {};
export const FAST_API = { latencyMs: [0, 0] as [number, number], sleep: noSleep, errorRate: 0 };
export const FAST_LLM = { latencyMs: [0, 0] as [number, number], sleep: noSleep };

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

export function makeCard(over: Partial<Card> = {}): Card {
  return {
    id: 'card-001',
    kind: 'release',
    title: 'Project Tide 01',
    aliases: [],
    productId: 'pid-1001',
    link: '',
    partner: 'Studio Iris-01',
    country: 'KR',
    owner: 'Demo Manager A',
    genre: 'Game',
    grade: 'b',
    ageRating: 'all',
    date: '2026-07-05',
    earlyDate: '',
    source: 'manual',
    collab: 'review',
    statusSince: '2026-06-25',
    supports: [],
    note: '',
    custom: {},
    updatedAt: '2026-06-30T09:00:00.000Z',
    ...over,
  };
}
