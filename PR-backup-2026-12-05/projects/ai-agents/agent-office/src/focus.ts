/**
 * 턴 안에서 포커스를 옮길 곳의 DOM id(소문자 kebab-case, 턴 id 는 `turn-001` 형식).
 * 승인·반려·실행·새 지시 뒤 화면이 다시 그려지면 앱이 이 id 로 다음 행동 위치를 찾는다.
 */
export const turnFocusId = {
  heading: (turnId: string) => `ao-${turnId}-h`,
  timeline: (turnId: string) => `ao-${turnId}-timeline`,
  summary: (turnId: string) => `ao-${turnId}-summary`,
  run: (turnId: string) => `ao-${turnId}-run`,
} as const;
