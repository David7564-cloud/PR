import { createRandom, hashSeed, type Random } from '@synthetic/prng';
import { demoEmail, GENRES, STUDIO_WORDS, studioName } from '@synthetic/names';
import type { ScenarioWorld } from '@synthetic/scenarios';
import { addDays } from '@synthetic/world';
import { LANDING_LANGS, type LandingLang } from './content';
import { pad2, pad4, referralCode, STATS_DAYS, type Application, type PlState, type ReferralManager, type Visit } from './domain';

/** 가상 트래픽 한 묶음의 방문 수 범위(임의값). */
export const TRAFFIC_RANGE: readonly [number, number] = [24, 48];
/** 랜딩 언어 비중(임의값, 합 100). */
export const LANG_WEIGHTS: Readonly<Record<LandingLang, number>> = { ko: 45, en: 25, ja: 15, zh: 15 };

/** 담당자별 유입 가중치(1~5)와 전환 확률(5~14%). 시드·코드로 결정되는 임의값. */
export function managerProfile(seed: number, code: string): { weight: number; conversion: number } {
  const h = hashSeed(seed, `pl-mgr-${code}`);
  return { weight: 1 + (h % 5), conversion: 0.05 + ((h >>> 3) % 10) / 100 };
}

function weightedPick<T>(rng: Random, items: readonly T[], weight: (x: T) => number): T {
  const total = items.reduce((n, x) => n + weight(x), 0);
  let r = rng.next() * total;
  for (const x of items) {
    r -= weight(x);
    if (r < 0) return x;
  }
  return items[items.length - 1];
}

/** 가상 트래픽은 언제나 등록된 담당자 코드로 온다(직접 방문 없음). */
type SyntheticVisit = Omit<Visit, 'id' | 'ref'> & { ref: string };
/** 가상 신청은 묶음 안 방문 하나에 이어진다: `visitIndex` = 정렬된 `visits` 안의 위치(appendTraffic 이 방문 id 로 바꾼다). */
export type SyntheticApplication = Omit<Application, 'id' | 'visitId'> & { visitIndex: number };
export interface TrafficBatch { visits: SyntheticVisit[]; applications: SyntheticApplication[] }

export interface TrafficOptions {
  /** 이미 상태에 있는 가상 신청 회사 이름(다시 고르지 않는다). */
  taken?: ReadonlySet<string>;
  /** 이미 상태에 있는 신청 수(가상 담당자 이름 순번을 이어 간다). */
  applicationsBefore?: number;
}

/** 회사 이름 풀(`Studio <단어>-NN`) 크기. 절반 넘게 쓰면 앞 묶음과의 중복 회피를 멈춘다(무한 재시도 방지). */
const COMPANY_POOL = STUDIO_WORDS.length * 99;

/**
 * batch 번째 가상 트래픽. 같은 (seed, batch, 담당자 목록, 오늘, 옵션) → 같은 결과. 날짜는 통계 기간 안.
 * 회사 이름·메일·담당자 이름은 옵션으로 넘긴 기존 신청과도 겹치지 않는다(이름 풀의 절반까지).
 */
export function makeTrafficBatch(seed: number, batch: number, managers: readonly ReferralManager[], today: string, opts: TrafficOptions = {}): TrafficBatch {
  if (managers.length === 0) return { visits: [], applications: [] };
  const rng = createRandom(hashSeed(seed, `pl-traffic-${batch}`));
  const taken = opts.taken ?? new Set<string>();
  const used = new Set<string>(taken.size < COMPANY_POOL / 2 ? taken : []);
  const contactBase = opts.applicationsBefore ?? 0;
  const visits: SyntheticVisit[] = [];
  const applications: (Omit<SyntheticApplication, 'visitIndex'> & { visit: SyntheticVisit })[] = [];
  const n = rng.int(TRAFFIC_RANGE[0], TRAFFIC_RANGE[1]);
  for (let i = 0; i < n; i++) {
    const m = weightedPick(rng, managers, (x) => managerProfile(seed, x.code).weight);
    const lang = weightedPick(rng, LANDING_LANGS, (l) => LANG_WEIGHTS[l]);
    const date = addDays(today, -rng.int(0, STATS_DAYS - 1));
    const visit: SyntheticVisit = { date, ref: m.code, lang, origin: 'synthetic' };
    visits.push(visit);
    if (rng.chance(managerProfile(seed, m.code).conversion)) {
      const company = studioName(rng, used);
      applications.push({
        date,
        ref: m.code,
        lang,
        origin: 'synthetic',
        company,
        contact: '',
        email: demoEmail(company),
        contentType: rng.pick(GENRES),
        message: '',
        visit,
      });
    }
  }
  const byDate = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
  // 담당자 이름 순번은 정렬 뒤 붙여 신청 id 순서(appendTraffic)와 맞춘다.
  visits.sort(byDate);
  const sorted = applications.sort(byDate).map(({ visit, ...a }, i) => ({
    ...a,
    contact: `Demo Contact ${pad2(contactBase + i + 1)}`,
    visitIndex: visits.indexOf(visit),
  }));
  return { visits, applications: sorted };
}

/** 다음 가상 트래픽 묶음을 상태에 붙인다(순번 id 부여). 붙인 건수를 돌려준다. */
export function appendTraffic(s: PlState): { batch: number; visits: number; applications: number } {
  const batch = s.seq.traffic;
  const t = makeTrafficBatch(s.seed, batch, s.managers, s.today, {
    taken: new Set(s.applications.map((a) => a.company)),
    applicationsBefore: s.applications.length,
  });
  s.seq.traffic += 1;
  const visitIds = t.visits.map((v) => {
    s.seq.visit += 1;
    const id = `visit-${pad4(s.seq.visit)}`;
    s.visits.push({ id, ...v });
    return id;
  });
  for (const { visitIndex, ...a } of t.applications) {
    s.seq.application += 1;
    s.applications.push({ id: `app-${pad4(s.seq.application)}`, ...a, visitId: visitIds[visitIndex] });
  }
  return { batch, visits: t.visits.length, applications: t.applications.length };
}

/** 합성 세계 → 초기 상태. 정상·오류: 세계의 담당자 + 가상 트래픽 1묶음. 빈 시나리오: 담당자·방문·신청 없음. */
export function initialState(world: ScenarioWorld, now: string): PlState {
  const empty = world.scenario === 'empty';
  const managers: ReferralManager[] = empty
    ? []
    : world.managers.map((m, i) => ({ code: referralCode(m.name, i + 1), name: m.name, createdAt: now, source: 'seed' }));
  const s: PlState = {
    seed: world.seed,
    scenario: world.scenario,
    today: world.endDate,
    managers,
    visits: [],
    applications: [],
    retiredCodes: [],
    seq: { manager: managers.length, visit: 0, application: 0, traffic: 0 },
    statsFailedOnce: false,
    submitFailedOnce: false,
  };
  if (!empty) appendTraffic(s);
  return s;
}
