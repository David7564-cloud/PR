import { useCallback, useEffect, useRef } from 'react';

export interface Lifetime {
  readonly aborted: boolean;
}

/**
 * 화면 수명 + API 인스턴스에 묶인 중단 표시. 요청 전에 `lifetime()` 으로 토큰을 받아 두고, 응답 뒤 `token.aborted` 면
 * 토스트·다시 읽기·포커스 이동 없이 버린다. 시드·시나리오가 바뀌어(새 API) 키트가 저장소를 비웠거나 화면을 떠난 뒤
 * 도착한 응답은 이전 세계의 것이기 때문이다(토스트·다시 읽기는 화면 밖 키트에 있어 화면이 사라져도 살아 있다).
 *
 * 주의: 토큰은 사용자 동작(이벤트 처리기)에서 받는다. effect 안에서 한 번만 보내는 요청(예: 주소마다 한 번 기록)에
 * 쓰면 개발 모드 StrictMode 의 가짜 해제(effect 정리 → 다시 실행)가 그 토큰을 중단시켜, 다시 보내지 않는 요청의 응답이
 * 버려진다. 그런 요청은 "같은 API 인스턴스 + 화면이 살아 있음(mount 표시)"으로 따로 확인한다(Partner Landing 방문 기록).
 */
export function useLifetime(api: unknown): () => Lifetime {
  const ref = useRef<{ aborted: boolean }>({ aborted: false });
  useEffect(() => {
    const token = { aborted: false };
    ref.current = token;
    return () => {
      token.aborted = true;
    };
  }, [api]);
  return useCallback(() => ref.current, []);
}
