import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { callApi, errorCode } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useLifetime } from '@shared/demo-kit/useLifetime';
import { useI18n } from '@shared/i18n/I18nProvider';
import { isLandingLang, type LandingLang } from '../content';
import { API, isReferralCode, type Visit } from '../domain';
import type { ApplyValues } from './ApplyForm';
import { Landing } from './Landing';
import { isRetryable, useFailure } from './reason';
import { ReferralQr } from './ReferralQr';
import { Stats } from './Stats';
import { usePlActions } from './usePlActions';

const TABS = ['landing', 'qr', 'stats'] as const;
type Tab = (typeof TABS)[number];

/** 방문 기록 상태. ref = null 은 형식이 틀린 코드를 무시하고 기록한 코드 없는 방문. */
type VisitStatus =
  | { kind: 'none' }
  | { kind: 'logging'; ref: string | null; lang: LandingLang }
  | { kind: 'logged'; ref: string | null; lang: LandingLang; visitId: string; used: boolean }
  | { kind: 'failed'; ref: string | null; lang: LandingLang; code: string };

/**
 * 탭 3개(랜딩 미리보기·추천 QR·유입 통계)와 `?ref=` 방문 기록.
 * - 주소에 `ref` 가 생기면(첫 진입·해시 이동·방문 시뮬레이션) 그 주소 문자열마다 한 번 기록하고(StrictMode 이중 실행 방지)
 *   주소에서 `ref`·`hl` 만 지운다(replace). 형식이 틀린 코드는 무시하고 코드 없는 방문으로 기록한다.
 * - 신청은 기록한 방문의 id 를 함께 보낸다(서버가 추천 코드를 그 방문에서 정하고, 한 방문에 신청 하나). 한 번 쓴 방문 뒤의
 *   신청은 직접 신청으로 보낸다.
 * - 변경 요청 실행기(usePlActions)는 탭 바깥인 여기에 하나만 두어 탭을 옮겨도 처리 중 가드가 남는다.
 * - 방문 기록은 실행기와 따로 키트 `useLifetime(api)` 로 늦은 응답을 버린다(다른 처리 중에도 방문은 기록).
 */
export function PartnerLandingApp() {
  const { t, lang: uiLang } = useI18n();
  const { api, refresh } = useDemoWorld();
  const actions = usePlActions();
  const failure = useFailure();
  const lifetime = useLifetime(api);
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>('landing');
  const [landingLang, setLandingLang] = useState<LandingLang>(() => {
    const hl = params.get('hl');
    return isLandingLang(hl) ? hl : uiLang;
  });
  const [visit, setVisitState] = useState<VisitStatus>({ kind: 'none' });
  const visitRef = useRef<VisitStatus>(visit);
  const setVisit = (v: VisitStatus) => {
    visitRef.current = v;
    setVisitState(v);
  };
  const handled = useRef<string | null>(null);
  const logSeq = useRef(0);
  const focusLanding = useRef(false);

  // 세계(API)가 바뀌면 키트(DemoShell)가 준비될 때까지 본문을 내렸다가 다시 그리므로 이 화면은 새로 마운트된다:
  // 이전 세계의 방문 상태는 남지 않고, 늦은 응답은 아래 alive() 가 버린다(app-visit 테스트).
  /** 기록 중인 방문 요청(신청이 그 방문을 기다렸다가 이어지도록). */
  const visitInFlight = useRef<Promise<void> | null>(null);

  // 방문 기록 응답이 아직 유효한지: 같은 API(세계)이고 화면이 살아 있을 때만. 주소 처리 effect 는 주소마다 한 번만 요청하므로
  // StrictMode 의 가짜 해제(effect 정리 → 다시 실행)에 응답을 버리면 안 된다: 다시 실행되면 mounted 가 다시 참이 된다.
  const apiRef = useRef(api);
  apiRef.current = api;
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const logVisit = useCallback(
    async (ref: string | null, lang: LandingLang) => {
      const seq = ++logSeq.current;
      const startApi = api;
      const alive = () => mounted.current && apiRef.current === startApi && seq === logSeq.current;
      setVisit({ kind: 'logging', ref, lang });
      try {
        const v = await callApi<Visit>(api, `POST ${API}/visits`, ref ? { ref, lang } : { lang });
        if (!alive()) return;
        setVisit({ kind: 'logged', ref: v.ref, lang: v.lang, visitId: v.id, used: false });
        refresh();
      } catch (e) {
        if (!alive()) return;
        setVisit({ kind: 'failed', ref, lang, code: errorCode(e) });
      }
    },
    [api, refresh],
  );

  /** 방문 기록을 시작하고, 끝날 때까지 신청이 기다릴 수 있게 진행 중 요청을 남긴다. */
  const startVisit = (ref: string | null, lang: LandingLang) => {
    const p = logVisit(ref, lang);
    visitInFlight.current = p;
    void p.finally(() => {
      if (visitInFlight.current === p) visitInFlight.current = null;
    });
  };

  const search = params.toString();
  useEffect(() => {
    const ref = params.get('ref');
    if (ref === null) {
      handled.current = null;
      return;
    }
    if (handled.current === search) return; // StrictMode 의 이중 실행 방지
    handled.current = search;
    const hl = params.get('hl');
    const lang = isLandingLang(hl) ? hl : landingLang;
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.delete('ref');
        p.delete('hl');
        return p;
      },
      { replace: true },
    );
    setTab('landing');
    setLandingLang(lang);
    startVisit(isReferralCode(ref) ? ref : null, lang);
    // search 가 바뀔 때만 다시 본다(params·landingLang 은 그 시점 값을 읽는다).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  // 방문 시뮬레이션으로 누른 버튼(추천 QR 탭)이 사라지면 포커스를 랜딩 탭으로 옮긴다.
  useEffect(() => {
    if (!focusLanding.current || tab !== 'landing') return;
    focusLanding.current = false;
    document.getElementById('pl-tab-landing')?.focus();
  });

  const openLink = (code: string, lang: LandingLang) => {
    focusLanding.current = true;
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set('ref', code);
        p.set('hl', lang);
        return p;
      },
      { replace: true },
    );
  };

  const submit = async (values: ApplyValues): Promise<string> => {
    // 방문을 아직 기록하는 중이면 끝날 때까지 기다린다(그 방문에 이어 붙여 추천 전환을 잃지 않게). 폼은 그동안 "저장 중".
    if (visitInFlight.current) await visitInFlight.current;
    const v = visitRef.current;
    const link = v.kind === 'logged' && !v.used ? v : null;
    const token = lifetime();
    const body = link ? { ...values, visitId: link.visitId, ref: link.ref, lang: landingLang } : { ...values, lang: landingLang };
    const { id } = await callApi<{ id: string }>(api, `POST ${API}/applications`, body);
    if (!token.aborted) {
      // 한 방문에는 신청 하나: 이 방문은 썼다고 표시하고, 다음 신청은 직접 신청으로 보낸다.
      if (link && visitRef.current === link) setVisit({ ...link, used: true });
      refresh();
    }
    return id;
  };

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
    document.getElementById(`pl-tab-${next}`)?.focus();
  };

  const visitLine = () => {
    switch (visit.kind) {
      case 'none':
        return <span className="muted">{t('partnerLanding.visit.none')}</span>;
      case 'logging':
        return <span className="muted">{visit.ref ? t('partnerLanding.visit.logging', { code: visit.ref }) : t('partnerLanding.working')}</span>;
      case 'logged':
        return visit.ref ? (
          <span className="pl-ok">{t('partnerLanding.visit.logged', { code: visit.ref, lang: t(`partnerLanding.langNames.${visit.lang}`) })}</span>
        ) : (
          <span className="pl-warn">{t('partnerLanding.visit.invalid')}</span>
        );
      case 'failed': {
        const f = failure(visit.code);
        return (
          <span className="pl-warn">
            {t('partnerLanding.visit.failed', { code: visit.ref ?? t('partnerLanding.stats.none'), reason: f.reason, next: f.next })}{' '}
            {isRetryable(visit.code) && (
              <button type="button" className="pl-link" onClick={() => startVisit(visit.ref, visit.lang)}>
                {t('partnerLanding.visit.retry')}
              </button>
            )}
          </span>
        );
      }
    }
  };

  return (
    <div className="pl">
      {/* 원본에 런타임 AI 가 없었다. 상세 페이지와 같은 문구를 쓴다. */}
      <p className="pl-note muted pl-small">{t('detail.noAi')}</p>
      {/* 방문 기록 알림: 탭과 관계없이 늘 있는 상태 영역 하나(결과를 한 번만 읽는다). */}
      <p className="pl-visit pl-small" role="status" data-testid="pl-visit-status">
        {visitLine()}
      </p>
      <div role="tablist" aria-label={t('partnerLanding.tabsLabel')} className="pl-tabs">
        {TABS.map((k) => (
          <button
            key={k}
            type="button"
            role="tab"
            id={`pl-tab-${k}`}
            aria-controls={tab === k ? `pl-panel-${k}` : undefined}
            aria-selected={tab === k}
            tabIndex={tab === k ? 0 : -1}
            onClick={() => setTab(k)}
            onKeyDown={onTabKey}
          >
            {t(`partnerLanding.tabs.${k}`)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`pl-panel-${tab}`} aria-labelledby={`pl-tab-${tab}`} className="pl-panel" tabIndex={0}>
        <h2 className="sr-only">{t(`partnerLanding.tabs.${tab}`)}</h2>
        {tab === 'landing' && <Landing lang={landingLang} onLangChange={setLandingLang} onSubmit={submit} />}
        {tab === 'qr' && <ReferralQr actions={actions} onOpenLink={openLink} />}
        {tab === 'stats' && <Stats actions={actions} />}
      </div>
    </div>
  );
}
