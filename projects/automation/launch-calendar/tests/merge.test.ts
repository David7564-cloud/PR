import { describe, expect, it } from 'vitest';
import { launchWorld } from '@synthetic/launch-world';
import { nameKey } from '../domain';
import { extractSchedule } from '../extract';
import { cardFromCandidate, findMatch, mergeCandidate, sourceTag, type Candidate } from '../merge';
import { makeCard } from './helpers';

const cand = (over: Partial<Candidate> = {}): Candidate => ({
  kind: 'release',
  title: 'Project Nova 01',
  partner: 'Studio Gale-02',
  date: '2026-08-01',
  productId: '',
  link: '',
  source: 'news',
  feedDate: '2026-06-20',
  ...over,
});

describe('findMatch', () => {
  const cards = [
    makeCard({ id: 'card-003', title: 'Project Nova 01', productId: 'pid-2000', link: '' }),
    makeCard({ id: 'card-002', title: 'Project Other 02', productId: 'pid-1000', link: 'vstore/project-other-02' }),
    makeCard({ id: 'card-001', title: 'Project Alias 03', aliases: ['Project Code 09'], productId: '', link: '' }),
  ];
  it('링크 → 상품 ID → 이름 순서', () => {
    expect(findMatch(cand({ link: 'vstore/project-other-02', productId: 'pid-2000' }), cards)).toEqual({ cardId: 'card-002', title: 'Project Other 02', by: 'link' });
    expect(findMatch(cand({ productId: 'pid-2000' }), cards)).toEqual({ cardId: 'card-003', title: 'Project Nova 01', by: 'product-id' });
    expect(findMatch(cand({ productId: 'pid-9999' }), cards)).toEqual({ cardId: 'card-003', title: 'Project Nova 01', by: 'name' });
  });
  it('별칭으로도 찾고, 대소문자·공백은 무시한다', () => {
    expect(findMatch(cand({ title: ' project  code 09 ' }), cards)).toEqual({ cardId: 'card-001', title: 'Project Alias 03', by: 'name' });
  });
  it('카드 제목 쪽도 대소문자·공백을 정규화해 비교한다', () => {
    const spaced = [makeCard({ id: 'card-007', title: ' Project  NOVA   01 ' })];
    expect(findMatch(cand({ title: 'project nova 01' }), spaced)).toEqual({ cardId: 'card-007', title: ' Project  NOVA   01 ', by: 'name' });
  });
  it('없으면 null, 같은 기준에 여러 장이면 id 가 작은 카드', () => {
    expect(findMatch(cand({ title: 'Project None 07' }), cards)).toBeNull();
    const twins = [makeCard({ id: 'card-009', productId: 'pid-5000' }), makeCard({ id: 'card-004', productId: 'pid-5000' })];
    expect(findMatch(cand({ title: 'x', productId: 'pid-5000' }), twins)?.cardId).toBe('card-004');
  });
  it('같은 단계 안에서는 제목 일치가 별칭 일치보다 먼저(id 가 더 작은 별칭 카드가 있어도)', () => {
    const named = [makeCard({ id: 'card-005', title: 'Nova' }), makeCard({ id: 'card-001', title: 'Project Alias 03', aliases: ['nova'] })];
    expect(findMatch(cand({ title: 'Nova' }), named)).toEqual({ cardId: 'card-005', title: 'Nova', by: 'name' });
  });
  it('이름·별칭 단계는 후보 종류와 같은 종류 카드만 보고, 링크·상품 ID 단계는 종류와 상관없이 본다', () => {
    const mixed = [
      makeCard({ id: 'card-001', kind: 'release', title: 'Nova', productId: 'pid-2000', link: 'vstore/nova' }),
      makeCard({ id: 'card-002', kind: 'update', title: 'Project Other 02', aliases: ['Tide'], productId: 'pid-3000', link: '' }),
    ];
    expect(findMatch(cand({ kind: 'update', title: 'Nova' }), mixed)).toBeNull();
    expect(findMatch(cand({ kind: 'release', title: 'Tide' }), mixed)).toBeNull();
    expect(findMatch(cand({ kind: 'update', title: 'x', link: 'vstore/nova' }), mixed)).toEqual({ cardId: 'card-001', title: 'Nova', by: 'link' });
    expect(findMatch(cand({ kind: 'update', title: 'x', productId: 'pid-2000' }), mixed)).toEqual({ cardId: 'card-001', title: 'Nova', by: 'product-id' });
    expect(findMatch(cand({ kind: 'update', title: 'Nova', productId: 'pid-3000' }), mixed)).toEqual({ cardId: 'card-002', title: 'Project Other 02', by: 'product-id' });
    expect(findMatch(cand({ kind: 'release', title: 'Nova' }), mixed)).toEqual({ cardId: 'card-001', title: 'Nova', by: 'name' });
  });
  it('후보 종류가 비어 있으면(null) 이름·별칭 단계에서 종류를 거르지 않는다', () => {
    const mixed = [
      makeCard({ id: 'card-001', kind: 'release', title: 'Nova' }),
      makeCard({ id: 'card-002', kind: 'update', title: 'Project Other 02', aliases: ['Tide'] }),
    ];
    expect(findMatch(cand({ kind: null, title: 'Tide' }), mixed)).toEqual({ cardId: 'card-002', title: 'Project Other 02', by: 'name' });
    expect(findMatch(cand({ kind: null, title: 'nova' }), mixed)).toEqual({ cardId: 'card-001', title: 'Nova', by: 'name' });
    expect(findMatch(cand({ kind: null, title: 'Project Other 02' }), mixed)).toEqual({ cardId: 'card-002', title: 'Project Other 02', by: 'name' });
  });
  it('종류가 드러나지 않아 신규 출시로 뽑힌 소식도 링크로 업데이트 카드와 맞는다', () => {
    const cards = [
      makeCard({ id: 'card-001', kind: 'release', title: 'Project Tide 01', link: '' }),
      makeCard({ id: 'card-002', kind: 'update', title: 'Project Tide 01', link: 'vstore/x' }),
    ];
    expect(findMatch(cand({ kind: 'release', title: 'Project Nova 01', link: 'vstore/x' }), cards)).toEqual({ cardId: 'card-002', title: 'Project Tide 01', by: 'link' });
  });
});

/** 반각 ASCII 를 전각 글자로(공백은 전각 공백). */
const fullWidth = (s: string): string =>
  [...s].map((ch) => (ch === ' ' ? String.fromCharCode(0x3000) : ch >= '!' && ch <= '~' ? String.fromCharCode(ch.charCodeAt(0) + 0xfee0) : ch)).join('');
const STAR = String.fromCharCode(0x2605);
const TM = String.fromCharCode(0x2122);

describe('nameKey: 병합 이름 일치 키', () => {
  it('전각 글자·숫자, 꾸밈 기호·문장부호, 공백 차이를 무시한다', () => {
    const key = nameKey('Project Tide 01');
    expect(key).toBe('projecttide01');
    for (const s of [
      fullWidth('Project Tide 01'),
      `${STAR} Project Tide 01 ${STAR}`,
      `Project Tide${TM} 01`,
      'Project Tide-01',
      '[Project] Tide 01!',
      'ProjectTide 01',
      ' project\tTIDE  01 ',
      `Project${String.fromCharCode(0x3000)}Tide 01`,
    ]) {
      expect(nameKey(s), s).toBe(key);
    }
    for (const s of ['Project Tide 02', 'Project Tidal 01', 'Project Tide 011']) expect(nameKey(s), s).not.toBe(key);
    expect(nameKey(`${STAR}!? `)).toBe('');
  });
  it('findMatch: 전각·기호·띄어쓰기가 달라도 제목·별칭으로 찾는다', () => {
    const cards = [
      makeCard({ id: 'card-001', title: 'Project Tide 01', productId: '', link: '' }),
      makeCard({ id: 'card-002', title: 'Project Other 02', aliases: ['Project Code 09'], productId: '', link: '' }),
    ];
    expect(findMatch(cand({ title: fullWidth('Project Tide 01') }), cards)).toEqual({ cardId: 'card-001', title: 'Project Tide 01', by: 'name' });
    expect(findMatch(cand({ title: `${STAR}Project Code-09${STAR}` }), cards)).toEqual({ cardId: 'card-002', title: 'Project Other 02', by: 'name' });
    expect(findMatch(cand({ title: 'ProjectTide01' }), cards)?.cardId).toBe('card-001');
    expect(findMatch(cand({ title: `${STAR}${STAR}` }), cards)).toBeNull();
  });
  it('mergeCandidate: 표기만 다른 같은 이름은 별칭에 더하지 않는다', () => {
    const card = makeCard({ title: 'Project Nova 01' });
    expect(mergeCandidate(card, cand({ title: fullWidth('Project Nova 01') }), [card]).card.aliases).toEqual([]);
    expect(mergeCandidate(card, cand({ title: `${STAR} Project  Nova-01` }), [card]).card.aliases).toEqual([]);
  });
  it('가상 세계(시드 1~30): 서로 다른 이름(제목·별칭·소식 제목)은 키도 서로 다르다', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const w = launchWorld(seed, 'normal');
      const names = new Set(w.contents.flatMap((c) => [c.title, ...c.aliases]));
      for (const f of w.feed) {
        const r = extractSchedule(f.text);
        if (r.ok) names.add(r.title);
      }
      expect(names.size).toBeGreaterThan(40);
      expect(new Set([...names].map(nameKey)).size, String(seed)).toBe(names.size);
    }
  });
});

describe('mergeCandidate', () => {
  it('빈칸만 채우고 사람이 정한 값(협업 상태·날짜·담당)은 덮지 않는다', () => {
    const card = makeCard({ partner: '', date: '2026-07-20', productId: '', link: '', collab: 'active', owner: 'Demo Manager B' });
    const { card: next, filled } = mergeCandidate(card, cand({ productId: 'pid-3000', link: 'vstore/project-nova-01' }), [card]);
    expect(filled).toEqual(['partner', 'productId', 'link']);
    expect(next).toMatchObject({ partner: 'Studio Gale-02', date: '2026-07-20', productId: 'pid-3000', link: 'vstore/project-nova-01', collab: 'active', owner: 'Demo Manager B' });
    expect(card.productId).toBe('');
  });
  it('날짜가 빈 카드는 수집한 날짜로 채운다', () => {
    expect(mergeCandidate(makeCard({ date: '' }), cand(), []).card.date).toBe('2026-08-01');
  });
  it('수집한 공개 예정일이 카드의 선공개 시작일보다 이르면 채우지 않는다(같은 날은 채운다)', () => {
    const early = mergeCandidate(makeCard({ date: '', earlyDate: '2026-08-05' }), cand({ date: '2026-08-01' }), []);
    expect(early.card.date).toBe('');
    expect(early.filled).not.toContain('date');
    const same = mergeCandidate(makeCard({ date: '', earlyDate: '2026-08-01' }), cand({ date: '2026-08-01' }), []);
    expect(same.card.date).toBe('2026-08-01');
    expect(same.filled).toContain('date');
  });
  it('다른 이름이면 별칭에 더하고, 메모 끝에 출처 표시를 한 번만 붙인다', () => {
    const card = makeCard({ title: 'Project Tide 01', note: 'keep' });
    const once = mergeCandidate(card, cand(), []).card;
    expect(once.aliases).toEqual(['Project Nova 01']);
    expect(once.note).toBe(`keep ${sourceTag(cand())}`);
    const twice = mergeCandidate(once, cand(), []).card;
    expect(twice.aliases).toEqual(['Project Nova 01']);
    expect(twice.note).toBe(once.note);
  });
  it('같은 이름이면 별칭을 더하지 않고, 메모가 길이 상한을 넘으면 표시를 붙이지 않는다', () => {
    const same = mergeCandidate(makeCard({ title: 'Project Nova 01' }), cand(), []).card;
    expect(same.aliases).toEqual([]);
    const full = makeCard({ note: 'x'.repeat(495) });
    expect(mergeCandidate(full, cand(), []).card.note).toBe(full.note);
  });
  it('다른 카드가 이미 쓰는 상품 ID·링크는 채우지 않고, 다른 카드 제목과 같은 이름은 별칭에 더하지 않는다', () => {
    const a = makeCard({ id: 'card-001', title: 'Project Tide 01', link: 'vstore/a', productId: '' });
    const b = makeCard({ id: 'card-002', title: 'B', productId: 'pid-2000', link: '' });
    const cards = [a, b];
    const c = cand({ link: 'vstore/a', productId: 'pid-2000', title: 'B' });
    expect(findMatch(c, cards)?.cardId).toBe('card-001');
    const { card: next, filled } = mergeCandidate(a, c, cards);
    expect(next.productId).toBe('');
    expect(filled).not.toContain('productId');
    expect(next.aliases).not.toContain('B');
    const linkTaken = mergeCandidate(makeCard({ id: 'card-003', link: '', productId: 'pid-7000' }), cand({ link: 'vstore/a' }), cards);
    expect(linkTaken.card.link).toBe('');
    expect(linkTaken.filled).not.toContain('link');
    const blank = mergeCandidate(makeCard({ id: 'card-003', link: '', productId: '' }), cand({ link: 'vstore/c', productId: 'pid-3000' }), cards);
    expect(blank.filled).toEqual(['productId', 'link']);
  });
  it('후보 값도 빈 필드는 채우지 않고 filled 에도 없다', () => {
    const { card: next, filled } = mergeCandidate(makeCard({ partner: '', link: '' }), cand({ partner: '', link: '' }), []);
    expect(filled).toEqual([]);
    expect(next.partner).toBe('');
  });
  it('별칭은 5개 상한, 이름은 trim 한 뒤 80자까지', () => {
    const four = ['A 1', 'A 2', 'A 3', 'A 4'];
    expect(mergeCandidate(makeCard({ aliases: four }), cand(), []).card.aliases).toEqual([...four, 'Project Nova 01']);
    const five = [...four, 'A 5'];
    expect(mergeCandidate(makeCard({ aliases: five }), cand(), []).card.aliases).toEqual(five);
    const n80 = 'n'.repeat(80);
    expect(mergeCandidate(makeCard(), cand({ title: `  ${n80}  ` }), []).card.aliases).toEqual([n80]);
    expect(mergeCandidate(makeCard(), cand({ title: 'n'.repeat(81) }), []).card.aliases).toEqual([]);
    expect(mergeCandidate(makeCard(), cand({ title: '  Project Nova 01  ' }), []).card.aliases).toEqual(['Project Nova 01']);
  });
  it('메모는 출처 표시를 붙여 정확히 500자면 붙이고, 빈 메모면 앞 공백 없이 표시만', () => {
    const tag = sourceTag(cand());
    const fits = makeCard({ note: 'x'.repeat(500 - tag.length - 1) });
    const merged = mergeCandidate(fits, cand(), []).card.note;
    expect(merged).toHaveLength(500);
    expect(merged.endsWith(` ${tag}`)).toBe(true);
    const over = makeCard({ note: 'x'.repeat(500 - tag.length) });
    expect(mergeCandidate(over, cand(), []).card.note).toBe(over.note);
    expect(mergeCandidate(makeCard({ note: '' }), cand(), []).card.note).toBe(tag);
  });
  it('합칠 카드 자신(같은 id, 목록의 이전 모습 포함)은 막지 않는다', () => {
    const self = makeCard({ id: 'card-001', title: 'Project Tide 01', link: '', productId: '' });
    const stale = { ...self, title: 'Project Nova 01', link: 'vstore/self', productId: 'pid-4000' };
    const { filled, card: next } = mergeCandidate(self, cand({ link: 'vstore/self', productId: 'pid-4000' }), [stale]);
    expect(filled).toEqual(['productId', 'link']);
    expect(next.aliases).toEqual(['Project Nova 01']);
  });
});

describe('cardFromCandidate', () => {
  it('자동수집 구간의 미판단 카드로 만든다', () => {
    const c = cardFromCandidate(cand({ source: 'store', productId: 'pid-3000' }), 'card-041', '2026-06-30', '2026-07-01T09:00:00.000Z', 'JP');
    expect(c).toMatchObject({
      id: 'card-041', kind: 'release', title: 'Project Nova 01', partner: 'Studio Gale-02', country: 'JP', productId: 'pid-3000', date: '2026-08-01',
      source: 'store', collab: 'undecided', statusSince: '2026-06-30', note: '[store 2026-06-20]', owner: '', supports: [],
    });
  });
  it('링크를 옮기고 제목은 trim 한다', () => {
    const c = cardFromCandidate(cand({ title: '  Project Nova 01 ', link: 'vstore/project-nova-01' }), 'card-042', '2026-06-30', '2026-07-01T09:00:00.000Z', '');
    expect(c.title).toBe('Project Nova 01');
    expect(c.link).toBe('vstore/project-nova-01');
  });
  it('후보 종류가 비어 있으면(null) 신규 출시 카드로, 업데이트면 업데이트 카드로 만든다', () => {
    expect(cardFromCandidate(cand({ kind: null }), 'card-043', '2026-06-30', '2026-07-01T09:00:00.000Z', '').kind).toBe('release');
    expect(cardFromCandidate(cand({ kind: 'update' }), 'card-044', '2026-06-30', '2026-07-01T09:00:00.000Z', '').kind).toBe('update');
  });
});
