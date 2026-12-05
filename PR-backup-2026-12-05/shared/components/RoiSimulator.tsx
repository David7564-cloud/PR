import { useId, useMemo, useState } from 'react';
import { calculateRoi, ROI_DEFAULTS, type RoiInput, type RoiResult } from '@shared/engine/roi';
import { ROI_PRESETS } from '@shared/engine/roi-presets';
import { useI18n } from '@shared/i18n/I18nProvider';

type FieldKey = keyof RoiInput;
const FIELDS: FieldKey[] = ['beforeMinutes', 'afterMinutes', 'dailyCount', 'workDays', 'hourlyCost', 'successRate'];

const toForm = (i: RoiInput): Record<FieldKey, string> => ({
  beforeMinutes: String(i.beforeMinutes),
  afterMinutes: String(i.afterMinutes),
  dailyCount: String(i.dailyCount),
  workDays: String(i.workDays),
  hourlyCost: String(i.hourlyCost),
  successRate: String(Math.round(i.successRate * 100)),
});

/** 전체판에서 고를 수 있는 데모별 프리셋(`ROI_PRESETS` 의 키). 값은 설명용 가정값이다. */
export interface RoiPresetOption { id: string; label: string }
/** 선택 상자의 "직접 입력값" 값(프리셋 id 와 겹치지 않음). */
const CUSTOM = 'custom';

export function RoiSimulator({ compact = false, presets }: { compact?: boolean; presets?: RoiPresetOption[] }) {
  const { t, lang } = useI18n();
  const uid = useId();
  const [form, setForm] = useState<Record<FieldKey, string>>(() => toForm(ROI_DEFAULTS));
  const [preset, setPreset] = useState('');
  const applyPreset = (id: string) => {
    const p = id === '' ? ROI_DEFAULTS : ROI_PRESETS[id];
    if (!p) return;
    setPreset(id);
    setForm(toForm(p));
  };
  const result = useMemo<RoiResult | null>(() => {
    const n = (k: FieldKey) => (form[k].trim() === '' ? Number.NaN : Number(form[k]));
    try {
      return calculateRoi({
        beforeMinutes: n('beforeMinutes'),
        afterMinutes: n('afterMinutes'),
        dailyCount: n('dailyCount'),
        workDays: n('workDays'),
        hourlyCost: n('hourlyCost'),
        successRate: n('successRate') / 100,
      });
    } catch {
      return null;
    }
  }, [form]);
  const fmt = (v: number, digits = 1) => v.toLocaleString(lang === 'ko' ? 'ko-KR' : 'en-US', { maximumFractionDigits: digits });
  // 입력값을 직접 고치면 더는 프리셋·기본 가정값이 아니므로 선택을 "직접 입력값"으로 바꾼다.
  const set = (k: FieldKey, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setPreset(CUSTOM);
  };
  // 음수 절감 = 자동화 후가 더 느림(roi.ts 의 의도된 동작). 숫자만 보여 주지 않고 경고한다.
  const slower = result !== null && result.savedMinutesPerTask < 0 && (
    <p role="status" className="roi-note roi-warn">
      {t('roi.slower')}
    </p>
  );

  if (compact) {
    const inputId = `${uid}-before`;
    return (
      <div className="roi-compact">
        <label className="field" htmlFor={inputId}>
          {t('roi.inputs.beforeMinutes')}: {form.beforeMinutes}
        </label>
        <input id={inputId} type="range" min={5} max={120} step={5} value={form.beforeMinutes} onChange={(e) => set('beforeMinutes', e.target.value)} />
        <output data-testid="roi-compact-output">{result ? t('roi.hours', { value: fmt(result.monthlyHours) }) : '—'}</output>
        {slower}
        <p className="roi-note">{t('roi.disclaimer')}</p>
      </div>
    );
  }

  const outputs: [keyof RoiResult, string][] = result
    ? [
        ['savingRate', `${fmt(result.savingRate * 100)}%`],
        ['monthlyHours', t('roi.hours', { value: fmt(result.monthlyHours) })],
        ['yearlyHours', t('roi.hours', { value: fmt(result.yearlyHours) })],
        ['monthlyCost', t('roi.won', { value: fmt(result.monthlyCost, 0) })],
        ['yearlyCost', t('roi.won', { value: fmt(result.yearlyCost, 0) })],
        ['monthlyAutomated', t('roi.count', { value: fmt(result.monthlyAutomated) })],
      ]
    : [];

  return (
    <section className="roi panel" aria-labelledby="roi-title">
      <h2 id="roi-title">{t('roi.title')}</h2>
      <p className="muted">{t('roi.subtitle')}</p>
      {presets && presets.length > 0 && (
        <div className="roi-preset">
          <label className="field">
            {t('roi.presetLabel')}
            <select value={preset} aria-describedby={`${uid}-preset-note`} onChange={(e) => applyPreset(e.target.value)}>
              <option value="">{t('roi.presetDefault')}</option>
              {preset === CUSTOM && <option value={CUSTOM}>{t('roi.presetCustom')}</option>}
              {presets.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          <p id={`${uid}-preset-note`} className="roi-note">
            {t('roi.presetNote')}
          </p>
        </div>
      )}
      <div className="roi-inputs">
        {FIELDS.map((k) => (
          <label key={k} className="field">
            {t(`roi.inputs.${k}`)}
            <input type="number" min={0} inputMode="decimal" value={form[k]} onChange={(e) => set(k, e.target.value)} />
          </label>
        ))}
      </div>
      {result ? (
        <dl className="roi-outputs">
          {outputs.map(([k, v]) => (
            <div key={k}>
              <dt>{t(`roi.outputs.${k}`)}</dt>
              <dd data-testid={`roi-${k}`}>{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p role="alert" className="muted">
          {t('roi.invalid')}
        </p>
      )}
      {slower}
      <p className="roi-note">{t('roi.disclaimer')}</p>
    </section>
  );
}
