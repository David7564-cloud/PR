import type { KeyValueStore } from '@shared/mock-api/store';

export type JobStatus = 'queued' | 'running' | 'retrying' | 'success' | 'failed';
export interface JobAttempt { n: number; startedAt: string; finishedAt: string; ok: boolean; error?: string }
export interface JobRun {
  id: string;
  jobId: string;
  label: string;
  status: JobStatus;
  attempts: JobAttempt[];
  createdAt: string;
  finishedAt?: string;
  result?: unknown;
}
export interface JobDefinition {
  id: string;
  label: string;
  maxRetries: number;
  run: (ctx: { attempt: number }) => Promise<unknown>;
  /**
   * 중단 표시(선택). 시도가 끝날 때마다 확인해 참이면 더 시도하지 않고, 상태 알림·이력 저장 없이 끝낸다
   * (돌려주는 실행은 failed). 화면이 바뀐 뒤 늦게 끝난 실행이 새 저장소에 이력을 남기지 않게 할 때 쓴다.
   */
  signal?: { readonly aborted: boolean };
  /**
   * 이 실패를 다시 시도할지(선택, 기본 = 모든 실패 재시도). 거짓이면 대기 없이 바로 failed 로 끝내고 이력에 남긴다.
   * 다시 해도 결과가 같은 전제 조건 실패(잘못된 상태·입력)에 재시도 간격을 쓰지 않을 때 쓴다.
   */
  retryable?: (error: unknown, attempt: number) => boolean;
}
export interface JobRunnerOptions {
  store: KeyValueStore;
  historyKey?: string;
  historyLimit?: number;
  /** 재시도 전 대기(ms). 함수면 실패 횟수(1부터)를 받아 대기 시간을 돌려준다(백오프). 기본 500. */
  retryDelayMs?: number | ((failedAttempt: number) => number);
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  onUpdate?: (run: JobRun) => void;
}
export interface JobRunner {
  execute(def: JobDefinition): Promise<JobRun>;
  history(): Promise<JobRun[]>;
  clearHistory(): Promise<void>;
}

/**
 * 재시도·상태 전이·이력 저장을 하는 작업 실행기.
 *
 * - 작업 결과(`run` 의 반환값)는 structured clone 가능한 값이어야 한다. 이력 저장과 `onUpdate` 전달 시 복제하므로
 *   함수·DOM 노드 같은 값은 실패한다.
 * - 한 `historyKey` 는 한 실행기 인스턴스만 쓴다. 이력 저장은 인스턴스 안에서만 직렬화되므로,
 *   같은 저장소·키를 여러 인스턴스가 함께 쓰면 동시 저장 시 이력이 유실될 수 있다.
 * - `onUpdate` 리스너가 던진 예외는 실행을 멈추지 않고 `console.error` 로만 남긴다.
 */
export function createJobRunner(opts: JobRunnerOptions): JobRunner {
  const key = opts.historyKey ?? 'job-history';
  const limit = opts.historyLimit ?? 200;
  const now = opts.now ?? (() => new Date());
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const delayFor = (failed: number): number => {
    const d = opts.retryDelayMs;
    return typeof d === 'function' ? d(failed) : (d ?? 500);
  };
  let counter = 0;
  const emit = (run: JobRun) => {
    if (!opts.onUpdate) return;
    try {
      opts.onUpdate(structuredClone(run));
    } catch (e) {
      console.error('JobRunner onUpdate 리스너 오류', e);
    }
  };

  /** 이력 읽기-수정-쓰기를 인스턴스 단위로 직렬화한다. */
  let queue: Promise<void> = Promise.resolve();
  function serialize(task: () => Promise<void>): Promise<void> {
    const p = queue.then(task);
    queue = p.catch(() => {});
    return p;
  }

  async function history(): Promise<JobRun[]> {
    return (await opts.store.get<JobRun[]>(key)) ?? [];
  }

  function save(run: JobRun): Promise<void> {
    return serialize(async () => {
      const list = await history();
      list.unshift(run);
      await opts.store.set(key, list.slice(0, limit));
    });
  }

  return {
    history,
    clearHistory() {
      return serialize(() => opts.store.delete(key));
    },
    async execute(def) {
      if (!Number.isInteger(def.maxRetries) || def.maxRetries < 0) throw new RangeError('maxRetries 는 0 이상의 정수여야 합니다');
      counter += 1;
      const run: JobRun = {
        id: `${def.id}-${now().getTime()}-${counter}`,
        jobId: def.id,
        label: def.label,
        status: 'queued',
        attempts: [],
        createdAt: now().toISOString(),
      };
      emit(run);
      for (let n = 1; n <= def.maxRetries + 1; n++) {
        run.status = 'running';
        emit(run);
        const startedAt = now().toISOString();
        try {
          run.result = await def.run({ attempt: n });
          run.attempts.push({ n, startedAt, finishedAt: now().toISOString(), ok: true });
          run.status = 'success';
          break;
        } catch (e) {
          run.attempts.push({ n, startedAt, finishedAt: now().toISOString(), ok: false, error: e instanceof Error ? e.message : String(e) });
          if (def.signal?.aborted) break;
          if (n <= def.maxRetries && (def.retryable?.(e, n) ?? true)) {
            run.status = 'retrying';
            emit(run);
            await sleep(delayFor(n));
            if (def.signal?.aborted) break;
          } else {
            run.status = 'failed';
            break;
          }
        }
      }
      run.finishedAt = now().toISOString();
      if (def.signal?.aborted) {
        if (run.status !== 'success') run.status = 'failed';
        return run;
      }
      emit(run);
      await save(run);
      return run;
    },
  };
}
