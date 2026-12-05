import 'fake-indexeddb/auto';
import { afterEach } from 'vitest';

// vitest 는 globals 를 켜지 않았으므로 Testing Library 의 자동 cleanup 이 등록되지 않는다.
// jsdom 환경 테스트에서만 매 테스트 후 렌더 트리를 정리해, 같은 파일의 테스트끼리 DOM 이 쌓이지 않게 한다.
if (typeof document !== 'undefined') {
  const { cleanup, configure } = await import('@testing-library/react');
  afterEach(cleanup);
  // findBy·waitFor 기본 1초는 부하가 큰 실행에서 부족했다(재시도 대기 테스트가 간헐 실패). vitest testTimeout(10초)보다 짧게 둔다.
  configure({ asyncUtilTimeout: 4000 });
}
