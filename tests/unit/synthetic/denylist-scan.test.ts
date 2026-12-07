import { describe, expect, it } from 'vitest';
import { findExact, findTerms, loadDenylist } from '@security/scanner/denylist';
import { launchWorld } from '@synthetic/launch-world';
import { revenueWorld } from '@synthetic/revenue-world';
import { generateWorld } from '@synthetic/world';

const denylist = loadDenylist();

// 금칙어 목록이 없는 환경(공개 저장소 클론 등)에서는 건너뛴다. security-check 는 목록이 없으면 실패한다.
describe.skipIf(!denylist)('합성 데이터 금칙어 검사', () => {
  it('seed 1~50 생성물에 금칙어(일반·exact)가 없다', () => {
    const hits: number[] = [];
    for (let seed = 1; seed <= 50; seed++) {
      const w = generateWorld({ seed });
      const strings = [
        ...w.markets.map((m) => m.name),
        ...w.managers.flatMap((m) => [m.name, m.email]),
        ...w.partners.flatMap((p) => [p.name, p.email]),
        ...w.titles.map((t) => t.name),
        ...w.events.map((e) => e.text),
      ];
      if (strings.some((s) => findTerms(s, denylist!).length > 0 || findExact(s, denylist!).length > 0)) hits.push(seed);
    }
    expect(hits).toEqual([]);
  });
  it('거래액 세계 seed 1~10 의 이름(담당자·파트너·콘텐츠)에 금칙어가 없다', () => {
    const hits: number[] = [];
    for (let seed = 1; seed <= 10; seed++) {
      const w = revenueWorld(seed, 'normal');
      const strings = [...w.managers.map((m) => m.name), ...w.partners.map((p) => p.name), ...w.contents.map((c) => c.name)];
      if (strings.some((s) => findTerms(s, denylist!).length > 0 || findExact(s, denylist!).length > 0)) hits.push(seed);
    }
    expect(hits).toEqual([]);
  }, 30_000);
  it('출시 캘린더 세계 seed 1~10 의 이름·소식 문장에 금칙어가 없다', () => {
    const hits: number[] = [];
    for (let seed = 1; seed <= 10; seed++) {
      const w = launchWorld(seed, 'normal');
      const strings = [
        ...w.managers.map((m) => m.name),
        ...w.partners.map((p) => p.name),
        ...w.contents.flatMap((c) => [c.title, ...c.aliases, c.link]),
        ...w.feed.map((f) => f.text),
      ];
      if (strings.some((s) => findTerms(s, denylist!).length > 0 || findExact(s, denylist!).length > 0)) hits.push(seed);
    }
    expect(hits).toEqual([]);
  });
});
