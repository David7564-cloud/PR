import { describe, expect, it } from 'vitest';
import { launchWorld } from '@synthetic/launch-world';
import { initialState } from '../generator';
import {
  byGradeThenTitle, cardsByDay, chipCounts, chipMatches, CHIPS, dday, GROUPS, groupOf, LANES, lanesOf, lateLevel, needsEarly, ownerLaneCounts,
  panelSections, segmentOf, SEGMENTS, todoLanes,
} from '../rules';
import { makeCard } from './helpers';

const TODAY = '2026-06-30';

describe('segmentOf', () => {
  it('협업 안 함 → skip, 진행·완료 또는 직접 등록 → curated, 나머지 → auto', () => {
    expect(segmentOf(makeCard({ collab: 'none', source: 'manual' }))).toBe('skip');
    expect(segmentOf(makeCard({ collab: 'active', source: 'news' }))).toBe('curated');
    expect(segmentOf(makeCard({ collab: 'done', source: 'store' }))).toBe('curated');
    expect(segmentOf(makeCard({ collab: 'undecided', source: 'manual' }))).toBe('curated');
    expect(segmentOf(makeCard({ collab: 'review', source: 'meeting' }))).toBe('auto');
    expect(segmentOf(makeCard({ collab: 'undecided', source: 'store' }))).toBe('auto');
  });
});

describe('groupOf·needsEarly', () => {
  it('배정 순서: 날짜 미정 → 선공개 지원 요청 필요 → 등록 대기 → 공개 예정', () => {
    expect(groupOf(makeCard({ date: '', earlyDate: '', productId: '' }))).toBe('undated');
    expect(groupOf(makeCard({ earlyDate: '2026-07-01', supports: [], productId: '' }))).toBe('needs-early');
    expect(groupOf(makeCard({ earlyDate: '2026-07-01', supports: ['early-access'], productId: '' }))).toBe('pending-entry');
    expect(groupOf(makeCard({ productId: 'pid-1001' }))).toBe('upcoming');
    expect(groupOf(makeCard({ date: '2026-01-01' }))).toBe('upcoming');
  });
  it('날짜 미정이 선공개 지원 요청 필요보다 먼저', () => {
    expect(groupOf(makeCard({ date: '', earlyDate: '2026-07-01', supports: [], productId: '' }))).toBe('undated');
  });
  it('needsEarly: 선공개 시작일이 있고 선공개 지원 항목이 없을 때', () => {
    expect(needsEarly(makeCard({ earlyDate: '2026-07-01' }))).toBe(true);
    expect(needsEarly(makeCard({ earlyDate: '2026-07-01', supports: ['early-access'] }))).toBe(false);
    expect(needsEarly(makeCard({ earlyDate: '' }))).toBe(false);
  });
});

describe('dday·lateLevel', () => {
  it('D-day 는 오늘에서 공개 예정일까지 일수, 날짜 미정은 null', () => {
    expect(dday(makeCard({ date: '2026-07-05' }), TODAY)).toBe(5);
    expect(dday(makeCard({ date: '2026-06-27' }), TODAY)).toBe(-3);
    expect(dday(makeCard({ date: '' }), TODAY)).toBeNull();
  });
  it('지난 정도: 0(안 지남) · 1(1~7일) · 2(8~30일) · 3(30일 넘음)', () => {
    const at = (offsetDate: string) => lateLevel(makeCard({ date: offsetDate }), TODAY);
    expect(at('2026-06-30')).toBe(0);
    expect(at('2026-07-10')).toBe(0);
    expect(at('2026-06-29')).toBe(1);
    expect(at('2026-06-23')).toBe(1);
    expect(at('2026-06-22')).toBe(2);
    expect(at('2026-05-31')).toBe(2);
    expect(at('2026-05-30')).toBe(3);
    expect(at('')).toBe(0);
  });
});

describe('lanesOf', () => {
  it('열린 카드(완료·협업 안 함이 아님)만 할 일 레인에 들어간다', () => {
    const late = makeCard({ date: '2026-06-20', productId: '', earlyDate: '2026-06-10' });
    expect(lanesOf(late, TODAY)).toEqual(['support-needed', 'overdue', 'pending-entry']);
    expect(lanesOf({ ...late, collab: 'done' }, TODAY)).toEqual([]);
    expect(lanesOf({ ...late, collab: 'none' }, TODAY)).toEqual([]);
  });
  it('닫힌 카드는 날짜가 없어도 날짜 미정 레인에 없다', () => {
    expect(lanesOf(makeCard({ date: '', collab: 'done' }), TODAY)).toEqual([]);
    expect(lanesOf(makeCard({ date: '', collab: 'none' }), TODAY)).toEqual([]);
    expect(lanesOf(makeCard({ date: '', collab: 'review' }), TODAY)).toEqual(['undated']);
  });
  it('임박: 오늘~7일, 미판단, 날짜 미정', () => {
    expect(lanesOf(makeCard({ date: '2026-06-30' }), TODAY)).toEqual(['imminent']);
    expect(lanesOf(makeCard({ date: '2026-07-07' }), TODAY)).toEqual(['imminent']);
    expect(lanesOf(makeCard({ date: '2026-07-08' }), TODAY)).toEqual([]);
    expect(lanesOf(makeCard({ date: '', collab: 'undecided', statusSince: TODAY }), TODAY)).toEqual(['undecided', 'undated']);
  });
  it('정체: 미판단·검토 상태가 14일을 넘게 그대로', () => {
    expect(lanesOf(makeCard({ date: '2026-08-30', statusSince: '2026-06-16' }), TODAY)).toEqual([]);
    expect(lanesOf(makeCard({ date: '2026-08-30', statusSince: '2026-06-15' }), TODAY)).toEqual(['stale']);
    expect(lanesOf(makeCard({ date: '2026-08-30', collab: 'active', statusSince: '2026-01-01' }), TODAY)).toEqual([]);
  });
});

describe('todoLanes·ownerLaneCounts', () => {
  it('레인별 카드(날짜 순)와 담당자별 건수, 담당 없음은 맨 뒤', () => {
    const cards = [
      makeCard({ id: 'card-001', owner: 'Demo Manager B', date: '2026-07-03' }),
      makeCard({ id: 'card-002', owner: 'Demo Manager A', date: '2026-07-01' }),
      makeCard({ id: 'card-003', owner: '', date: '2026-06-01' }),
      makeCard({ id: 'card-004', owner: 'Demo Manager A', date: '2026-09-01' }),
    ];
    const lanes = todoLanes(cards, TODAY);
    expect(Object.keys(lanes)).toEqual([...LANES]);
    expect(lanes.imminent.map((c) => c.id)).toEqual(['card-002', 'card-001']);
    expect(lanes.overdue.map((c) => c.id)).toEqual(['card-003']);
    const rows = ownerLaneCounts(cards, TODAY);
    expect(rows.map((r) => r.owner)).toEqual(['Demo Manager A', 'Demo Manager B', '']);
    expect(rows[0]).toMatchObject({ total: 1, counts: expect.objectContaining({ imminent: 1, overdue: 0 }) });
    expect(rows[2].counts.overdue).toBe(1);
  });
  it('담당별 total 은 레인 수가 아니라 할 일이 있는 카드 수', () => {
    const two = makeCard({ id: 'card-001', owner: 'Demo Manager A', date: '2026-06-20', productId: '' });
    expect(lanesOf(two, TODAY)).toEqual(['overdue', 'pending-entry']);
    expect(ownerLaneCounts([two], TODAY)[0]).toMatchObject({ owner: 'Demo Manager A', total: 1, counts: expect.objectContaining({ overdue: 1, 'pending-entry': 1 }) });
  });
});

describe('panelSections', () => {
  it('구간 3 × 묶음 4 를 정해진 순서로, 빈 묶음도 남긴다', () => {
    const cards = [makeCard({ id: 'card-001', collab: 'none' }), makeCard({ id: 'card-002', source: 'news', collab: 'undecided', date: '' })];
    const sections = panelSections(cards);
    expect(sections.map((s) => s.segment)).toEqual([...SEGMENTS]);
    expect(sections.every((s) => s.groups.map((g) => g.group).join() === GROUPS.join())).toBe(true);
    expect(sections[1]).toMatchObject({ segment: 'auto', total: 1 });
    expect(sections[1].groups.find((g) => g.group === 'undated')?.cards.map((c) => c.id)).toEqual(['card-002']);
    expect(sections[2].total).toBe(1);
    expect(sections[0].total).toBe(0);
  });
  it('묶음 안은 날짜 순', () => {
    const cards = [makeCard({ id: 'card-001', date: '2026-07-20' }), makeCard({ id: 'card-002', date: '2026-07-10' })];
    const upcoming = panelSections(cards)[0].groups.find((g) => g.group === 'upcoming');
    expect(upcoming?.cards.map((c) => c.id)).toEqual(['card-002', 'card-001']);
  });
});

describe('칩', () => {
  it('칩별 일치와 건수', () => {
    const cards = [
      makeCard({ id: 'card-001', collab: 'undecided', date: '2026-07-02' }),
      makeCard({ id: 'card-002', collab: 'active', date: '2026-06-01' }),
      makeCard({ id: 'card-003', collab: 'review', date: '' }),
      makeCard({ id: 'card-004', collab: 'done', date: '2026-06-01' }),
    ];
    expect(chipCounts(cards, TODAY)).toEqual({ all: 4, undecided: 1, imminent: 1, overdue: 1, undated: 1, active: 1 });
    expect(CHIPS.every((c) => typeof chipMatches(c, cards[0], TODAY) === 'boolean')).toBe(true);
  });
  it('날짜 미정 칩은 레인과 같게 열린 카드만 센다', () => {
    const done = makeCard({ id: 'card-001', collab: 'done', date: '' });
    expect(chipCounts([done], TODAY).undated).toBe(0);
    expect(chipMatches('undated', done, TODAY)).toBe(false);
    expect(chipCounts([makeCard({ id: 'card-002', collab: 'none', date: '' })], TODAY).undated).toBe(0);
  });
});

describe('cardsByDay·byGradeThenTitle', () => {
  it('날짜별로 등급 순(S 먼저, 등급 없음 맨 뒤), 같으면 이름 순', () => {
    const cards = [
      makeCard({ id: 'card-001', title: 'Project B 01', grade: '', date: '2026-06-10' }),
      makeCard({ id: 'card-002', title: 'Project C 01', grade: 'a', date: '2026-06-10' }),
      makeCard({ id: 'card-003', title: 'Project A 01', grade: 'a', date: '2026-06-10' }),
      makeCard({ id: 'card-004', title: 'Project D 01', grade: 's', date: '2026-07-10' }),
    ];
    const map = cardsByDay(cards, '2026-06');
    expect([...map.keys()]).toEqual(['2026-06-10']);
    expect(map.get('2026-06-10')!.map((c) => c.id)).toEqual(['card-003', 'card-002', 'card-001']);
    expect([...cards].sort(byGradeThenTitle)[0].id).toBe('card-004');
  });
  it('날짜 키는 날짜 순(넣은 순서와 상관없이)', () => {
    const cards = [makeCard({ id: 'card-001', date: '2026-06-20' }), makeCard({ id: 'card-002', date: '2026-06-10' })];
    expect([...cardsByDay(cards, '2026-06').keys()]).toEqual(['2026-06-10', '2026-06-20']);
  });
});

describe('분포 조건', () => {
  it('시드 1~20 처음 상태: 레인 7·구간 3·묶음 4 가 모두 1장 이상, 지남·임박·날짜 미정·미판단 카드가 있다', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const s = initialState(launchWorld(seed, 'normal'));
      const lanes = todoLanes(s.cards, s.today);
      for (const lane of LANES) expect(lanes[lane].length, `seed ${seed} ${lane}`).toBeGreaterThan(0);
      for (const sec of panelSections(s.cards)) {
        expect(sec.total, `seed ${seed} ${sec.segment}`).toBeGreaterThan(0);
      }
      const groups = new Set(s.cards.map(groupOf));
      for (const g of GROUPS) expect(groups.has(g), `seed ${seed} ${g}`).toBe(true);
      const counts = chipCounts(s.cards, s.today);
      expect(Math.min(counts.overdue, counts.imminent, counts.undated, counts.undecided)).toBeGreaterThan(0);
    }
  });
});
