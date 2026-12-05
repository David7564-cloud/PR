import { useEffect, useRef, useState } from 'react';
import { BarChart } from '@shared/components/charts';
import { ErrorState, LoadingState } from '@shared/components/StatusViews';
import { useToast } from '@shared/components/Toast';
import { callApi } from '@shared/demo-kit/callApi';
import { downloadCsv, toCsv } from '@shared/demo-kit/csv';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import type { JobRun } from '@shared/engine/job-runner';
import { useI18n } from '@shared/i18n/I18nProvider';
import {
  API, canDraft, countByStatus, DRAFT_BATCH, LEAD_CSV_COLUMNS, nothingToSend, PO_ID, STATUSES,
  type CleanupResult, type CollectResult, type Contact, type DraftEdit, type Lead, type LeadsData, type MailLang,
  type QueueResult, type RepliesResult, type ScreenResult, type Settings,
} from '../domain';
import { LeadDialog } from './LeadDialog';
import { LeadTable } from './LeadTable';
import { PipelineBar, type StepId } from './PipelineBar';
import { useFailure } from './reason';
import { RunHistory } from './RunHistory';
import { StaleBanner } from './StaleBanner';
import { useOutreachActions, type TaskContext } from './useOutreachActions';
import { COLLECT_JOB, QUEUE_JOB, useRuns, type RunJobId } from './useRuns';

function PiiNotice() {
  const { t } = useI18n();
  return (
    <section className="po-pii panel" aria-labelledby="po-pii-h" data-testid="po-pii">
      <h2 id="po-pii-h">{t('partnerOutreach.pii.title')}</h2>
      <ul>
        <li>{t('partnerOutreach.pii.one')}</li>
        <li>{t('partnerOutreach.pii.two')}</li>
        <li>{t('partnerOutreach.pii.three')}</li>
      </ul>
    </section>
  );
}

const lastError = (r: JobRun): string | undefined => [...r.attempts].reverse().find((a) => !a.ok)?.error;

/**
 * 앱: 개인정보 안내 · 파이프라인 · 후보 목록/차트 · 후보 상세 · 실행 이력.
 * 변경 요청 실행기(`useOutreachActions`)와 작업 실행기(`useRuns`)는 여기에 하나씩만 두어, 대화상자를 닫거나 목록이 다시 그려져도
 * 처리 중 가드가 남는다. 결과는 토스트로 한 번만 알린다(실행 이력의 화면 읽기 알림은 실행 중에만 글자가 있다).
 */
export function OutreachApp({ runRetryDelayMs }: { runRetryDelayMs?: number }) {
  const { t } = useI18n();
  const { api, version, seed } = useDemoWorld();
  const toast = useToast();
  const failure = useFailure();
  const actions = useOutreachActions();
  const runs = useRuns(runRetryDelayMs);
  const data = useApi(() => callApi<LeadsData>(api, `GET ${API}/leads`), [api, version]);
  const [openId, setOpenId] = useState<{ api: unknown; id: string } | null>(null);
  const openLeadId = openId && openId.api === api ? openId.id : null;
  const mainRef = useRef<HTMLDivElement>(null);
  const focusAfterLoad = useRef(false);
  useEffect(() => {
    if (focusAfterLoad.current && data.data !== undefined && mainRef.current) {
      focusAfterLoad.current = false;
      mainRef.current.focus();
    }
  });

  /** 작업(수집·발송 큐) 실행 후 결과 토스트. 실패는 마지막 실패 시도의 사유와 다음 할 일. */
  const runJob = (jobId: RunJobId, ctx: TaskContext, success: (r: JobRun) => string) =>
    runs.run(jobId).then((run) => {
      if (!run || ctx.aborted()) return;
      if (run.status === 'success') {
        const q = jobId === QUEUE_JOB ? nothingToSend(run.result as QueueResult) : null;
        if (q) toast.show(t(q === 'empty-queue' ? 'partnerOutreach.toast.queueNothingEmpty' : 'partnerOutreach.toast.queueNothingCap', { cap: data.data?.settings.dailyCap ?? '' }), 'info');
        else ctx.ok(success(run));
        return;
      }
      const job = t(`partnerOutreach.runs.jobs.${jobId}`);
      toast.show(t('partnerOutreach.toast.runFailedReason', { job, count: run.attempts.length, ...failure(lastError(run)) }), 'error');
    });

  const step = (s: StepId) =>
    void actions.exclusive(async (ctx) => {
      switch (s) {
        case 'collect':
          return runJob(COLLECT_JOB, ctx, (run) => {
            const x = run.result as CollectResult;
            return t('partnerOutreach.toast.collectDone', { imported: x.imported, duplicates: x.duplicates });
          });
        case 'queue':
          return runJob(QUEUE_JOB, ctx, (run) => {
            const q = run.result as QueueResult;
            return q.dryRun
              ? t('partnerOutreach.toast.queueDry', { count: q.planned.length })
              : t('partnerOutreach.toast.queueDone', { delivered: q.delivered, bounced: q.bounced });
          });
        case 'screen': {
          const r = await ctx.send<ScreenResult>(`POST ${API}/screen`);
          if (r.ok) ctx.ok(t('partnerOutreach.toast.screenDone', { ...r.data }));
          else ctx.fail(r.code);
          return;
        }
        case 'draft': {
          const targets = (data.data?.leads ?? []).filter((l) => l.status === 'ready' && canDraft(l)).slice(0, DRAFT_BATCH);
          let done = 0;
          let failed = 0;
          let code: string | undefined;
          for (const l of targets) {
            if (ctx.aborted()) return;
            const r = await ctx.send<Lead>(`POST ${API}/leads/${l.id}/draft`);
            if (r.ok) done += 1;
            else {
              failed += 1;
              code = r.code;
            }
          }
          if (failed === 0) ctx.ok(t('partnerOutreach.toast.draftDone', { count: done }));
          else if (!ctx.aborted()) toast.show(t('partnerOutreach.toast.draftBatchPartial', { count: done, failed, ...failure(code) }), 'error');
          return;
        }
        case 'replies': {
          const r = await ctx.send<RepliesResult>(`POST ${API}/replies/check`);
          if (r.ok) ctx.ok(t('partnerOutreach.toast.repliesDone', { ...r.data }));
          else ctx.fail(r.code);
          return;
        }
        case 'cleanup': {
          const r = await ctx.send<CleanupResult>(`POST ${API}/bounces/cleanup`);
          if (r.ok) ctx.ok(t('partnerOutreach.toast.cleanupDone', { ...r.data }));
          else ctx.fail(r.code);
          return;
        }
      }
    });

  const changeSettings = (next: Settings) => {
    if (actions.inFlight()) return;
    const current = data.data?.settings;
    // dry-run 을 끌 때만 확인한다(켜는 것은 더 안전한 쪽이라 바로 반영).
    if (current?.dryRun && !next.dryRun && !window.confirm(t('partnerOutreach.settings.confirmLive'))) return;
    void actions.act(`PUT ${API}/settings`, next, t('partnerOutreach.toast.settingsSaved'));
  };
  const nextDay = () =>
    void actions.exclusive(async (ctx) => {
      const r = await ctx.send<{ today: string }>(`POST ${API}/day/next`);
      if (r.ok) ctx.ok(t('partnerOutreach.toast.dayDone', { date: r.data.today }));
      else ctx.fail(r.code);
    });
  const exportCsv = (rows: Lead[]) => downloadCsv(`${PO_ID}-seed-${seed}.csv`, toCsv(rows, LEAD_CSV_COLUMNS));
  /**
   * 대화상자 요청. 끝나면 실행기가 목록을 다시 읽으므로 상태가 바뀐 경우(INVALID_STATE 등)는 새 상태로 그대로 보인다.
   * 후보가 사라졌으면(NOT_FOUND) 대화상자를 닫는다.
   */
  const leadAct = (id: string, spec: string, body: unknown, success: string) =>
    actions.act(spec, body, success, {
      onCode: (code) => {
        // 그 사이 다른 후보의 대화상자를 열었으면 그것은 닫지 않는다.
        if (code === 'NOT_FOUND') setOpenId((cur) => (cur && cur.id === id ? null : cur));
      },
    });

  const main = () => {
    if (data.data === undefined) {
      if (data.status !== 'error') return <LoadingState />;
      return (
        <ErrorState
          onRetry={() => {
            focusAfterLoad.current = true;
            data.retry();
          }}
        />
      );
    }
    const d = data.data;
    const locked = actions.busy || runs.running;
    const open = openLeadId ? (d.leads.find((l) => l.id === openLeadId) ?? null) : null;
    const counts = countByStatus(d.leads);
    const empty =
      d.pendingPool > 0
        ? { title: t('partnerOutreach.table.emptyTitle'), body: t('partnerOutreach.table.emptyBody') }
        : { title: t('partnerOutreach.table.noSourceTitle'), body: t('partnerOutreach.table.noSourceBody') };
    return (
      <>
        {data.status === 'error' && <StaleBanner onRetry={data.retry} />}
        <PipelineBar data={d} busy={locked} onStep={step} onSettings={changeSettings} onNextDay={nextDay} />
        <div className="po-layout">
          <div className="po-main">
            <LeadTable leads={d.leads} empty={empty} onOpen={(l) => setOpenId({ api, id: l.id })} onExport={exportCsv} />
          </div>
          {d.leads.length > 0 && (
            <aside className="po-side panel" aria-label={t('partnerOutreach.chartTitle')}>
              <BarChart
                title={t('partnerOutreach.chartTitle')}
                data={STATUSES.map((s) => ({ label: t(`partnerOutreach.statuses.${s}`), value: counts[s] }))}
                height={220}
                tableFormat={(v) => String(v)}
              />
            </aside>
          )}
        </div>
        {open && (
          <LeadDialog
            lead={open}
            busy={locked}
            onClose={() => setOpenId(null)}
            onSaveContact={(c: Contact) => leadAct(open.id, `PUT ${API}/leads/${open.id}/contact`, c, t('partnerOutreach.toast.contactSaved'))}
            onDraft={(language: MailLang, overwrite?: boolean) =>
              leadAct(open.id, `POST ${API}/leads/${open.id}/draft`, overwrite ? { language, overwrite: true } : { language }, t('partnerOutreach.toast.drafted'))
            }
            onSaveDraft={(edit: DraftEdit) => leadAct(open.id, `PUT ${API}/leads/${open.id}/draft`, edit, t('partnerOutreach.toast.draftSaved'))}
            onApprove={() => leadAct(open.id, `POST ${API}/leads/${open.id}/approve`, undefined, t('partnerOutreach.toast.approved'))}
            onSkip={() => leadAct(open.id, `POST ${API}/leads/${open.id}/skip`, undefined, t('partnerOutreach.toast.skipped'))}
          />
        )}
      </>
    );
  };

  return (
    <div className="po">
      <PiiNotice />
      <div className="po-body" ref={mainRef} tabIndex={-1} data-testid="po-body">
        {main()}
      </div>
      <RunHistory runs={runs} />
    </div>
  );
}
