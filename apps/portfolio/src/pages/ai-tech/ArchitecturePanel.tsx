import { useSearchParams } from 'react-router-dom';
import { useI18n } from '@shared/i18n/I18nProvider';
import { NAV } from '../../layout/nav';
import '../pages.css';

const BUSINESS = ['request', 'collect', 'process', 'review', 'deliver', 'feedback'] as const;
/** 데이터 흐름 순서: 빌드 때 레지스트리 → 합성 데이터 → Mock API → 엔진 → 브라우저 저장 → 화면, 보안 검사는 결과 전체에 적용. */
const TECHNICAL = ['registry', 'data', 'mockApi', 'engine', 'storage', 'ui', 'security'] as const;
const VIEWS = ['business', 'technical'] as const;
type View = (typeof VIEWS)[number];

export function ArchitecturePanel() {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const view: View = params.get('view') === 'technical' ? 'technical' : 'business';
  const choose = (v: View) => {
    const next = new URLSearchParams(params);
    if (v === 'business') next.delete('view');
    else next.set('view', v);
    setParams(next);
  };
  const label = t(`architecture.views.${view}`);
  return (
    <section aria-labelledby="ai-panel-h">
      <h2 id="ai-panel-h">{t('architecture.title')}</h2>
      <p className="muted">{t('architecture.subtitle')}</p>
      <div role="group" aria-label={t('architecture.viewLabel')} className="view-toggle">
        {VIEWS.map((v) => (
          <button key={v} type="button" className="chip" aria-pressed={view === v} onClick={() => choose(v)}>
            {t(`architecture.views.${v}`)}
          </button>
        ))}
      </div>
      <ol className="flow-list" aria-label={label}>
        {view === 'business'
          ? BUSINESS.map((s) => (
              <li key={s} className="panel">
                <strong>{t(`architecture.business.${s}.name`)}</strong>
                <span className="flow-role">{t(`architecture.business.${s}.desc`)}</span>
              </li>
            ))
          : TECHNICAL.map((l) => (
              <li key={l} className="panel">
                <strong>{t(`architecture.layers.${l}`, { count: NAV.length })}</strong>
              </li>
            ))}
      </ol>
      <p className="muted">{t('architecture.note')}</p>
    </section>
  );
}
