import { useEffect, useId, useRef, useState, type ChangeEvent, type RefObject } from 'react';
import { DataTable, type Column } from '@shared/components/DataTable';
import { ErrorState, LoadingState } from '@shared/components/StatusViews';
import { useToast } from '@shared/components/Toast';
import { callApi, errorCode } from '@shared/demo-kit/callApi';
import { downloadCsv } from '@shared/demo-kit/csv';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import {
  API, CSV_COLUMNS, ISSUE_KINDS, MAX_UPLOAD_CHARS,
  type IngestLog, type Issue, type LoadResult, type SampleFile, type StagedView, type UploadsView,
} from '../domain';
import { canLoad } from '../validate';
import { useReason } from './reason';
import { StaleBanner } from './StaleBanner';
import type { PipelineRunner } from './usePipelineRunner';

const STEPS = ['download', 'upload', 'validate', 'load', 'reflect'] as const;

/** 브라우저 안에서만 파일을 읽는다(외부 전송 없음). */
export function readFileText(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsText(file, 'utf-8');
  });
}

interface ValidationCardProps {
  staged: StagedView;
  busy: boolean;
  headingRef: RefObject<HTMLHeadingElement>;
  onLoad: () => void;
  onDiscard: () => void;
}

/**
 * 검증 보고서. 처리 중 버튼은 disabled 대신 aria-disabled(포커스 유지) + 클릭 무시.
 * 적재할 행이 없을 때의 적재 버튼만 disabled(처리 중이 아니라 할 수 없는 동작).
 */
function ValidationCard({ staged, busy, headingRef, onLoad, onDiscard }: ValidationCardProps) {
  const { t } = useI18n();
  const headingId = useId();
  const r = staged.report;
  const columns: Column<Issue>[] = [
    { key: 'line', header: t('revenueAnalytics.pipeline.line'), sortValue: (i) => i.line ?? 0, render: (i) => (i.line === null ? '-' : String(i.line)), align: 'right' },
    { key: 'kind', header: t('revenueAnalytics.pipeline.kind'), sortValue: (i) => i.kind, render: (i) => t(`revenueAnalytics.issues.${i.kind}`) },
    { key: 'reason', header: t('revenueAnalytics.pipeline.reason'), render: (i) => (i.reason ? t(`revenueAnalytics.reasons.${i.reason}`) : '-') },
    { key: 'date', header: t('revenueAnalytics.pipeline.date'), sortValue: (i) => i.date },
    { key: 'content', header: t('revenueAnalytics.pipeline.content'), sortValue: (i) => i.contentId },
    { key: 'channel', header: t('revenueAnalytics.pipeline.channel'), sortValue: (i) => i.channelId },
    { key: 'payment', header: t('revenueAnalytics.pipeline.payment'), sortValue: (i) => i.paymentId, render: (i) => i.paymentId || '-' },
  ];
  const total = ISSUE_KINDS.reduce((s, k) => s + r.counts[k], 0);
  return (
    <section className="ra-validation panel" aria-labelledby={headingId} data-testid="ra-validation">
      <h3 id={headingId} ref={headingRef} tabIndex={-1}>
        {t('revenueAnalytics.pipeline.reportTitle', { file: staged.fileName })}
      </h3>
      {r.fileError ? (
        <p className="ra-error" role="alert" data-testid="ra-file-error">
          {t(`revenueAnalytics.pipeline.fileErrors.${r.fileError}`, { columns: r.missingColumns.join(', ') })}
        </p>
      ) : (
        <>
          <p data-testid="ra-validation-summary">
            {t('revenueAnalytics.pipeline.summary', { total: r.totalRows, valid: r.validRows, from: r.from ?? '-', to: r.to ?? '-' })}
          </p>
          <ul className="ra-counts">
            {ISSUE_KINDS.map((k) => (
              <li key={k} data-testid={`ra-count-${k}`} data-count={r.counts[k]}>
                <span>{t(`revenueAnalytics.issues.${k}`)}</span> <b>{r.counts[k]}</b>
              </li>
            ))}
          </ul>
          {total === 0 ? (
            <p className="ra-ok">{t('revenueAnalytics.pipeline.clean')}</p>
          ) : (
            <DataTable
              caption={t('revenueAnalytics.pipeline.issuesCaption')}
              columns={columns}
              rows={r.issues}
              rowKey={(i) => `${i.kind}-${i.line ?? 'gap'}-${i.date}-${i.contentId}-${i.channelId}-${i.paymentId}`}
            />
          )}
          {r.truncated && <p className="muted">{t('revenueAnalytics.pipeline.truncated', { shown: r.issues.length })}</p>}
        </>
      )}
      <div className="ra-actions">
        <button
          type="button"
          className="btn"
          disabled={!canLoad(r)}
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onLoad();
          }}
        >
          {t('revenueAnalytics.pipeline.load', { count: r.validRows })}
        </button>
        <button
          type="button"
          className="btn btn-ghost"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onDiscard();
          }}
        >
          {t('revenueAnalytics.pipeline.discard')}
        </button>
      </div>
    </section>
  );
}

function History({ history }: { history: IngestLog[] }) {
  const { t } = useI18n();
  const columns: Column<IngestLog>[] = [
    { key: 'at', header: t('revenueAnalytics.pipeline.at'), sortValue: (h) => h.at, render: (h) => h.at.slice(0, 16).replace('T', ' ') },
    { key: 'source', header: t('revenueAnalytics.pipeline.source'), render: (h) => t(`revenueAnalytics.pipeline.sources.${h.source}`) },
    { key: 'file', header: t('revenueAnalytics.pipeline.fileName'), render: (h) => h.fileName ?? '-' },
    { key: 'range', header: t('revenueAnalytics.pipeline.range'), render: (h) => (h.from ? `${h.from} ~ ${h.to}` : '-') },
    { key: 'added', header: t('revenueAnalytics.pipeline.added'), sortValue: (h) => h.added, align: 'right' },
    ...ISSUE_KINDS.map(
      (k): Column<IngestLog> => ({ key: k, header: t(`revenueAnalytics.issues.${k}`), sortValue: (h) => h.counts[k], align: 'right' }),
    ),
  ];
  return (
    <DataTable
      caption={t('revenueAnalytics.pipeline.historyCaption')}
      columns={columns}
      rows={history}
      rowKey={(h) => h.id}
      empty={<p className="muted">{t('revenueAnalytics.pipeline.historyEmpty')}</p>}
    />
  );
}

type FocusTarget = 'report' | 'file' | null;

/**
 * CSV 파이프라인 체험: 샘플 받기 → 업로드 → 검증 보고서 → 적재 → 대시보드 반영 + 적재 이력.
 * 변경 요청은 앱이 가진 실행기(runner)로 보낸다: 처리 중 가드가 탭 전환에도 남고, 이전 세계의 늦은 응답은 버린다.
 * "처리 중"은 숨은 status 영역에 알리고(결과는 토스트), 처리 중에 고른 파일은 받지 않았다고 알린 뒤 선택을 비운다.
 * 적재·취소가 성공하면 소비된 검증 카드는 다시 읽기 전에 바로 숨긴다.
 * 포커스: 검증이 끝나면 보고서 제목, 적재·취소 뒤에는 파일 선택.
 */
export function Pipeline({ runner }: { runner: PipelineRunner }) {
  const { t } = useI18n();
  const { api, version } = useDemoWorld();
  const toast = useToast();
  const reason = useReason();
  const uploads = useApi(() => callApi<UploadsView>(api, `GET ${API}/uploads`), [api, version]);
  const { busy } = runner;
  const [focusTarget, setFocusTarget] = useState<FocusTarget>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const reportRef = useRef<HTMLHeadingElement>(null);

  const fetched = uploads.data?.staged ?? null;
  const staged = fetched && fetched.id !== runner.consumedId ? fetched : null;
  const stagedId = staged?.id ?? null;
  useEffect(() => {
    if (focusTarget === 'report' && reportRef.current) {
      reportRef.current.focus();
      setFocusTarget(null);
    } else if (focusTarget === 'file' && stagedId === null && inputRef.current) {
      inputRef.current.focus();
      setFocusTarget(null);
    }
  }, [focusTarget, stagedId]);

  const downloadSample = async () => {
    try {
      const file = await callApi<SampleFile>(api, `GET ${API}/sample`);
      downloadCsv(file.fileName, file.csv);
      toast.show(t('revenueAnalytics.pipeline.sampleReady'), 'success');
    } catch (e) {
      toast.show(t('revenueAnalytics.actionFailed', { reason: reason(errorCode(e)) }), 'error');
    }
  };

  const onFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (inputRef.current) inputRef.current.value = '';
    if (!file) return;
    if (runner.inFlight()) {
      toast.show(t('revenueAnalytics.pipeline.busyIgnored', { file: file.name }), 'info');
    } else if (file.size > MAX_UPLOAD_CHARS) {
      toast.show(t('revenueAnalytics.pipeline.fileErrors.too-large'), 'error');
    } else {
      await runner.run(
        async (a) => callApi<StagedView>(a, `POST ${API}/uploads`, { fileName: file.name, text: await readFileText(file) }),
        { success: () => t('revenueAnalytics.pipeline.validated'), kind: 'info', onDone: () => setFocusTarget('report') },
      );
    }
  };

  return (
    <div className="ra-pipeline">
      <p className="sr-only" role="status" aria-live="polite" data-testid="ra-pipeline-live">
        {busy ? t('revenueAnalytics.pipeline.working') : ''}
      </p>
      <p>{t('revenueAnalytics.pipeline.intro')}</p>
      <ol className="ra-steps">
        {STEPS.map((s) => (
          <li key={s}>{t(`revenueAnalytics.pipeline.steps.${s}`)}</li>
        ))}
      </ol>
      <div className="ra-row">
        <button type="button" className="btn" onClick={() => void downloadSample()}>
          {t('revenueAnalytics.pipeline.sample')}
        </button>
        <label className="ra-file">
          {t('revenueAnalytics.pipeline.file')}
          <input ref={inputRef} type="file" accept=".csv,text/csv" aria-disabled={busy || undefined} onChange={(e) => void onFile(e)} />
        </label>
      </div>
      <details className="ra-schema panel">
        <summary>{t('revenueAnalytics.pipeline.schemaTitle')}</summary>
        <ul>
          {CSV_COLUMNS.map((c) => (
            <li key={c}>
              <code>{c}</code> - {t(`revenueAnalytics.pipeline.schema.${c}`)}
            </li>
          ))}
        </ul>
      </details>
      {uploads.data === undefined ? (
        uploads.status === 'error' ? <ErrorState onRetry={uploads.retry} /> : <LoadingState />
      ) : (
        <>
          {uploads.status === 'error' && <StaleBanner onRetry={uploads.retry} />}
          {staged && (
            <ValidationCard
              staged={staged}
              busy={busy}
              headingRef={reportRef}
              onLoad={() =>
                void runner.run((a) => callApi<LoadResult>(a, `POST ${API}/uploads/${staged.id}/load`), {
                  success: (r) => t('revenueAnalytics.pipeline.loaded', { count: r.added, date: r.asOf ?? '-' }),
                  kind: 'success',
                  consumes: staged.id,
                  onDone: () => setFocusTarget('file'),
                })
              }
              onDiscard={() =>
                void runner.run((a) => callApi(a, `DELETE ${API}/uploads/${staged.id}`), {
                  success: () => t('revenueAnalytics.pipeline.discarded'),
                  kind: 'info',
                  consumes: staged.id,
                  onDone: () => setFocusTarget('file'),
                })
              }
            />
          )}
          <History history={uploads.data.history} />
        </>
      )}
    </div>
  );
}
