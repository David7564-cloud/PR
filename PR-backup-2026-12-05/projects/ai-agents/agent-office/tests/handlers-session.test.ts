import { describe, expect, it } from 'vitest';
import { DEMO_META_KEY } from '@shared/demo-kit/DemoProvider';
import { API, SAMPLE_KEYS, STATE_KEY, type AoState, type OfficeData, type Session } from '../domain';
import { buildRoster, initialState } from '../generator';
import { setup } from './api-helpers';
import { FOLLOW_UP, LUNCH, makeSession, NOW, SCHEDULE } from './helpers';

describe('사무실 조회', () => {
  it('첫 조회: 에이전트 4명·세션 없음·예시 7개·후보 수를 주고 상태를 저장한다', async () => {
    const { call, store } = setup();
    const office = await call<OfficeData>(`GET ${API}/office`);
    expect(office.agents).toEqual(buildRoster(42));
    expect(office.sessions).toEqual([]);
    expect(office.samples.map((s) => s.key)).toEqual([...SAMPLE_KEYS]);
    expect(office.candidates).toBe(3);
    expect(await store.get<AoState>(STATE_KEY)).toEqual(initialState(42, 'normal'));
  });
  // 저장소는 키트(DemoProvider)가 시드·시나리오를 바꿀 때마다 먼저 비운다. 그래서 seed·scenario 가 다른 상태·메타는
  // 이전 API 인스턴스의 늦은 요청뿐이다: 새 세계를 덮어쓰지 않고 INVALID_STATE 로 거부한다.
  it('다른 시드로 저장된 상태가 있으면 거부하고 그 상태를 건드리지 않는다', async () => {
    const { call, store } = setup();
    const other = { ...initialState(7, 'normal'), sessions: [makeSession()] };
    await store.set(STATE_KEY, other);
    await expect(call(`GET ${API}/office`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`POST ${API}/sessions`, { instruction: SCHEDULE })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get<AoState>(STATE_KEY)).toEqual(other);
  });
  it('키트 메타가 다른 시드·시나리오면(비운 뒤 새 세계로 바뀐 저장소) 상태를 새로 만들지 않고 거부한다', async () => {
    const { call, store } = setup();
    await store.set(DEMO_META_KEY, { seed: 9, scenario: 'normal' });
    await expect(call(`GET ${API}/office`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get(STATE_KEY)).toBeUndefined();
    await store.set(DEMO_META_KEY, { seed: 42, scenario: 'normal' });
    expect((await call<OfficeData>(`GET ${API}/office`)).sessions).toEqual([]);
    expect((await store.get<AoState>(STATE_KEY))?.seed).toBe(42);
  });
  it('오류 시나리오: 첫 조회만 실패하고 다시 시도하면 성공', async () => {
    const { call } = setup('error');
    await expect(call(`GET ${API}/office`)).rejects.toMatchObject({ code: 'SIMULATED_FAILURE' });
    await expect(call<OfficeData>(`GET ${API}/office`)).resolves.toMatchObject({ candidates: 3 });
  });
  it('빈 시나리오: 라우팅 후보가 없어 모든 지시가 대상 없음', async () => {
    const { call } = setup('empty');
    expect((await call<OfficeData>(`GET ${API}/office`)).candidates).toBe(0);
    const s = await call<Session>(`POST ${API}/sessions`, { instruction: SCHEDULE });
    expect(s.turns[0]).toMatchObject({ status: 'no-match', project: null, plan: [], route: { ranked: [], selectedId: null } });
  });
});

describe('세션 만들기', () => {
  it('지시 → 라우팅(점수) → 계획 4단계 → 승인 대기', async () => {
    const { call } = setup();
    const s = await call<Session>(`POST ${API}/sessions`, { instruction: `  ${SCHEDULE} ` });
    expect(s).toMatchObject({ id: 'ses-001', title: SCHEDULE, createdAt: NOW.toISOString(), updatedAt: NOW.toISOString() });
    const turn = s.turns[0];
    expect(turn).toMatchObject({ id: 'turn-001', instruction: SCHEDULE, status: 'planned', edited: false, runs: [] });
    expect(turn.route.selectedId).toBe('schedule-board');
    expect(turn.route.ranked[0].breakdown).toEqual({ keyword: 10, category: 3, stack: 0, context: 0 });
    expect(turn.project?.id).toBe('schedule-board');
    expect(turn.plan.map((p) => [p.agentId, p.tool])).toEqual([
      ['agent-analyst', 'read_manifest'],
      ['agent-builder', 'edit_files'],
      ['agent-qa', 'run_tests'],
      ['agent-reporter', 'write_report'],
    ]);
  });
  it('입력 검증', async () => {
    const { call } = setup();
    await expect(call(`POST ${API}/sessions`, { instruction: ' ' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'instruction:required' });
    await expect(call(`POST ${API}/sessions`, { instruction: '가'.repeat(301) })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'instruction:too-long',
    });
  });
  it('맞는 프로젝트가 없으면 대상 없음(no-match), 계획 없음', async () => {
    const { call } = setup();
    const s = await call<Session>(`POST ${API}/sessions`, { instruction: LUNCH });
    expect(s.turns[0]).toMatchObject({ status: 'no-match', project: null, plan: [] });
    expect(s.turns[0].route.ranked).toHaveLength(3);
  });
  it('조회·목록 정렬(최근 먼저, 같은 시각이면 id 역순)·없는 세션', async () => {
    const { call } = setup();
    await call(`POST ${API}/sessions`, { instruction: SCHEDULE });
    await call(`POST ${API}/sessions`, { instruction: LUNCH });
    expect((await call<OfficeData>(`GET ${API}/office`)).sessions.map((x) => [x.id, x.turns, x.status])).toEqual([
      ['ses-002', 1, 'no-match'],
      ['ses-001', 1, 'planned'],
    ]);
    expect((await call<Session>(`GET ${API}/sessions/ses-001`)).turns[0].id).toBe('turn-001');
    await expect(call(`GET ${API}/sessions/ses-999`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('세션 이어가기', () => {
  it('승인 대기 중인 지시가 있으면 이어 지시할 수 없다', async () => {
    const { call } = setup();
    await call(`POST ${API}/sessions`, { instruction: SCHEDULE });
    await expect(call(`POST ${API}/sessions/ses-001/turns`, { instruction: FOLLOW_UP })).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
  it('끝난 턴 뒤의 이어 지시는 이전 대상이 세션 맥락 점수(3)로 반영된다', async () => {
    const { call, store } = setup();
    await call(`POST ${API}/sessions`, { instruction: SCHEDULE });
    const st = (await store.get<AoState>(STATE_KEY))!;
    st.sessions[0].turns[0].status = 'done';
    await store.set(STATE_KEY, st);
    const s = await call<Session>(`POST ${API}/sessions/ses-001/turns`, { instruction: FOLLOW_UP });
    expect(s.turns.map((x) => x.id)).toEqual(['turn-001', 'turn-002']);
    expect(s.turns[1]).toMatchObject({ status: 'planned', route: { selectedId: 'schedule-board' } });
    expect(s.turns[1].route.ranked[0].breakdown.context).toBe(3);
  });
  it('맥락이 없는 새 세션에서 같은 말은 대상 없음', async () => {
    const { call } = setup();
    expect((await call<Session>(`POST ${API}/sessions`, { instruction: FOLLOW_UP })).turns[0].status).toBe('no-match');
  });
});
