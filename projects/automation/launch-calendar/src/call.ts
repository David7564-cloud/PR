/**
 * 화면 부품이 Mock API 를 부르는 함수 모양. 앱은 `callApi(api, spec, body)` 를 API 인스턴스마다 하나 묶어 넘기고
 * (`useCallback`), 테스트는 tests/api-helpers.ts 의 call 을 넘긴다. 실패하면 MockApiError 를 던진다.
 */
export type Call = <T>(spec: string, body?: unknown) => Promise<T>;
