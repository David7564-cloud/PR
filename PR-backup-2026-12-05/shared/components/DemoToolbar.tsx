import { useEffect, useState } from 'react';
import { MAX_SEED, parseSeed } from '@shared/demo-kit/seed';
import { useI18n } from '@shared/i18n/I18nProvider';
import { SCENARIOS, type Scenario } from '@synthetic/scenarios';

export interface DemoToolbarProps {
  seed: number;
  scenario: Scenario;
  onSeedChange: (seed: number) => void;
  onScenarioChange: (s: Scenario) => void;
  onRegenerate: () => void;
  onReset: () => void;
  onAdd?: () => void;
  /** 데이터 추가 버튼 비활성화(저장소 준비 전·추가 진행 중). */
  addDisabled?: boolean;
  /** 재생성·초기화 버튼 비활성화(다시 만드는 중). */
  rebuildDisabled?: boolean;
}

export function DemoToolbar(p: DemoToolbarProps) {
  const { t } = useI18n();
  // 입력 중 값은 화면에만 두고(키 입력마다 데이터를 다시 만들지 않게) Enter·blur 때 반영한다.
  // 0..MAX_SEED 정수가 아니면 현재 시드로 되돌린다.
  const [draft, setDraft] = useState(String(p.seed));
  useEffect(() => setDraft(String(p.seed)), [p.seed]);
  const commit = () => {
    const n = parseSeed(draft.trim(), -1);
    if (n < 0) setDraft(String(p.seed));
    else if (n !== p.seed) p.onSeedChange(n);
  };
  return (
    <div className="toolbar panel" role="group" aria-label={t('toolbar.label')}>
      <label>
        {t('toolbar.seed')}
        <input
          type="number"
          min={0}
          max={MAX_SEED}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit();
          }}
          onBlur={commit}
        />
      </label>
      <label>
        {t('toolbar.scenario')}
        <select value={p.scenario} onChange={(e) => p.onScenarioChange(e.target.value as Scenario)}>
          {SCENARIOS.map((s) => (
            <option key={s} value={s}>
              {t(`toolbar.scenarios.${s}`)}
            </option>
          ))}
        </select>
      </label>
      <button className="btn" onClick={p.onRegenerate} disabled={p.rebuildDisabled}>
        {t('toolbar.regenerate')}
      </button>
      <button className="btn btn-ghost" onClick={p.onReset} disabled={p.rebuildDisabled}>
        {t('toolbar.reset')}
      </button>
      {p.onAdd && (
        <button className="btn btn-ghost" onClick={p.onAdd} disabled={p.addDisabled}>
          {t('toolbar.add')}
        </button>
      )}
    </div>
  );
}
