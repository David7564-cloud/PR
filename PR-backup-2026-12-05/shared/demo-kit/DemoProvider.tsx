import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { createMockApi, type MockApi, type MockApiOptions } from '@shared/mock-api/router';
import { createIdbStore, type KeyValueStore } from '@shared/mock-api/store';
import type { Scenario } from '@synthetic/scenarios';
import { locked } from './lock';
import { DEFAULT_SEED, MAX_SEED, parseScenario, parseSeed } from './seed';

/** 키트가 쓰는 저장소 메타 키(현재 seed·scenario). 데모 핸들러는 읽기만 하고 쓰지 않는다(예: agent-office state.ts 가 이전 API 인스턴스의 늦은 요청을 거를 때 읽음). */
export const DEMO_META_KEY = 'demo-kit:meta';
interface DemoMeta { seed: number; scenario: Scenario }

export interface DemoRegisterContext { seed: number; scenario: Scenario }
export type RegisterHandlers = (api: MockApi, ctx: DemoRegisterContext) => void;
export type DemoApiOptions = Pick<MockApiOptions, 'latencyMs' | 'errorRate' | 'sleep'>;

export interface DemoWorldValue {
  demoId: string;
  seed: number;
  scenario: Scenario;
  api: MockApi;
  store: KeyValueStore;
  ready: boolean;
  version: number;
  refresh: () => void;
  setSeed: (seed: number) => void;
  setScenario: (s: Scenario) => void;
  regenerate: () => Promise<void>;
  reset: () => Promise<void>;
}

export interface DemoProviderProps {
  demoId: string;
  register: RegisterHandlers;
  /**
   * 테스트용 주입. 없으면 IndexedDB `david-portfolio-<demoId>`.
   * 렌더마다 새 객체를 넘기면 API·저장소 준비가 매번 다시 일어나므로 안정된 참조(모듈 상수·useMemo)여야 한다.
   */
  store?: KeyValueStore;
  /** 테스트용 지연·오류율. 마운트 시점 값만 쓴다. */
  apiOptions?: DemoApiOptions;
  children: ReactNode;
}

const DemoContext = createContext<DemoWorldValue | null>(null);

/**
 * 데모 공통 상태: URL 의 seed·scenario, 데모 전용 저장소, 데모 전용 Mock API.
 * 저장소의 메타(seed·scenario)가 현재 값과 다르면 저장소를 비운다(같으면 새로고침 후에도 데이터 유지).
 */
export function DemoProvider({ demoId, register, store: injected, apiOptions, children }: DemoProviderProps) {
  const [params, setParams] = useSearchParams();
  const seed = parseSeed(params.get('seed'));
  const scenario = parseScenario(params.get('scenario'));
  const store = useMemo(() => injected ?? createIdbStore(demoId), [injected, demoId]);
  const registerRef = useRef(register);
  registerRef.current = register;
  const optionsRef = useRef(apiOptions);
  const api = useMemo(() => {
    const created = createMockApi({ seed, scenario, store, ...optionsRef.current });
    registerRef.current(created, { seed, scenario });
    return created;
  }, [seed, scenario, store]);
  // ready 를 (seed, scenario) 키에 묶는다. 키가 바뀐 첫 렌더부터 ready=false 라서
  // 본문이 저장소를 비우기 전에 새 API 로 조회하는 일이 없다.
  const key = `${seed}|${scenario}`;
  const [readyKey, setReadyKey] = useState<string | null>(null);
  // 진행 중인 저장소 준비·비우기 수. 0 이 아니면 준비되지 않은 것으로 본다(A→B→A 빠른 전환 대비).
  const [preparing, setPreparing] = useState(0);
  const ready = readyKey === key && preparing === 0;
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion((v) => v + 1), []);

  /**
   * 저장소를 meta 에 맞춘다. force 가 아니면 메타가 같을 때 그대로 둔다.
   * 확인과 비우기를 저장소 잠금(locked) 안에서 하므로, 앞선 비우기·핸들러의 읽기-수정-쓰기가 끝난 뒤에 실행된다.
   */
  const prepare = useCallback(
    async (meta: DemoMeta, force: boolean) => {
      setPreparing((n) => n + 1);
      try {
        await locked(store, async () => {
          if (!force) {
            const cur = await store.get<DemoMeta>(DEMO_META_KEY);
            if (cur && cur.seed === meta.seed && cur.scenario === meta.scenario) return;
          }
          await store.clear();
          await store.set(DEMO_META_KEY, meta);
        });
      } finally {
        setPreparing((n) => n - 1);
      }
    },
    [store],
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      await prepare({ seed, scenario }, false);
      if (alive) {
        setReadyKey(key);
        refresh();
      }
    })().catch((e: unknown) => {
      console.error('[demo-kit] 데모 저장소 준비 실패', e);
      if (alive) setReadyKey(key);
    });
    return () => {
      alive = false;
    };
  }, [seed, scenario, key, prepare, refresh]);

  const writeParams = useCallback(
    (next: { seed?: number | null; scenario?: Scenario | null }) => {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev);
          for (const [k, v] of Object.entries(next)) {
            if (v === undefined) continue;
            if (v === null) p.delete(k);
            else p.set(k, String(v));
          }
          return p;
        },
        { replace: true },
      );
    },
    [setParams],
  );
  /** 0..MAX_SEED 정수만 반영한다. 그 밖의 값은 무시(URL 에서 다시 읽으면 기본 시드로 바뀌는 혼란 방지). */
  const setSeed = useCallback(
    (n: number) => {
      if (Number.isInteger(n) && n >= 0 && n <= MAX_SEED) writeParams({ seed: n });
    },
    [writeParams],
  );
  const setScenario = useCallback((s: Scenario) => writeParams({ scenario: s === 'normal' ? null : s }), [writeParams]);

  /** 저장소 비우기가 실패해도 기록하고 준비 상태로 돌아온 뒤 오류를 다시 던진다(호출자가 알림). */
  const rewipe = useCallback(
    async (meta: DemoMeta, readyFor: string, after?: () => void) => {
      setReadyKey(null);
      try {
        await prepare(meta, true);
      } catch (e) {
        console.error('[demo-kit] 데모 저장소 비우기 실패', e);
        throw e;
      } finally {
        after?.();
        setReadyKey(readyFor);
        refresh();
      }
    },
    [prepare, refresh],
  );

  const regenerate = useCallback(() => rewipe({ seed, scenario }, key), [rewipe, seed, scenario, key]);

  const reset = useCallback(
    () => rewipe({ seed: DEFAULT_SEED, scenario: 'normal' }, `${DEFAULT_SEED}|normal`, () => writeParams({ seed: null, scenario: null })),
    [rewipe, writeParams],
  );

  const value = useMemo<DemoWorldValue>(
    () => ({ demoId, seed, scenario, api, store, ready, version, refresh, setSeed, setScenario, regenerate, reset }),
    [demoId, seed, scenario, api, store, ready, version, refresh, setSeed, setScenario, regenerate, reset],
  );
  return <DemoContext.Provider value={value}>{children}</DemoContext.Provider>;
}

export function useDemoWorld(): DemoWorldValue {
  const ctx = useContext(DemoContext);
  if (!ctx) throw new Error('useDemoWorld 는 DemoProvider 안에서만 사용');
  return ctx;
}
