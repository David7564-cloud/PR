import { Link } from 'react-router-dom';
import { EmptyState } from '@shared/components/StatusViews';
import { useI18n } from '@shared/i18n/I18nProvider';
import { registry } from '../registry';
import './pages.css';

export function Skills() {
  const { t, loc } = useI18n();
  const { stats, entries } = registry;
  return (
    <section className="container page">
      <header className="page-head">
        <h1>{t('skills.title')}</h1>
        <p className="muted">{t('skills.subtitle')}</p>
      </header>
      {stats.stack.length === 0 ? (
        <EmptyState title={t('skills.empty')} />
      ) : (
        <ul className="skill-list">
          {stats.stack.map((s) => (
            <li key={s.name} className="panel">
              <strong>{s.name}</strong> <span className="muted">{t('skills.usedIn', { count: s.count })}</span>
              <div className="badges">
                {entries
                  .filter((e) => e.stack.includes(s.name))
                  .map((e) => (
                    <Link key={e.id} className="badge" to={`/projects/${e.id}`}>
                      {loc(e.title)}
                    </Link>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
