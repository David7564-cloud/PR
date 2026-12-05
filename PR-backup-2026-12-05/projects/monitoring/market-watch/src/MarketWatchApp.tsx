import { useState, type KeyboardEvent } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';
import { AutomationView } from './AutomationView';
import { SnapshotView } from './SnapshotView';
import { useMarketActions } from './useMarketActions';
import { WatchlistView } from './WatchlistView';

const TABS = ['snapshot', 'watchlist', 'automation'] as const;
type Tab = (typeof TABS)[number];

/**
 * 탭 3개(랭킹·변동, 관심 목록, 수집·상태). 변경 요청 실행기(관심 추가·해제·작업 실행)는 탭 바깥인 여기에 하나만 두어,
 * 탭을 옮겨도 처리 중 가드·진행 알림이 남는다. 탭은 왼쪽·오른쪽 화살표와 Home·End 로 이동(포커스도 함께),
 * aria-controls 는 선택된 탭에만, 패널마다 화면 읽기용 h2.
 */
export function MarketWatchApp() {
  const { t } = useI18n();
  const actions = useMarketActions();
  const [tab, setTab] = useState<Tab>('snapshot');
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = TABS.indexOf(tab);
    const next =
      e.key === 'ArrowRight'
        ? TABS[(i + 1) % TABS.length]
        : e.key === 'ArrowLeft'
          ? TABS[(i + TABS.length - 1) % TABS.length]
          : e.key === 'Home'
            ? TABS[0]
            : e.key === 'End'
              ? TABS[TABS.length - 1]
              : null;
    if (!next) return;
    e.preventDefault();
    setTab(next);
    document.getElementById(`mw-tab-${next}`)?.focus();
  };
  return (
    <div className="mw">
      {/* 원본에 런타임 AI 가 없었다(M11). 상세 페이지와 같은 문구를 쓴다. */}
      <p className="mw-note muted">{t('detail.noAi')}</p>
      <div role="tablist" aria-label={t('marketWatch.tabsLabel')} className="mw-tabs">
        {TABS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`mw-tab-${k}`}
            aria-controls={tab === k ? `mw-panel-${k}` : undefined}
            aria-selected={tab === k}
            tabIndex={tab === k ? 0 : -1}
            onClick={() => setTab(k)}
            onKeyDown={onTabKey}
          >
            {t(`marketWatch.tabs.${k}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`mw-panel-${tab}`} aria-labelledby={`mw-tab-${tab}`} className="mw-panel" tabIndex={0}>
        <h2 className="sr-only">{t(`marketWatch.tabs.${tab}`)}</h2>
        {tab === 'snapshot' ? (
          <SnapshotView actions={actions} />
        ) : tab === 'watchlist' ? (
          <WatchlistView actions={actions} />
        ) : (
          <AutomationView actions={actions} />
        )}
      </div>
    </div>
  );
}
