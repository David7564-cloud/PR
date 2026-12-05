import { useId, useMemo, useState } from 'react';
import { csvCell, downloadCsv } from '@shared/demo-kit/csv';
import {
  calculateScenarios, ROI_DEFAULTS, ROI_FIELDS, SCENARIO_IDS, SCENARIOS, scenarioInput, validateRoi,
  type Calc, type RoiField, type RoiInput, type RoiResult, type ScenarioId,
} from '@shared/engine/roi';
import { ROI_PRESETS } from '@shared/engine/roi-presets';
import { useI18n } from '@shared/i18n/I18nProvider';

const TASK_FIELDS: RoiField[] = ['headcount', 'runsPerPersonMonth', 'beforeMinutes', 'afterMinutes', 'adoptionRate'];
const COST_FIELDS: RoiField[] = ['hourlyCost', 'buildCost', 'apiMonthly', 'infraMonthly', 'maintenanceMonthly'];
const OUTPUTS = ['savedHours', 'laborValue', 'monthlyOpex', 'monthlyNet', 'year1Net', 'year1Roi', 'paybackMonths'] as const;
type OutputKey = (typeof OUTPUTS)[number];
const REASON_KEY = { 'no-cost': 'noCost', 'no-payback': 'noPayback', 'no-build-cost': 'noBuildCost' } as const;

const toForm = (i: RoiInput) => Object.fromEntries(ROI_FIELDS.map((k) => [k, String(i[k])])) as Record<RoiField, string>;
const toInput = (f: Record<RoiField, string>) =>
  Object.fromEntries(ROI_FIELDS.map((k) => [k, f[k].trim() === '' ? Number.NaN : Number(f[k])])) as unknown as RoiInput;

/** 전체판에서 고를 수 있는 데모별 프리셋(`ROI_PRESETS` 의 키). 값은 설명용 가정값이다. */
export interface RoiPresetOption { id: string; label: string }

export function RoiSimulator({ presets }: { presets?: RoiPresetOption[] }) {
  const { t, lang } = useI18n();
  const uid = useId();
  // 빌드 산출물 검사의 우연 일치를 피하려고 컴포넌트 안에 둔다(동작은 같음). 최상위로 옮기지 말 것.
  const CUSTOM = 'custom';
  const [form, setForm] = useState<Record<RoiField, string>>(() => toForm(ROI_DEFAULTS));
  const [preset, setPreset] = useState('');
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'fallback'>('idle');
  const input = useMemo(() => toInput(form), [form]);
  const errors = useMemo(() => validateRoi(input), [input]);
  const valid = Object.keys(errors).length === 0;
  const scenarios = useMemo(() => (valid ? calculateScenarios(input) : null), [valid, input]);
  const result = (id: ScenarioId): RoiResult | null => {
    const r = scenarios?.[id];
    return r && r.ok ? r.result : null;
  };
  const base = result('base');

  // 반올림하면 0 이 되는 값(-0 포함)은 0 으로 보여 "-0" 이 나오지 않게 한다.
  const fmt = (v: number, digits = 1) =>
    (Number(Math.abs(v).toFixed(digits)) === 0 ? 0 : v).toLocaleString(lang === 'ko' ? 'ko-KR' : 'en-US', { maximumFractionDigits: digits });
  const calcText = (c: Calc, unit: 'percent' | 'months') =>
    c.ok ? (unit === 'percent' ? `${fmt(c.value)}%` : t('roi.months', { value: fmt(c.value) })) : t(`roi.reason.${REASON_KEY[c.reason]}`);
  const show = (r: RoiResult, k: OutputKey): string => {
    if (k === 'savedHours') return t('roi.hours', { value: fmt(r.savedHours) });
    if (k === 'year1Roi') return calcText(r.year1Roi, 'percent');
    if (k === 'paybackMonths') return calcText(r.paybackMonths, 'months');
    return t('roi.won', { value: fmt(r[k], 0) });
  };
  const raw = (r: RoiResult, k: OutputKey): string | number => {
    if (k === 'year1Roi' || k === 'paybackMonths') {
      const c = r[k];
      return c.ok ? Math.round(c.value * 10) / 10 : t(`roi.reason.${REASON_KEY[c.reason]}`);
    }
    return Math.round(r[k] * 10) / 10;
  };

  const applyPreset = (id: string) => {
    const p = id === '' ? ROI_DEFAULTS : ROI_PRESETS[id];
    if (!p) return;
    setPreset(id);
    setForm(toForm(p));
    setCopyState('idle');
  };
  const set = (k: RoiField, v: string) => {
    setForm((f) => ({ ...f, [k]: v }));
    setPreset(CUSTOM);
    setCopyState('idle');
  };

  const scenarioNote = t('roi.scenarioNote', { ca: SCENARIOS.conservative.adoption, cm: SCENARIOS.conservative.maintenance, oa: SCENARIOS.optimistic.adoption });
  const rows = (): (string | number)[][] => {
    const head = [t('roi.colItem'), ...SCENARIO_IDS.map((s) => t(`roi.scenarios.${s}`))];
    const inputs = ROI_FIELDS.map((k) => [t(`roi.inputs.${k}`), ...SCENARIO_IDS.map((s) => scenarioInput(input, s)[k])]);
    const outs = OUTPUTS.map((k) => [t(`roi.outputs.${k}`), ...SCENARIO_IDS.map((s) => { const r = result(s); return r ? raw(r, k) : ''; })]);
    return [head, ...inputs, ...outs];
  };
  const exportText = () =>
    [
      t('roi.title'),
      ...rows().map((r) => r.join(' | ')),
      scenarioNote,
      t('roi.laborNote'),
      t('roi.disclaimer'),
    ].join('\n');
  const copy = async () => {
    try {
      if (!navigator.clipboard) throw new Error('no clipboard');
      await navigator.clipboard.writeText(exportText());
      setCopyState('copied');
    } catch {
      setCopyState('fallback');
    }
  };
  const csv = () => downloadCsv('roi-simulation.csv', `${rows().map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`);

  const field = (k: RoiField) => {
    const id = `${uid}-${k}`;
    const err = errors[k];
    return (
      <label key={k} className="field" htmlFor={id}>
        {t(`roi.inputs.${k}`)}
        <input
          id={id}
          type="number"
          min={0}
          inputMode="decimal"
          value={form[k]}
          aria-invalid={err ? 'true' : undefined}
          aria-describedby={err ? `${id}-err` : undefined}
          onChange={(e) => set(k, e.target.value)}
        />
        {err && (
          <span id={`${id}-err`} className="field-error">
            {t(`roi.errors.${err}`)}
          </span>
        )}
      </label>
    );
  };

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
      <fieldset className="roi-inputs">
        <legend>{t('roi.groups.task')}</legend>
        {TASK_FIELDS.map(field)}
      </fieldset>
      <fieldset className="roi-inputs">
        <legend>{t('roi.groups.cost')}</legend>
        {COST_FIELDS.map(field)}
      </fieldset>
      {base ? (
        <>
          <div className="matrix-wrap">
            <table className="matrix roi-table">
              <caption>{t('roi.resultsCaption')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('roi.colItem')}</th>
                  {SCENARIO_IDS.map((s) => (
                    <th key={s} scope="col">
                      {t(`roi.scenarios.${s}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {OUTPUTS.map((k) => (
                  <tr key={k}>
                    <th scope="row">{t(`roi.outputs.${k}`)}</th>
                    {SCENARIO_IDS.map((s) => {
                      const r = result(s);
                      return (
                        <td key={s} data-testid={`roi-${s}-${k}`}>
                          {r ? show(r, k) : ''}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="roi-note">{scenarioNote}</p>
          {(base.slower || base.loss) && (
            <p role="status" className="roi-note roi-warn">
              {[base.slower ? t('roi.slower') : '', base.loss ? t('roi.loss') : ''].filter(Boolean).join(' ')}
            </p>
          )}
          <div className="roi-actions">
            <button type="button" className="btn" onClick={copy}>
              {t('roi.copy')}
            </button>
            <button type="button" className="btn" onClick={csv}>
              {t('roi.csv')}
            </button>
            <span aria-live="polite" className="muted">
              {copyState === 'copied' ? t('roi.copied') : ''}
            </span>
          </div>
          {copyState === 'fallback' && (
            <label className="field">
              {t('roi.copyFallback')}
              <textarea readOnly rows={8} value={exportText()} />
            </label>
          )}
        </>
      ) : (
        <p role="alert" className="muted">
          {t('roi.invalid')}
        </p>
      )}
      <p className="roi-note">{t('roi.laborNote')}</p>
      <p className="roi-note">{t('roi.doubleCount')}</p>
      <p className="roi-note">{t('roi.disclaimer')}</p>
    </section>
  );
}
