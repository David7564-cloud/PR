import { useEffect, useRef, useState } from 'react';
import { useToast } from '@shared/components/Toast';
import { callApi, errorCode } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useLifetime } from '@shared/demo-kit/useLifetime';
import { useI18n } from '@shared/i18n/I18nProvider';
import { useFailure } from './reason';

export type SendResult<T> = { ok: true; data: T } | { ok: false; code: string };

export interface OutreachActions {
  /** 지금 처리 중인지(화면 표시용). */
  busy: boolean;
  /** 동기 확인(두 번 보내기 방지용). */
  inFlight: () => boolean;
  /**
   * 한 번에 하나만 실행한다. 다른 처리가 진행 중이면 바로 null.
   * task 는 `send` 로 요청한다. 세계(API)가 바뀌었거나 앱을 떠났으면(중단) null 이고, 토스트·다시 읽기를 하지 않는다.
   * 끝나면(중단이 아니면) 목록을 다시 읽는다. 가드는 성공·실패·중단과 관계없이 항상 풀린다.
   */
  exclusive: <T>(task: (ctx: TaskContext) => Promise<T>) => Promise<T | null>;
  /** 한 번의 변경 요청: 성공하면 success 토스트, 실패하면 사유·다음 할 일 토스트. 성공 여부를 돌려준다. */
  act: (spec: string, body: unknown, success: string, opts?: { onCode?: (code: string) => void }) => Promise<boolean>;
}

export interface TaskContext {
  /** 요청. 실패는 throw 하지 않고 코드로 돌려준다. */
  send: <T>(spec: string, body?: unknown) => Promise<SendResult<T>>;
  /** 이 작업이 중단되었는지(세계 변경·화면 떠남). 참이면 더 요청·알림하지 않는다. */
  aborted: () => boolean;
  /** 실패 토스트(사유 + 다음 할 일). 중단되었으면 아무것도 하지 않는다. */
  fail: (code: string) => void;
  /** 성공 토스트. 중단되었으면 아무것도 하지 않는다. */
  ok: (message: string) => void;
}

/**
 * 화면의 변경 요청 실행기. 대화상자·목록이 다시 그려져도 처리 중 가드가 남도록 앱에 하나만 둔다(Market Watch 와 같은 틀).
 * 키트 `useLifetime(api)` 로 중단을 확인한다: 시드·시나리오·초기화로 API 가 바뀌거나 앱을 떠난 뒤 도착한 응답은
 * 이전 세계의 것이므로 토스트·다시 읽기 없이 버린다. API 가 바뀌면 가드를 새 세계에서 풀어 준다.
 */
export function useOutreachActions(): OutreachActions {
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

  async function exclusive<T>(task: (ctx: TaskContext) => Promise<T>): Promise<T | null> {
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
          return { ok: false, code: errorCode(e) };
        }
      },
      fail: (code) => {
        if (!token.aborted) toast.show(t('partnerOutreach.toast.actionFailed', failure(code)), 'error');
      },
      ok: (message) => {
        if (!token.aborted) toast.show(message, 'success');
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

  const act: OutreachActions['act'] = async (spec, body, success, opts) =>
    (await exclusive(async (ctx) => {
      const r = await ctx.send(spec, body);
      if (r.ok) {
        ctx.ok(success);
        return true;
      }
      ctx.fail(r.code);
      if (!ctx.aborted()) opts?.onCode?.(r.code);
      return false;
    })) ?? false;

  return { busy, inFlight: () => guard.current !== null, exclusive, act };
}
