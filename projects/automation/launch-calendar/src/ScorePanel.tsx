import { useRef, useState } from 'react';
import { AiSimBadge } from '@shared/components/Badge';
import { HBarChart } from '@shared/components/charts/HBarChart';
import { errorCode } from '@shared/demo-kit/callApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { LOW_CONFIDENCE, type Card, type Grade } from '../domain';
import { SCORE_ITEMS, type ScoreResult } from '../score';
import { useLabels } from './labels';
import { useReason } from './reason';

export interface ScorePanelProps {
  card: Card;
  /** 점수 계산 요청(앱은 `POST /cards/:id/score`). 실패하면 MockApiError 를 던진다. */
  score: (cardId: string) => Promise<ScoreResult>;
  /** 사람이 "이 등급 적용" 을 누를 때만 부른다. true 면 반영됨. */
  onApply: (grade: Grade) => Promise<boolean>;
}

type State = { status: 'idle' } | { status: 'loading' } | { status: 'done'; result: ScoreResult } | { status: 'error'; message: string };

/**
 * Mock AI 우선순위 점수. 결과를 보이기만 하고, 등급은 적용 버튼을 눌러야 바뀐다.
 * 계산 중·적용 중·적용할 수 없는 버튼은 disabled 대신 aria-disabled 로 두고 코드로 막는다(누른 버튼의 포커스를 잃지 않게).
 * 적용 응답이 오기 전에 다시 계산하면 그 응답은 새 결과의 적용으로 보지 않는다(계산 회차로 구분).
 */
export function ScorePanel({ card, score, onApply }: ScorePanelProps) {
  const { t } = useI18n();
  const labels = useLabels();
  const reason = useReason();
  const [state, setState] = useState<State>({ status: 'idle' });
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState<Grade | null>(null);
  const loading = useRef(false);
  const applyingRef = useRef(false);
  const round = useRef(0);
  const s = (key: string, vars?: Record<string, string | number>) => t(`launchCalendar.score.${key}`, vars);

  const run = async () => {
    if (loading.current) return;
    loading.current = true;
    round.current += 1;
    setState({ status: 'loading' });
    setApplied(null);
    try {
      setState({ status: 'done', result: await score(card.id) });
    } catch (e) {
      setState({ status: 'error', message: s('failed', { reason: reason(errorCode(e)) }) });
    } finally {
      loading.current = false;
    }
  };
  const apply = async (grade: Grade) => {
    if (applyingRef.current) return;
    const at = round.current;
    applyingRef.current = true;
    setApplying(true);
    try {
      const ok = await onApply(grade);
      if (ok && at === round.current) setApplied(grade);
    } finally {
      applyingRef.current = false;
      setApplying(false);
    }
  };

  const r = state.status === 'done' ? state.result : null;
  const running = state.status === 'loading';
  const inapplicable = !r || applying || r.grade === card.grade;
  return (
    <section className="lc-score" aria-label={t('launchCalendar.dialog.tabs.score')}>
      <div className="lc-score-head">
        <AiSimBadge />
        <button type="button" className="btn" aria-disabled={running || undefined} onClick={() => void run()}>
          {running ? s('running') : s('run')}
        </button>
      </div>
      <p className="muted">{s('note')}</p>
      {state.status === 'error' && (
        <p role="alert" className="lc-form-failure">
          {state.message}
        </p>
      )}
      <div aria-live="polite" className="lc-score-live">
        {r && (
          <ul className="lc-score-summary">
            <li>{s('total', { total: r.total })}</li>
            <li>{s('confidence', { pct: Math.round(r.confidence * 100) })}</li>
            <li>{s('estimated', { grade: labels.grade(r.grade) })}</li>
            <li>{s('current', { grade: labels.grade(card.grade) })}</li>
          </ul>
        )}
      </div>
      {r && (
        <>
          {r.confidence < LOW_CONFIDENCE && <p className="lc-score-warn">{s('lowConfidence')}</p>}
          <HBarChart
            title={s('chartTitle')}
            desc={s('chartDesc')}
            items={SCORE_ITEMS.map((k) => ({ key: k, label: s(`items.${k}`), value: r.items[k] }))}
            format={(v) => String(v)}
            full={(v) => s('points', { value: v })}
            valueHeader={s('valueHeader')}
            maxHeight={220}
          />
          <div className="lc-dialog-actions">
            <button
              type="button"
              className="btn"
              aria-disabled={inapplicable || undefined}
              onClick={() => {
                if (!inapplicable) void apply(r.grade);
              }}
            >
              {s('apply')}
            </button>
          </div>
        </>
      )}
      <p role="status" className="lc-score-status">
        {applied ? s('applied', { grade: labels.grade(applied) }) : ''}
      </p>
    </section>
  );
}
