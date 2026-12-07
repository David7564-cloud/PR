import { useCallback, useMemo, useState } from 'react';
import { LC_ID } from '../domain';

/** 화면 설정의 localStorage 키: `launch-calendar:<이름>`. 데모 초기화(저장소 비움)로는 지워지지 않는다. */
export const prefKey = (name: string): string => `${LC_ID}:${name}`;

export function readStoredPref(name: string): unknown {
  try {
    const raw = localStorage.getItem(prefKey(name));
    return raw === null ? null : (JSON.parse(raw) as unknown);
  } catch {
    return null;
  }
}

export function writeStoredPref(name: string, value: unknown): void {
  try {
    localStorage.setItem(prefKey(name), JSON.stringify(value));
  } catch {
    // 저장소를 쓸 수 없어도(사생활 보호 모드 등) 화면은 이번 방문 동안 그대로 동작한다.
  }
}

/** 브라우저에 저장하는 화면 설정. sanitize 는 매번 저장값을 지금 조건(필드 목록 등)에 맞춘다. 참조가 바뀌지 않게 넘긴다. */
export function usePref<T>(name: string, sanitize: (raw: unknown) => T): [T, (next: T) => void] {
  const [raw, setRaw] = useState<unknown>(() => readStoredPref(name));
  const value = useMemo(() => sanitize(raw), [raw, sanitize]);
  const set = useCallback(
    (next: T) => {
      writeStoredPref(name, next);
      setRaw(next);
    },
    [name],
  );
  return [value, set];
}
