import { useI18n } from '@shared/i18n/I18nProvider';
import type { DiffEntry, ReportData, WatchRank } from '../domain';
import { deltaText, entryText, fmtTime } from './format';

/** 보낼편지함 형태의 리포트 미리보기. 발송 코드 없음(배지는 AutomationView 가 단다). */
export function ReportPreview({ report }: { report: ReportData }) {
  const { t } = useI18n();
  const names = new Map(report.channels.map((c): [string, string] => [c.channel.id, c.channel.name]));
  const line = (label: string, kind: 'new' | 'riser' | 'dropout', items: DiffEntry[]) => (
    <p>
      <b>{label}</b> {items.length === 0 ? t('marketWatch.report.none') : items.map((e) => entryText(t, kind, e)).join(', ')}
    </p>
  );
  const rankText = (r: WatchRank) =>
    `${names.get(r.channelId) ?? r.channelId} ${r.rank === null ? t('marketWatch.watch.outOfChart') : `#${r.rank} ${deltaText(t, r.delta)}`}`;
  return (
    <article className="mw-mail panel" data-testid="mw-mail" aria-labelledby="mw-mail-subject">
      <dl className="mw-mail-head">
        <dt>{t('marketWatch.report.to')}</dt>
        <dd>{report.to}</dd>
        <dt>{t('marketWatch.report.subject')}</dt>
        <dd id="mw-mail-subject">{t('marketWatch.report.subjectText', { date: report.date })}</dd>
        <dt>{t('marketWatch.report.builtAt')}</dt>
        <dd>{fmtTime(report.builtAt)}</dd>
      </dl>
      {report.channels.map((c) => (
        <section key={c.channel.id} className="mw-mail-section">
          <h4>{c.channel.name}</h4>
          <p className="muted">{t('marketWatch.report.counts', { new: c.counts.newEntries, up: c.counts.risers, out: c.counts.dropouts })}</p>
          {line(t('marketWatch.report.newEntries'), 'new', c.newEntries)}
          {line(t('marketWatch.report.risers'), 'riser', c.risers)}
          {line(t('marketWatch.report.dropouts'), 'dropout', c.dropouts)}
        </section>
      ))}
      <section className="mw-mail-section">
        <h4>{t('marketWatch.report.opportunities')}</h4>
        {report.opportunities.length === 0 ? (
          <p>{t('marketWatch.report.none')}</p>
        ) : (
          <ol>
            {report.opportunities.map((o) => (
              <li key={`${o.channelId}-${o.itemId}`}>
                {t('marketWatch.report.opportunity', { channel: names.get(o.channelId) ?? o.channelId, rank: o.rank, name: o.name, score: o.score.toFixed(2) })}
              </li>
            ))}
          </ol>
        )}
      </section>
      <section className="mw-mail-section">
        <h4>{t('marketWatch.report.watch')}</h4>
        {report.watch.length === 0 ? (
          <p>{t('marketWatch.report.none')}</p>
        ) : (
          <ul>
            {report.watch.map((w) => (
              <li key={w.itemId}>{t('marketWatch.report.watchLine', { name: w.name, ranks: w.ranks.map(rankText).join(' · ') })}</li>
            ))}
          </ul>
        )}
      </section>
    </article>
  );
}
