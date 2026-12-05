import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findManifests, stripBom } from '@shared/registry/build';
import { parseManifest } from '@shared/registry/schema';
import { scoreCandidates, toCandidate } from '../router';

const candidates = findManifests(join(process.cwd(), 'projects')).flatMap((file) => {
  const r = parseManifest(JSON.parse(stripBom(readFileSync(file, 'utf8'))));
  return r.ok ? [toCandidate(r.manifest)] : [];
});

describe('이 포트폴리오의 실제 manifest 로 라우팅', () => {
  it('projects/ 의 manifest 를 후보로 읽는다(이 데모 포함)', () => {
    expect(candidates.map((c) => c.id)).toEqual(expect.arrayContaining(['agent-office', 'launch-calendar']));
  });
  it('공개 일정·칸반·캘린더 지시는 launch-calendar', () => {
    expect(scoreCandidates('공개 일정 칸반 보드와 월 캘린더에서 마감 임박 카드를 정리해 줘', candidates).selectedId).toBe('launch-calendar');
  });
  it('에이전트 세션·라우팅·승인 지시는 agent-office', () => {
    expect(scoreCandidates('에이전트 세션 라우팅과 승인 흐름을 점검해 줘', candidates).selectedId).toBe('agent-office');
  });
});
