import { useCallback, useEffect, useRef, useState, type DependencyList } from 'react';
import type { MockApiError } from '@shared/mock-api/types';
import { toMockApiError } from './callApi';

export type ApiStatus = 'loading' | 'success' | 'error';
export interface UseApiResult<T> {
  status: ApiStatus;
  /** 마지막으로 성공한 데이터. 다시 불러오는 중이거나 오류여도 이전 값을 유지한다. */
  data: T | undefined;
  error: MockApiError | undefined;
  retry: () => void;
}
type State<T> = Omit<UseApiResult<T>, 'retry'>;

/** load 를 deps 가 바뀔 때마다(그리고 retry 때) 호출한다. 늦게 도착한 이전 응답은 버린다. */
export function useApi<T>(load: () => Promise<T>, deps: DependencyList): UseApiResult<T> {
  const loadRef = useRef(load);
  loadRef.current = load;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State<T>>({ status: 'loading', data: undefined, error: undefined });

  useEffect(() => {
    let alive = true;
    setState((s) => ({ status: 'loading', data: s.data, error: undefined }));
    // 동기 throw 도 거부된 Promise 로 바꾸려고 then 안에서 부른다.
    // 그 사이 정리됐으면(StrictMode 의 이중 실행·빠른 deps 변경) load 를 부르지 않는다.
    Promise.resolve()
      .then(() => (alive ? loadRef.current() : new Promise<never>(() => {})))
      .then(
        (data) => {
          if (alive) setState({ status: 'success', data, error: undefined });
        },
        (e: unknown) => {
          if (alive) setState((s) => ({ status: 'error', data: s.data, error: toMockApiError(e) }));
        },
      );
    return () => {
      alive = false;
    };
  }, [...deps, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);
  return { ...state, retry };
}
