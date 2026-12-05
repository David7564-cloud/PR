import { createRandom, hashSeed, type Random } from '@synthetic/prng';
import { demoEmail, GENRES, REGIONS, studioName, type Region } from '@synthetic/names';
import type { ScenarioWorld } from '@synthetic/scenarios';
import { DEFAULT_DAILY_CAP, pad3, SOURCES, type MailLang, type PoState, type SourceCandidate } from './domain';
import { nameKey } from './matching';

/** 가상 소스 후보 수(임의값). */
export const POOL_SIZE = 24;
/** 후보 종류. 생성에만 쓰고 데이터에는 남기지 않는다(정답을 화면에 흘리지 않게). */
export const CANDIDATE_KINDS = ['new', 'variant', 'near-miss', 'no-contact'] as const;
export type CandidateKind = (typeof CANDIDATE_KINDS)[number];
/** 풀 구성 순환: 새 후보 4 · 기존 파트너 변형 2 · 근접 이름 1 · 연락처 없음 1 (임의 비율). */
const POOL_CYCLE: readonly CandidateKind[] = ['new', 'new', 'variant', 'new', 'near-miss', 'new', 'no-contact', 'variant'];
export const VARIANT_FORMS = ['upper-spaced', 'word-order', 'compact', 'demo-suffix'] as const;
export type VariantForm = (typeof VARIANT_FORMS)[number];

const NAME_RE = /^Studio ([A-Za-z]+)-(\d{2})$/;

/** 기존 파트너 이름의 표기만 바꾼 형태(이름 키는 같다). 형식이 다르면 괄호 접미어만 붙인다. */
export function variantName(name: string, form: VariantForm): string {
  const m = NAME_RE.exec(name);
  if (!m) return `${name} (Demo)`;
  const [, word, num] = m;
  const forms: Record<VariantForm, string> = {
    'upper-spaced': `STUDIO ${word.toUpperCase()} ${num}`,
    'word-order': `${word}-${num} Studio`,
    compact: `Studio ${word}${num}`,
    'demo-suffix': `Studio ${word}-${num} (Demo)`,
  };
  return forms[form];
}

/** 끝자리 숫자 하나만 바꾼 이름(이름 키 편집 거리 1). used 에 없는 첫 이름, 만들 수 없으면 null. */
export function nearMissName(name: string, used: ReadonlySet<string>): string | null {
  const m = NAME_RE.exec(name);
  if (!m) return null;
  const [, word, num] = m;
  for (let d = 1; d <= 9; d++) {
    const next = `Studio ${word}-${num[0]}${(Number(num[1]) + d) % 10}`;
    if (!used.has(next)) return next;
  }
  return null;
}

/** 지역 → 메일 언어(동남아는 영·중 중 하나). */
export function mailLangFor(region: Region, rng: Random): MailLang {
  if (region === 'KR') return 'ko';
  if (region === 'JP') return 'ja';
  if (region === 'SEA') return rng.pick(['en', 'zh'] as const);
  return 'en';
}

/**
 * 후보 하나. 변형·근접 이름인데 파트너가 없으면(빈 세계) 새 후보로 만든다. 새로 쓴 이름은 used 에, 이름 키는 taken 에 더한다.
 * 변형 후보는 아직 풀에 이름 키가 없는 기존 파트너에서만 고른다(같은 파트너의 변형이 두 번 들어가 수집 때 중복으로
 * 건너뛰는 일은 오류 시나리오의 의도된 중복 행에서만 생기게). 고를 파트너가 없으면 새 후보로 만든다.
 * 변형 후보는 절반 확률로 기존 파트너와 같은 주소를 쓴다(주소 일치 매칭 경로).
 */
export function makeCandidate(
  world: ScenarioWorld,
  rng: Random,
  kind: CandidateKind,
  id: string,
  used: Set<string>,
  taken: Set<string> = new Set(),
): SourceCandidate {
  const region = rng.pick(REGIONS);
  const contentType = rng.pick(GENRES);
  const source = rng.pick(SOURCES);
  const language = mailLangFor(region, rng);
  const base = { id, source, region, contentType };
  const partners = kind === 'variant' ? world.partners.filter((p) => !taken.has(nameKey(p.name))) : world.partners;
  if ((kind === 'variant' || kind === 'near-miss') && partners.length > 0) {
    const partner = rng.pick(partners);
    if (kind === 'variant') {
      const name = variantName(partner.name, rng.pick(VARIANT_FORMS));
      if (!used.has(name)) {
        used.add(name);
        taken.add(nameKey(name));
        return { ...base, name, contact: { email: rng.chance(0.5) ? partner.email : demoEmail(name), language } };
      }
    } else {
      const near = nearMissName(partner.name, used);
      if (near) {
        used.add(near);
        taken.add(nameKey(near));
        return { ...base, name: near, contact: { email: demoEmail(near), language } };
      }
    }
  }
  const name = studioName(rng, used);
  taken.add(nameKey(name));
  return { ...base, name, contact: kind === 'no-contact' ? null : { email: demoEmail(name), language } };
}

/**
 * 가상 소스의 후보 풀. 빈 시나리오는 0건.
 * 오류 시나리오: 6건마다 같은 후보가 다른 소스에서 한 번 더 들어온다(id 끝 `-dup`, 수집 때 중복으로 건너뜀).
 */
export function seedPool(world: ScenarioWorld): SourceCandidate[] {
  if (world.scenario === 'empty') return [];
  const rng = createRandom(hashSeed(world.seed, 'po-pool'));
  const used = new Set(world.partners.map((p) => p.name));
  const taken = new Set<string>();
  const kinds = rng.shuffle(Array.from({ length: POOL_SIZE }, (_, i) => POOL_CYCLE[i % POOL_CYCLE.length]));
  const pool = kinds.map((kind, i) => makeCandidate(world, rng, kind, `cand-${pad3(i + 1)}`, used, taken));
  if (world.scenario !== 'error') return pool;
  return pool.flatMap((c, i) =>
    i % 6 === 5 ? [c, { ...c, id: `${c.id}-dup`, source: SOURCES[(SOURCES.indexOf(c.source) + 1) % SOURCES.length] }] : [c],
  );
}

export function initialState(world: ScenarioWorld): PoState {
  return {
    seed: world.seed,
    scenario: world.scenario,
    today: world.endDate,
    partners: world.partners.map((p) => ({ name: p.name, email: p.email })),
    pool: seedPool(world),
    consumed: [],
    leads: [],
    sends: [],
    settings: { dryRun: true, dailyCap: DEFAULT_DAILY_CAP },
    seq: { approved: 0, added: 0 },
  };
}

/**
 * 툴바 "데이터 추가"로 넣는 n 번째(1부터) 후보. 종류는 CANDIDATE_KINDS 순서로 돈다.
 * used = 이미 쓴 이름(기존 파트너·풀), taken = 풀에 이미 있는 이름 키(이미 변형된 파트너는 다시 고르지 않음).
 */
export function makeExtraCandidate(world: ScenarioWorld, n: number, used: Set<string>, taken: Set<string> = new Set()): SourceCandidate {
  const rng = createRandom(hashSeed(world.seed, `po-extra-${n}`));
  return makeCandidate(world, rng, CANDIDATE_KINDS[(n - 1) % CANDIDATE_KINDS.length], `extra-${pad3(n)}`, used, taken);
}
