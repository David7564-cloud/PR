/** localStorage 는 사용자 편의 설정 전용. 실패해도 기본값으로 동작한다. */
export function readPref<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const v = localStorage.getItem(`dp:${key}`);
    return v && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writePref(key: string, value: string): void {
  try {
    localStorage.setItem(`dp:${key}`, value);
  } catch {
    /* 저장 불가 환경은 무시 */
  }
}
