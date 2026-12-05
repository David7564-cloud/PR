import { useEffect, useRef, useState } from 'react';
import { ErrorState, LoadingState } from '@shared/components/StatusViews';
import { callApi } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import { useLifetime } from '@shared/demo-kit/useLifetime';
import { useI18n } from '@shared/i18n/I18nProvider';
import { API, STALE_HOURS, type JobHealth, type JobId, type JobsData, type ReportData } from '../domain';
import { fmtTime } from './format';
import { ReportPreview } from './ReportPreview';
import { RunHistory } from './RunHistory';
import { StaleBanner } from './StaleBanner';
import type { MarketActions } from './useMarketActions';

interface CardProps { health: JobHealth; now: string; busy: JobId | null; onRun: () => void }

/** 작업 하나의 헬스 카드. 실행 중에는 모든 카드의 버튼이 aria-disabled(포커스 유지) + 클릭 무시. */
function HealthCard({ health: h, now, busy, onRun }: CardProps) {
  const { t } = useI18n();
  const name = t(`marketWatch.jobs.${h.jobId}`);
  const hours = h.lastSuccessAt ? Math.floor((Date.parse(now) - Date.parse(h.lastSuccessAt)) / 3_600_000) : null;
  return (
    <article className={`mw-job panel mw-job-${h.status}`} data-testid={`mw-job-${h.jobId}`} aria-labelledby={`mw-job-${h.jobId}-h`}>
      <h4 id={`mw-job-${h.jobId}-h`}>{name}</h4>
      <p className="muted">{t('marketWatch.health.schedule', { time: h.schedule })}</p>
      <p>
        <span className={`mw-state mw-state-${h.status}`}>{t(`marketWatch.health.status.${h.status}`)}</span>
      </p>
      <p>{h.lastSuccessAt ? t('marketWatch.health.lastSuccess', { at: fmtTime(h.lastSuccessAt) }) : t('marketWatch.health.noSuccess')}</p>
      <p>{t('marketWatch.health.failures', { count: h.consecutiveFailures })}</p>
      {h.stale && (
        <p className="mw-warn">{hours !== null ? t('marketWatch.health.staleWarn', { hours, limit: STALE_HOURS }) : t('marketWatch.health.neverOk')}</p>
      )}
      {h.slots.length > 0 && (
        <ol className="mw-slots" aria-label={t('marketWatch.health.slots')}>
          {h.slots.map((s) => {
            const label = `${s.slot} ${t(`marketWatch.health.slot.${s.status}`)}`;
            return (
              <li key={s.slot} data-state={s.status} title={label}>
                <span className="sr-only">{label}</span>
              </li>
            );
          })}
        </ol>
      )}
      <button
        type="button"
        className="btn"
        aria-disabled={busy !== null || undefined}
        aria-label={t('marketWatch.auto.runLabel', { job: name })}
        onClick={() => {
          if (busy === null) onRun();
        }}
      >
        {busy === h.jobId ? t('marketWatch.auto.running') : t('marketWatch.auto.runNow')}
      </button>
    </article>
  );
}

/**
 * 가상 시각·작업 헬스·실행 이력·리포트 미리보기. 작업 실행은 Mock API 안에서 JobRunner + 가상 시계로 돈다.
 * 실행기(actions)는 앱에 있어 탭을 옮겨도 처리 중 가드와 진행 알림(항상 있는 role=status 영역)이 남는다.
 * 다시 읽기 실패는 마지막 데이터를 둔 채 알림, 첫 조회 실패에서 회복하면 화면으로 포커스를 옮긴다.
 */
export function AutomationView({ actions }: { actions: MarketActions }) {
  const { t } = useI18n();
  const { api, version } = useDemoWorld();
  const lifetime = useLifetime(api);
  const jobs = useApi(() => callApi<JobsData>(api, `GET ${API}/jobs`), [api, version]);
  const [picked, setPicked] = useState<string | null>(null);
  const reports = jobs.data?.reports ?? [];
  const reportDate = picked !== null && reports.includes(picked) ? picked : (reports[0] ?? null);
  const report = useApi<ReportData | null>(
    () => (reportDate ? callApi<ReportData>(api, `GET ${API}/report?date=${reportDate}`) : Promise.resolve(null)),
    [api, version, reportDate],
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const focusAfterLoad = useRef(false);
  useEffect(() => {
    if (focusAfterLoad.current && jobs.data !== undefined && rootRef.current) {
      focusAfterLoad.current = false;
      rootRef.current.focus();
    }
  });

  const runJob = (jobId: JobId) => {
    if (actions.jobInFlight()) return;
    const token = lifetime();
    // 실행이 끝나면 가장 최근 리포트를 보인다(수집 성공 시 오늘 리포트가 생긴다). 화면을 떠났으면 하지 않는다.
    void actions.runJob(jobId, { onDone: () => !token.aborted && setPicked(null) });
  };

  // 진행 알림은 데이터 조회 상태와 관계없이 항상 있다(글자만 바뀐다).
  const live = (
    <p className="sr-only" role="status" aria-live="polite" data-testid="mw-auto-live">
      {actions.jobLive}
    </p>
  );
  const d = jobs.data;
  // 진행 알림은 조회 중·오류·조회 뒤 어느 쪽이든 같은 자리에 하나만 둔다(다시 만들지 않게).
  return (
    <>
      {live}
      {d === undefined ? (
        jobs.status === 'error' ? (
          <ErrorState
            onRetry={() => {
              focusAfterLoad.current = true;
              jobs.retry();
            }}
          />
        ) : (
          <LoadingState />
        )
      ) : (
        <div className="mw-auto" data-testid="mw-auto" tabIndex={-1} ref={rootRef}>
          {jobs.status === 'error' && <StaleBanner onRetry={jobs.retry} />}
          <div className="mw-clock">
            <p>
              <b>{t('marketWatch.auto.clock', { now: fmtTime(d.now) })}</b>
            </p>
            <p className="muted">{t('marketWatch.auto.clockHint')}</p>
          </div>
          <section className="mw-section" aria-labelledby="mw-health-h">
            <h3 id="mw-health-h">{t('marketWatch.auto.healthTitle')}</h3>
            <div className="mw-health">
              {d.jobs.map((h) => (
                <HealthCard key={h.jobId} health={h} now={d.now} busy={actions.jobBusy} onRun={() => runJob(h.jobId)} />
              ))}
            </div>
          </section>
          <RunHistory rows={d.history} />
          <section className="mw-report" aria-labelledby="mw-report-h">
            <div className="mw-report-head">
              <h3 id="mw-report-h">{t('marketWatch.report.title')}</h3>
              <span className="badge badge-simulated">{t('marketWatch.report.simulated')}</span>
              {reports.length > 0 && (
                <div className="mw-field mw-field-inline">
                  <label htmlFor="mw-report-date">{t('marketWatch.report.date')}</label>
                  <select id="mw-report-date" value={reportDate ?? ''} onChange={(e) => setPicked(e.target.value)}>
                    {reports.map((x) => (
                      <option key={x} value={x}>
                        {x}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            {reportDate === null ? (
              <p className="muted">{t('marketWatch.report.empty')}</p>
            ) : report.data ? (
              <>
                {report.status === 'error' && <StaleBanner onRetry={report.retry} />}
                <ReportPreview report={report.data} />
              </>
            ) : report.status === 'error' ? (
              <ErrorState onRetry={report.retry} />
            ) : (
              <LoadingState />
            )}
          </section>
        </div>
      )}
    </>
  );
}
