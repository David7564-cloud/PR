const locks = new WeakMap<object, Promise<unknown>>();

/**
 * 같은 키(보통 데모 저장소 객체)의 비동기 작업을 시작 순서대로 하나씩 실행한다.
 * 읽기-수정-쓰기 사이에 다른 요청·저장소 비우기가 끼어드는 갱신 유실을 막는다.
 * 앞 작업이 실패해도 다음 작업은 실행되고, 실패는 그 작업의 호출자에게만 전달된다.
 * 주의: 작업 안에서 같은 키로 다시 locked 를 부르면 서로 기다리다 멈춘다.
 */
export function locked<T>(key: object, task: () => Promise<T>): Promise<T> {
  const prev = locks.get(key) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  locks.set(key, next);
  return next;
}
