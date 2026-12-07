import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';

export interface DialogProps { title: string; onClose: () => void; children: ReactNode; testId?: string }

const FOCUSABLE = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  'summary',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

/**
 * 숨김([hidden]·inert·aria-hidden·display:none·visibility:hidden)·비활성 fieldset 안의 요소와
 * tabindex 를 음수로 둔 요소(예: 고르지 않은 탭)는 뺀다. 음수 tabindex 요소는 Tab 순서에 없기 때문이다.
 */
function isUsable(el: HTMLElement): boolean {
  if (el.hasAttribute('tabindex') && el.tabIndex < 0) return false;
  if (el.closest('[hidden], [inert], [aria-hidden="true"], fieldset[disabled]')) return false;
  for (let node: HTMLElement | null = el; node; node = node.parentElement) {
    const style = getComputedStyle(node);
    if (style.display === 'none') return false;
    if (node === el && style.visibility === 'hidden') return false;
  }
  return true;
}
const focusables = (root: HTMLElement | null): HTMLElement[] =>
  root ? Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(isUsable) : [];

/**
 * 열린 대화상자(연 순서). Escape 는 맨 위 하나만 닫는다: 안에 다른 대화상자를 품지 않은 것 중 가장 나중에 연 것.
 * (React 는 자식 effect 를 먼저 실행하므로 겹친 대화상자는 등록 순서만으로 위아래를 알 수 없다.)
 */
const openStack: { id: string; el: HTMLElement }[] = [];
const topmostId = (): string | undefined =>
  openStack.filter((d) => !d.el.querySelector('[role="dialog"]')).at(-1)?.id;

/** 본문 스크롤 잠금. 겹친 대화상자도 처음 열 때 원래 값을 저장하고 마지막이 닫힐 때 복원한다. */
let scrollLocks = 0;
let savedOverflow = '';
function lockScroll(): () => void {
  if (scrollLocks++ === 0) {
    savedOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  return () => {
    if (--scrollLocks === 0) document.body.style.overflow = savedOverflow;
  };
}

/**
 * 모달 대화상자: 첫 요소(없으면 대화상자 자체) 포커스, Tab 순환, 문서 어디서든 Escape 로 닫기,
 * 열려 있는 동안 본문 스크롤 잠금, 닫히면 이전 포커스·스크롤 설정 복원.
 */
export function Dialog({ title, onClose, children, testId }: DialogProps) {
  const id = useId();
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = focusables(ref.current)[0];
    (first ?? ref.current)?.focus();
    const unlockScroll = lockScroll();
    if (ref.current) openStack.push({ id, el: ref.current });
    const onDocKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || topmostId() !== id) return;
      e.stopPropagation();
      closeRef.current();
    };
    document.addEventListener('keydown', onDocKey);
    return () => {
      document.removeEventListener('keydown', onDocKey);
      const at = openStack.findIndex((d) => d.id === id);
      if (at >= 0) openStack.splice(at, 1);
      unlockScroll();
      previous?.focus();
    };
  }, [id]);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return;
    const list = focusables(ref.current);
    if (list.length === 0) {
      e.preventDefault();
      return;
    }
    const first = list[0];
    const last = list[list.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div className="dialog-overlay">
      <div
        ref={ref}
        className="dialog panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
        data-testid={testId}
        onKeyDown={onKeyDown}
      >
        <h2 id={`${id}-title`}>{title}</h2>
        {children}
      </div>
    </div>
  );
}
