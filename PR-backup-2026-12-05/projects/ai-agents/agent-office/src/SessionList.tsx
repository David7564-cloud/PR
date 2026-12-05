import { useI18n } from '@shared/i18n/I18nProvider';
import type { SessionSummary } from '../domain';
import { textLang } from './labels';

export interface SessionListProps { sessions: SessionSummary[]; selectedId: string | null; onSelect: (id: string) => void; onNew: () => void }

/** 저장된 세션 목록(최근 먼저). 누르면 그 세션을 다시 연다. 세션 id 는 화면에 보이지 않는다. */
export function SessionList({ sessions, selectedId, onSelect, onNew }: SessionListProps) {
  const { t } = useI18n();
  return (
    <nav className="ao-sessions panel" aria-labelledby="ao-sessions-h">
      <div className="ao-sessions-head">
        <h2 id="ao-sessions-h">{t('agentOffice.sessions.title')}</h2>
        <button type="button" className="btn btn-ghost" onClick={onNew}>
          {t('agentOffice.sessions.new')}
        </button>
      </div>
      {sessions.length === 0 ? (
        <p className="muted">{t('agentOffice.sessions.empty')}</p>
      ) : (
        <ul>
          {sessions.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="ao-session"
                data-testid="ao-session"
                aria-current={s.id === selectedId ? 'true' : undefined}
                aria-label={t('agentOffice.sessions.open', { title: s.title })}
                onClick={() => onSelect(s.id)}
              >
                <span className="ao-session-title" lang={textLang(s.title)}>
                  {s.title}
                </span>
                <small className="muted">
                  {t('agentOffice.sessions.turns', { count: s.turns })} · {t(`agentOffice.turnStatus.${s.status}`)}
                </small>
              </button>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}
