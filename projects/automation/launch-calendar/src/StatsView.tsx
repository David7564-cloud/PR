import { DonutChart } from '@shared/components/charts/DonutChart';
import { HBarChart } from '@shared/components/charts/HBarChart';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { COLLABS, GRADES, type Card, type Collab } from '../domain';
import { useLabels } from './labels';

/** [코드 값, 카드 수]. 빈 값은 ''. */
export type Count<K extends string = string> = [K, number];
export interface StatsData {
  country: Count[];
  grade: Count[];
  genre: Count[];
  owner: Count[];
  pipeline: Count<Collab>[];
}

/** 많은 순, 같으면 빈 값을 뒤로, 그다음 코드 순. */
const byCount = (a: Count, b: Count): number => b[1] - a[1] || Number(a[0] === '') - Number(b[0] === '') || a[0].localeCompare(b[0]);

/** 통계 보기의 건수. 등급은 S → D → 등급 없음(0건 제외), 협업 상태는 정한 순서(0건 포함). */
export function statsData(cards: readonly Card[]): StatsData {
  const count = (pick: (c: Card) => string): Map<string, number> => {
    const m = new Map<string, number>();
    for (const c of cards) m.set(pick(c), (m.get(pick(c)) ?? 0) + 1);
    return m;
  };
  const sorted = (m: Map<string, number>): Count[] => [...m.entries()].sort(byCount);
  const grades = count((c) => c.grade);
  const collabs = count((c) => c.collab);
  return {
    country: sorted(count((c) => c.country)),
    grade: [...GRADES, ''].filter((g) => grades.has(g)).map((g): Count => [g, grades.get(g) ?? 0]),
    genre: sorted(count((c) => c.genre)),
    owner: sorted(count((c) => c.owner)),
    pipeline: COLLABS.map((c): Count<Collab> => [c, collabs.get(c) ?? 0]),
  };
}

/** 통계 보기: 국가·등급 도넛, 장르·담당 막대, 협업 상태 파이프라인. 앱이 거른 카드를 그대로 센다. */
export function StatsView({ cards }: { cards: readonly Card[] }) {
  const { t } = useI18n();
  const labels = useLabels();
  const s = (key: string, vars?: Record<string, string | number>) => t(`launchCalendar.stats.${key}`, vars);
  if (cards.length === 0) return <EmptyState title={s('empty')} />;
  const d = statsData(cards);
  const full = (v: number) => s('count', { count: v });
  const items = (list: readonly Count[], label: (code: string) => string) => list.map(([k, v]) => ({ key: k || '__empty', label: label(k), value: v }));
  const raw = (code: string) => code || t('launchCalendar.none');
  return (
    <section className="lc-stats" aria-label={s('region')}>
      <p className="muted">{s('basis', { count: cards.length })}</p>
      <div className="lc-stats-grid">
        <DonutChart title={s('country')} desc={s('countryDesc')} data={items(d.country, labels.country)} full={full} />
        <DonutChart title={s('grade')} desc={s('gradeDesc')} data={items(d.grade, labels.grade)} full={full} />
        <HBarChart title={s('genre')} desc={s('genreDesc')} items={items(d.genre, labels.genre)} format={(v) => String(v)} full={full} valueHeader={s('valueHeader')} />
        <HBarChart title={s('owner')} desc={s('ownerDesc')} items={items(d.owner, raw)} format={(v) => String(v)} full={full} valueHeader={s('valueHeader')} />
        <HBarChart title={s('pipeline')} desc={s('pipelineDesc')} items={items(d.pipeline, labels.collab)} format={(v) => String(v)} full={full} valueHeader={s('valueHeader')} />
      </div>
    </section>
  );
}
