import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { DataTable, type Column } from '@shared/components/DataTable';
import { EmptyState, ErrorState, LoadingState } from '@shared/components/StatusViews';
import { callApi } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useApi } from '@shared/demo-kit/useApi';
import { useI18n } from '@shared/i18n/I18nProvider';
import { isLandingLang, LANDING_LANGS, type LandingLang } from '../content';
import { API, MANAGER_ERRORS, PL_ID, referralLink, type ManagerError, type ReferralManager } from '../domain';
import { downloadSvg, QrCode, qrSvgDocument } from './QrCode';
import { StaleBanner } from './StaleBanner';
import type { PlActions } from './usePlActions';

export interface ReferralQrProps {
  /** 앱에 하나 둔 변경 요청 실행기(탭을 옮겨도 처리 중 가드가 남는다). */
  actions: PlActions;
  /** "이 링크로 방문 시뮬레이션": 추천 링크를 연 것과 같은 경로로 방문을 기록한다. */
  onOpenLink: (code: string, lang: LandingLang) => void;
}

/** 삭제 뒤 포커스를 둘 곳: 다음(없으면 앞) 담당자의 삭제 버튼, 목록이 비면 이름 입력. */
type FocusTarget = { code: string } | 'input' | 'root';

/**
 * 담당자 등록 → 결정적 추천 코드 → 브라우저 내 QR(SVG). 화면 이름은 "추천 QR".
 * 등록·삭제는 앱의 실행기(actions)로: 처리 중 버튼은 aria-disabled + 누름 무시(동기 가드), 늦은 응답은 버린다.
 * 이름 오류는 role=alert + 입력으로 포커스(알림은 그 하나). 다시 읽기 실패는 마지막 목록 + StaleBanner,
 * 첫 조회 실패에서 회복하면 화면으로 포커스.
 */
export function ReferralQr({ actions, onOpenLink }: ReferralQrProps) {
  const { t, lang: uiLang } = useI18n();
  const { api, version } = useDemoWorld();
  const managers = useApi(() => callApi<ReferralManager[]>(api, `GET ${API}/managers`), [api, version]);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<ManagerError | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  // QR 의 랜딩 언어는 사이트 언어로 시작한다(바꾸면 그 값 유지).
  const [qrLang, setQrLang] = useState<LandingLang>(uiLang);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusTarget = useRef<FocusTarget | null>(null);
  const ids = useId();
  const errorId = `${ids}-name-error`;
  const titleId = `${ids}-qr-title`;
  const data = managers.data;

  // 세계(API)가 바뀌면 이전 세계의 선택을 버린다.
  useEffect(() => {
    setSelected(null);
    setNameError(null);
  }, [api]);

  useEffect(() => {
    const target = focusTarget.current;
    const root = rootRef.current;
    if (!target || data === undefined || !root || managers.status === 'loading') return;
    focusTarget.current = null;
    if (target === 'root') return root.focus();
    if (target === 'input') return inputRef.current?.focus();
    const btn = [...root.querySelectorAll<HTMLElement>('[data-delete]')].find((b) => b.dataset.delete === target.code);
    (btn ?? inputRef.current ?? root).focus();
  });

  const register = (e: FormEvent) => {
    e.preventDefault();
    if (actions.inFlight()) return;
    void actions.run(async (ctx) => {
      const r = await ctx.send<ReferralManager>(`POST ${API}/managers`, { name });
      if (ctx.aborted()) return;
      if (r.ok) {
        setName('');
        setNameError(null);
        setSelected(r.data.code);
        ctx.notify(t('partnerLanding.qr.registered', { name: r.data.name }));
        return;
      }
      const field = r.code === 'VALIDATION' ? r.message.replace(/^name:/, '') : '';
      if ((MANAGER_ERRORS as readonly string[]).includes(field)) {
        setNameError(field as ManagerError);
        inputRef.current?.focus();
      } else ctx.fail(r.code);
    });
  };

  const remove = (m: ReferralManager) => {
    if (actions.inFlight()) return;
    if (!window.confirm(t('partnerLanding.qr.confirmDelete', { name: m.name }))) return;
    const list = data ?? [];
    const i = list.findIndex((x) => x.code === m.code);
    const next = list[i + 1] ?? list[i - 1];
    void actions.run(async (ctx) => {
      const r = await ctx.send(`DELETE ${API}/managers/${encodeURIComponent(m.code)}`);
      if (ctx.aborted()) return;
      if (r.ok) {
        ctx.notify(t('partnerLanding.qr.deleted', { name: m.name }));
        focusTarget.current = next ? { code: next.code } : 'input';
      } else ctx.fail(r.code);
    });
  };

  if (data === undefined) {
    if (managers.status !== 'error') return <LoadingState />;
    return (
      <ErrorState
        onRetry={() => {
          focusTarget.current = 'root';
          managers.retry();
        }}
      />
    );
  }

  const busy = actions.busy || undefined;
  const columns: Column<ReferralManager>[] = [
    { key: 'name', header: t('partnerLanding.qr.colName'), sortValue: (m) => m.name },
    { key: 'code', header: t('partnerLanding.qr.colCode'), sortValue: (m) => m.code, render: (m) => <code>{m.code}</code> },
    {
      key: 'actions',
      header: t('partnerLanding.qr.colActions'),
      render: (m) => (
        <span className="pl-row-actions">
          <button type="button" className="pl-link" aria-label={t('partnerLanding.qr.showLabel', { name: m.name })} onClick={() => setSelected(m.code)}>
            {t('partnerLanding.qr.show')}
          </button>
          <button
            type="button"
            className="pl-link"
            data-delete={m.code}
            aria-disabled={busy}
            aria-label={t('partnerLanding.qr.deleteLabel', { name: m.name })}
            onClick={() => remove(m)}
          >
            {t('partnerLanding.qr.delete')}
          </button>
        </span>
      ),
    },
  ];

  const current = data.find((m) => m.code === selected) ?? data[0];
  const link = current ? referralLink(current.code, qrLang) : '';
  const qrLabel = current ? t('partnerLanding.qr.qrLabel', { name: current.name }) : '';
  const qrDesc = t('partnerLanding.qr.qrDesc', { link });

  return (
    <div className="pl-qr-screen" ref={rootRef} tabIndex={-1} data-testid="pl-qr-screen">
      {managers.status === 'error' && <StaleBanner onRetry={managers.retry} />}
      <div className="pl-qr-main">
        <section className="panel pl-register" aria-labelledby={`${ids}-register`}>
          <h3 id={`${ids}-register`}>{t('partnerLanding.qr.registerTitle')}</h3>
          <form onSubmit={register} noValidate>
            <label>
              {t('partnerLanding.qr.name')}
              <input
                ref={inputRef}
                name="managerName"
                value={name}
                maxLength={60}
                aria-invalid={nameError ? true : undefined}
                aria-describedby={nameError ? errorId : undefined}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <button type="submit" className="btn" aria-disabled={busy}>
              {t('partnerLanding.qr.register')}
            </button>
          </form>
          {nameError && (
            <p id={errorId} className="pl-error" role="alert">
              {t(`partnerLanding.qr.errors.${nameError}`)}
            </p>
          )}
          <p className="muted pl-small">{t('partnerLanding.qr.codeRule')}</p>
        </section>
        {data.length === 0 ? (
          <EmptyState title={t('partnerLanding.qr.emptyTitle')} body={t('partnerLanding.qr.emptyBody')} />
        ) : (
          <DataTable caption={t('partnerLanding.qr.listCaption')} columns={columns} rows={data} rowKey={(m) => m.code} />
        )}
      </div>
      {current && (
        <section className="panel pl-qr-panel" aria-labelledby={titleId} data-code={current.code}>
          <h3 id={titleId}>{t('partnerLanding.qr.qrTitle', { name: current.name })}</h3>
          <QrCode value={link} label={qrLabel} desc={qrDesc} />
          <label>
            {t('partnerLanding.qr.qrLang')}
            <select value={qrLang} onChange={(e) => isLandingLang(e.target.value) && setQrLang(e.target.value)}>
              {LANDING_LANGS.map((l) => (
                <option key={l} value={l}>
                  {t(`partnerLanding.langNames.${l}`)}
                </option>
              ))}
            </select>
          </label>
          <p className="pl-small">
            {t('partnerLanding.qr.link')}: <code data-testid="pl-qr-link">{link}</code>
          </p>
          <p className="muted pl-small">{t('partnerLanding.qr.linkNote')}</p>
          <div className="pl-actions">
            <button type="button" className="btn" onClick={() => onOpenLink(current.code, qrLang)}>
              {t('partnerLanding.qr.open')}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => downloadSvg(`${PL_ID}-${current.code}-${qrLang}.svg`, qrSvgDocument(link, qrLabel, qrDesc))}
            >
              {t('partnerLanding.qr.saveSvg')}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
