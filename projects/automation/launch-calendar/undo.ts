import type { Restore, Snapshot } from './domain';

/** 스택에 남기는 최대 작업 수(이 데모에서 정한 값). */
export const UNDO_LIMIT = 30;

/** 작업 하나: 카드 패치 하나 또는 일괄 작업 하나. label 은 토스트 문구에 쓴다. */
export interface UndoEntry { label: string; items: Snapshot[] }
export interface UndoStack { past: UndoEntry[]; future: UndoEntry[] }
export interface UndoMove { stack: UndoStack; entry: UndoEntry; restores: Restore[] }

export const emptyStack = (): UndoStack => ({ past: [], future: [] });

const changed = (s: Snapshot): boolean => JSON.stringify(s.before) !== JSON.stringify(s.after);

/**
 * 새 작업 기록. 같은 카드 id 가 여러 번이면 마지막 스냅숏만 남긴다(서버 apply 가 중복 id 를 items:duplicate 로 거부한다).
 * 바뀐 것이 없는 스냅숏은 빼고, 남은 것이 없으면 스택을 그대로 둔다. 다시 실행 목록은 비운다.
 */
export function record(stack: UndoStack, entry: UndoEntry): UndoStack {
  const items = entry.items.filter((s, i, all) => !all.slice(i + 1).some((x) => x.id === s.id)).filter(changed);
  if (items.length === 0) return stack;
  return { past: [...stack.past, { label: entry.label, items }].slice(-UNDO_LIMIT), future: [] };
}

/**
 * 마지막 작업의 앞 모습(나중에 바뀐 카드부터). 없으면 null.
 * from 에 뒤 모습을 같이 보내 서버가 그 작업에서 바뀐 필드만 되돌리게 한다(그 사이 다른 편집은 남는다).
 */
export function undoStep(stack: UndoStack): UndoMove | null {
  const entry = stack.past[stack.past.length - 1];
  if (!entry) return null;
  return {
    stack: { past: stack.past.slice(0, -1), future: [...stack.future, entry] },
    entry,
    restores: [...entry.items].reverse().map((s) => ({ id: s.id, card: s.before, from: s.after })),
  };
}

/** 마지막으로 취소한 작업의 뒤 모습. from 은 앞 모습. 없으면 null. */
export function redoStep(stack: UndoStack): UndoMove | null {
  const entry = stack.future[stack.future.length - 1];
  if (!entry) return null;
  return {
    stack: { past: [...stack.past, entry], future: stack.future.slice(0, -1) },
    entry,
    restores: entry.items.map((s) => ({ id: s.id, card: s.after, from: s.before })),
  };
}
