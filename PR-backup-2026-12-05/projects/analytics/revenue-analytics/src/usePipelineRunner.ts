import { useEffect, useRef, useState } from 'react';
import { useToast } from '@shared/components/Toast';
import { errorCode } from '@shared/demo-kit/callApi';
import { useDemoWorld } from '@shared/demo-kit/DemoProvider';
import { useI18n } from '@shared/i18n/I18nProvider';
import type { MockApi } from '@shared/mock-api/router';
import { useReason } from './reason';

export interface PipelineRunOptions<T> {
  success: (r: T) => string;
  kind: 'success' | 'info';
  /** 성공하면 이 검증 결과(staged id)를 다시 읽기 전에 숨긴다(적재·취소). 없으면 숨김을 푼다(새 업로드). */
  consumes?: string;
  /** 성공했고 중단되지 않았을 때 부른다(포커스 이동 예약). */
  onDone?: () => void;
}

export interface PipelineRunner {
  /** 처리 중(화면 표시용). */
  busy: boolean;
  /** 지금 처리 중인지(동기 확인, 두 번 보내기 방지용). */
  inFlight: () => boolean;
  /** 적재·취소로 소비되어 다시 읽기 전까지 숨길 검증 결과 id. */
  consumedId: string | null;
  run: <T>(task: (api: MockApi) => Promise<T>, o: PipelineRunOptions<T>) => Promise<void>;
}

/**
 * 파이프라인 탭의 변경 요청(업로드·적재·취소) 실행기. 탭 전환으로 파이프라인 화면이 사라져도 처리 중 가드가 남도록
 * 앱(탭 바깥)에 둔다.
 * 화면 수명 + API 인스턴스에 묶인 중단 표시: 시드·시나리오·초기화로 API 가 바뀌거나 앱을 떠난 뒤 늦게 온 응답은
 * 이전 세계의 것이므로 토스트·다시 읽기·포커스 이동 없이 버리고, 처리 중 가드도 새 세계에서는 풀어 준다.
 */
export function usePipelineRunner(): PipelineRunner {
  const { t } = useI18n();
  const { api, refresh } = useDemoWorld();
  const toast = useToast();
  const reason = useReason();
  const [busy, setBusy] = useState(false);
  const [consumedId, setConsumedId] = useState<string | null>(null);
  const current = useRef<object | null>(null);
  const lifetime = useRef({ aborted: false });
  useEffect(() => {
    const token = { aborted: false };
    lifetime.current = token;
    return () => {
      token.aborted = true;
      current.current = null;
      setBusy(false);
      setConsumedId(null);
    };
  }, [api]);

  async function run<T>(task: (api: MockApi) => Promise<T>, o: PipelineRunOptions<T>): Promise<void> {
    if (current.current) return;
    const op = {};
    current.current = op;
    const token = lifetime.current;
    setBusy(true);
    try {
      const r = await task(api);
      if (token.aborted) return;
      setConsumedId(o.consumes ?? null);
      toast.show(o.success(r), o.kind);
      o.onDone?.();
      refresh();
    } catch (e) {
      if (token.aborted) return;
      toast.show(t('revenueAnalytics.actionFailed', { reason: reason(errorCode(e)) }), 'error');
    } finally {
      if (current.current === op) {
        current.current = null;
        setBusy(false);
      }
    }
  }

  return { busy, inFlight: () => current.current !== null, consumedId, run };
}
