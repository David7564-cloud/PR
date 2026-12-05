import type { Random } from './prng';

/** 자체 단어 사전. 실존 기업·콘텐츠와 무관하게 고른 일반 영단어 + 번호 조합. 파트너(공급사) 이름에 쓴다. */
export const STUDIO_WORDS = [
  'Aster', 'Brindle', 'Cobalt', 'Drift', 'Elmwood', 'Fjord', 'Gale', 'Harbor', 'Iris', 'Juniper',
  'Kestrel', 'Lumen', 'Mossy', 'Nimbus', 'Opaline', 'Pebble', 'Quill', 'Rook', 'Sable', 'Thistle',
] as const;
/** 콘텐츠 이름(`Project <Theme> NN`)에 쓰는 일반 영단어. */
export const CONTENT_THEMES = ['Fantasy', 'Voyage', 'Legion', 'Harvest', 'Nebula', 'Rift', 'Tide', 'Ember', 'Crown', 'Echo', 'Atlas', 'Bloom'] as const;
/** 콘텐츠 유형·장르를 섞은 분류. 디지털 콘텐츠 유통 플랫폼의 여러 상품 유형을 흉내 낸다. */
export const GENRES = ['Game', 'Webtoon', 'Music', 'Video', 'E-book', 'App', 'Education', 'Lifestyle'] as const;
export type Genre = (typeof GENRES)[number];
/** 가상 유통 채널 이름. 첫 항목이 "우리 채널"이다. 식별자 이름(MARKET_NAMES·Market)은 호환을 위해 유지한다. */
export const MARKET_NAMES = ['Orbit Channel (Demo)', 'Vela Hub (Demo)', 'Lattice Stream (Demo)', 'Quartz Shelf (Demo)'] as const;
export const REGIONS = ['KR', 'JP', 'NA', 'EU', 'SEA'] as const;
export type Region = (typeof REGIONS)[number];

const pad2 = (n: number) => String(n).padStart(2, '0');

function unique(rng: Random, used: Set<string>, make: () => string, label: string): string {
  for (let i = 0; i < 1000; i++) {
    const name = make();
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
  }
  throw new Error(`${label}: 고유 이름 생성 실패 (seed ${rng.seed})`);
}

export function studioName(rng: Random, used: Set<string>): string {
  return unique(rng, used, () => `Studio ${rng.pick(STUDIO_WORDS)}-${pad2(rng.int(1, 99))}`, 'studioName');
}

export function contentName(rng: Random, used: Set<string>): string {
  return unique(rng, used, () => `Project ${rng.pick(CONTENT_THEMES)} ${pad2(rng.int(1, 99))}`, 'contentName');
}

export function toLetters(index: number): string {
  let s = '';
  let n = index;
  do {
    s = String.fromCharCode(65 + (n % 26)) + s;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return s;
}

export function managerName(index: number): string {
  return `Demo Manager ${toLetters(index)}`;
}

export function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/** RFC 2606 예약 도메인만 사용한다. */
export function demoEmail(local: string): string {
  return `${slug(local).replace(/-/g, '.')}@example.com`;
}
