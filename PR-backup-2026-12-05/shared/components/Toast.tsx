import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import { useI18n } from '@shared/i18n/I18nProvider';

export type ToastKind = 'info' | 'success' | 'error';
export interface ToastItem { id: number; kind: ToastKind; message: string }
export interface ToastApi { show: (message: string, kind?: ToastKind) => void; dismiss: (id: number) => void }

const ToastContext = createContext<ToastApi | null>(null);
const MAX_VISIBLE = 5;

interface Timer { handle?: ReturnType<typeof setTimeout>; remaining: number; started: number }

/**
 * 알림 메시지. 외부 전송 없이 화면에만 띄운다(메일·알림 발송 대체).
 * - info·success 는 timeoutMs 뒤에 사라지고, error 는 닫을 때까지 남는다(읽을 시간 보장).
 * - 마우스를 올리거나 알림 안에 포커스가 있으면 시간을 멈추고, 벗어나면 남은 시간만큼 이어 간다.
 * - 최대 MAX_VISIBLE 개. 밀려난 알림의 타이머도 정리한다.
 */
export function ToastProvider({ children, timeoutMs = 4000 }: { children: ReactNode; timeoutMs?: number }) {
  const { t } = useI18n();
  const [items, setItems] = useState<ToastItem[]>([]);
  const itemsRef = useRef<ToastItem[]>([]);
  const nextId = useRef(1);
  const timers = useRef(new Map<number, Timer>());
  const hold = useRef({ hover: false, focus: false });

  const commit = useCallback((next: ToastItem[]) => {
    itemsRef.current = next;
    setItems(next);
  }, []);

  const clearTimer = useCallback((id: number) => {
    const timer = timers.current.get(id);
    if (timer?.handle) clearTimeout(timer.handle);
    timers.current.delete(id);
  }, []);

  const dismiss = useCallback(
    (id: number) => {
      clearTimer(id);
      commit(itemsRef.current.filter((x) => x.id !== id));
    },
    [clearTimer, commit],
  );

  const held = () => hold.current.hover || hold.current.focus;
  const start = useCallback(
    (id: number, timer: Timer) => {
      timer.started = Date.now();
      timer.handle = setTimeout(() => dismiss(id), timer.remaining);
    },
    [dismiss],
  );

  const show = useCallback(
    (message: string, kind: ToastKind = 'info') => {
      const id = nextId.current++;
      const list = [...itemsRef.current, { id, kind, message }];
      for (const evicted of list.slice(0, Math.max(0, list.length - MAX_VISIBLE))) clearTimer(evicted.id);
      commit(list.slice(-MAX_VISIBLE));
      if (kind === 'error') return;
      const timer: Timer = { remaining: timeoutMs, started: 0 };
      timers.current.set(id, timer);
      if (!held()) start(id, timer);
    },
    [clearTimer, commit, start, timeoutMs],
  );

  /** hover·focus 상태가 바뀔 때 타이머를 멈추거나 남은 시간으로 다시 건다. */
  const sync = useCallback(() => {
    const now = Date.now();
    for (const [id, timer] of timers.current) {
      if (held() && timer.handle) {
        clearTimeout(timer.handle);
        timer.handle = undefined;
        timer.remaining = Math.max(0, timer.remaining - (now - timer.started));
      } else if (!held() && !timer.handle) {
        start(id, timer);
      }
    }
  }, [start]);

  useEffect(() => {
    const map = timers.current;
    return () => {
      for (const timer of map.values()) if (timer.handle) clearTimeout(timer.handle);
      map.clear();
    };
  }, []);

  const setHold = (key: 'hover' | 'focus', value: boolean) => {
    if (hold.current[key] === value) return;
    hold.current[key] = value;
    sync();
  };
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setHold('focus', false);
  };
  // 포커스가 있던 알림(닫기 버튼)이 DOM 에서 사라지면 blur 가 오지 않으므로 목록이 바뀔 때 직접 확인해 멈춤을 푼다.
  const stackRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hold.current.focus && !stackRef.current?.contains(document.activeElement)) {
      hold.current.focus = false;
      sync();
    }
  }, [items, sync]);

  const api = useMemo<ToastApi>(() => ({ show, dismiss }), [show, dismiss]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        ref={stackRef}
        className="toast-stack"
        role="status"
        aria-live="polite"
        onMouseEnter={() => setHold('hover', true)}
        onMouseLeave={() => setHold('hover', false)}
        onFocus={() => setHold('focus', true)}
        onBlur={onBlur}
      >
        {items.map((x) => (
          <div key={x.id} className={`toast toast-${x.kind}`} data-testid="toast">
            <span>{x.message}</span>
            <button type="button" aria-label={t('demoKit.toastClose')} onClick={() => dismiss(x.id)}>
              ×
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast 는 ToastProvider 안에서만 사용');
  return ctx;
}
