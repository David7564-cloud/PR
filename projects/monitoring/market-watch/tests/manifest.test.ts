import { describe, expect, it } from 'vitest';
import manifest from '../manifest.json';

describe('manifest', () => {
  it('영문 제목은 제품명처럼 보이지 않는 평범한 설명형이다(사용자 확인 대기)', () => {
    expect(manifest.title).toEqual({ ko: '외부 채널 랭킹 모니터링', en: 'External Ranking Monitor' });
    expect(manifest.aiUsage).toEqual([]);
  });
});
