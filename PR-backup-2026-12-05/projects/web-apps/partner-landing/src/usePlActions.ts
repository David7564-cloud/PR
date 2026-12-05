import { useEffect, useRef, useState } from 'react';
import { useToast, type ToastKind } from '@shared/components/Toast';
import { callApi, errorCode } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useLifetime } from '@shared/demo-kit/useLifetime';
import { useI18n } from '@shared/i18n/I18nProvider';
import { useFailure } from './reason';

/** 실패는 throw 하지 않고 코드와 메시지로 돌려준다(VALIDATION 메시지는 `field:code,...`). */
export type SendResult<T> = { ok: true; data: T } | { ok: false; code: string; message: string };

export interface TaskContext {
  send: <T>(spec: string, body?: unknown) => Promise<SendResult<T>>;
  /** 세계(API)가 바뀌었거나 앱을 떠났는지. 참이면 더 요청·알림·포커스 이동을 하지 않는다. */
  aborted: () => boolean;
  /** 실패 알림(사유 + 다음 할 일). 중단되었으면 아무것도 하지 않는다. */
  fail: (code: string) => void;
  /** 알림 하나. 중단되었으면 아무것도 하지 않는다. */
  notify: (message: string, kind?: ToastKind) => void;
}

export interface PlActions {
  /** 처리 중인지(화면 표시용: aria-disabled). */
  busy: boolean;
  /** 동기 확인(두 번 보내기 방지). */
  inFlight: () => boolean;
  /**
   * 변경 요청을 한 번에 하나만 실행한다. 다른 처리가 진행 중이거나 중단되었으면 null.
   * 끝나면(중단이 아니면) 데이터를 다시 읽는다. 가드는 성공·실패·중단과 관계없이 항상 풀린다.
   */
  run: <T>(task: (ctx: TaskContext) => Promise<T>) => Promise<T | null>;
}

/**
 * 화면의 변경 요청 실행기. 탭 전환으로 화면이 사라져도 처리 중 가드가 남도록 앱(탭 바깥)에 하나만 둔다.
 * 키트 `useLifetime(api)` 로 중단을 확인한다: 시드·시나리오·초기화로 API 가 바뀌거나 앱을 떠난 뒤 도착한 응답은
 * 이전 세계의 것이므로 알림·다시 읽기 없이 버리고, API 가 바뀌면 가드를 새 세계에서 풀어 준다.
 */
export function usePlActions(): PlActions {
  const { t } = useI18n();
  const { api, refresh } = useDemoWorld();
  const toast = useToast();
  const failure = useFailure();
  const lifetime = useLifetime(api);
  const guard = useRef<object | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(
    () => () => {
      guard.current = null;
      setBusy(false);
    },
    [api],
  );

  async function run<T>(task: (ctx: TaskContext) => Promise<T>): Promise<T | null> {
    if (guard.current) return null;
    const op = {};
    guard.current = op;
    setBusy(true);
    const token = lifetime();
    const ctx: TaskContext = {
      aborted: () => token.aborted,
      send: async <R,>(spec: string, body?: unknown): Promise<SendResult<R>> => {
        try {
          return { ok: true, data: await callApi<R>(api, spec, body) };
        } catch (e) {
          return { ok: false, code: errorCode(e), message: e instanceof Error ? e.message : '' };
        }
      },
      fail: (code) => {
        if (!token.aborted) toast.show(t('partnerLanding.actionFailed', failure(code)), 'error');
      },
      notify: (message, kind = 'success') => {
        if (!token.aborted) toast.show(message, kind);
      },
    };
    try {
      const result = await task(ctx);
      return token.aborted ? null : result;
    } finally {
      if (guard.current === op) {
        guard.current = null;
        setBusy(false);
      }
      if (!token.aborted) refresh();
    }
  }

  return { busy, inFlight: () => guard.current !== null, run };
}
