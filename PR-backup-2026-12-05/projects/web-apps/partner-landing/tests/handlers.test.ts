import { describe, expect, it } from 'vitest';
import { DEMO_META_KEY } from '@shared/demo-kit/DemoProvider';
import { API, type PlState, type ReferralManager, type StatsData, type Visit } from '../domain';
import { initialState } from '../generator';
import { STATE_KEY, worldFor } from '../handlers';
import { setup } from './api-helpers';
import { NOW, VALID_FORM } from './helpers';

describe('담당자', () => {
  it('첫 조회에서 합성 세계로 상태를 만들고 저장한다', async () => {
    const { call, store } = setup();
    const managers = await call<ReferralManager[]>(`GET ${API}/managers`);
    expect(managers).toEqual(initialState(worldFor(42, 'normal'), NOW.toISOString()).managers);
    expect((await store.get<PlState>(STATE_KEY))?.seed).toBe(42);
  });
  // 저장소는 키트(DemoProvider)가 시드·시나리오를 바꿀 때마다 먼저 비운다. 그래서 seed·scenario 가 다른 상태·메타는
  // 이전 API 인스턴스의 늦은 요청뿐이다: 새 세계를 덮어쓰지 않고 INVALID_STATE 로 거부한다(다른 데모와 같은 규칙).
  it('다른 시드로 저장된 상태가 있으면 거부하고 그 상태를 건드리지 않는다', async () => {
    const { call, store } = setup();
    const other = initialState(worldFor(7, 'normal'), NOW.toISOString());
    await store.set(STATE_KEY, other);
    await expect(call(`GET ${API}/managers`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`POST ${API}/managers`, { name: 'Sample Owner' })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`GET ${API}/stats`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get<PlState>(STATE_KEY)).toEqual(other);
  });
  it('키트 메타가 다른 시드·시나리오면(비운 뒤 새 세계로 바뀐 저장소) 상태를 새로 만들지 않고 거부한다', async () => {
    const { call, store } = setup();
    await store.set(DEMO_META_KEY, { seed: 9, scenario: 'normal' });
    await expect(call(`GET ${API}/managers`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`POST ${API}/traffic`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get(STATE_KEY)).toBeUndefined();
    await store.set(DEMO_META_KEY, { seed: 42, scenario: 'normal' });
    await call(`GET ${API}/managers`);
    expect((await store.get<PlState>(STATE_KEY))?.seed).toBe(42);
  });
  it('등록 → 결정적 코드, 중복·빈 이름 거부, 삭제', async () => {
    const { call } = setup('empty');
    const m = await call<ReferralManager>(`POST ${API}/managers`, { name: 'Sample Owner' });
    expect(m).toEqual({ code: 'sample-owner-01', name: 'Sample Owner', createdAt: NOW.toISOString(), source: 'manual' });
    await expect(call(`POST ${API}/managers`, { name: 'sample owner' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'name:duplicate' });
    await expect(call(`POST ${API}/managers`, {})).rejects.toMatchObject({ code: 'VALIDATION', message: 'name:required' });
    await call(`DELETE ${API}/managers/sample-owner-01`);
    expect(await call(`GET ${API}/managers`)).toEqual([]);
    await expect(call(`DELETE ${API}/managers/sample-owner-01`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await call<ReferralManager>(`POST ${API}/managers`, { name: 'Sample Owner' })).code).toBe('sample-owner-02');
  });
});

describe('방문 기록과 통계', () => {
  it('?ref= 방문은 오늘 날짜로 기록되어 담당자·언어 통계에 반영된다', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/managers`, { name: 'Sample Owner' });
    const v = await call<Visit>(`POST ${API}/visits`, { ref: 'sample-owner-01', lang: 'ja' });
    expect(v).toEqual({ id: 'visit-0001', date: '2026-06-30', ref: 'sample-owner-01', lang: 'ja', origin: 'live' });
    // 검토 반영: 추천 신청은 기록한 방문 id 를 함께 보낸다(코드는 서버가 그 방문에서 정한다).
    await call(`POST ${API}/applications`, { ...VALID_FORM, visitId: v.id, ref: 'sample-owner-01', lang: 'ja' });
    const st = await call<StatsData>(`GET ${API}/stats`);
    expect(st.totals).toEqual({ visits: 1, applications: 1, attributed: 1, rate: 1 });
    expect(st.byManager[0]).toMatchObject({ code: 'sample-owner-01', name: 'Sample Owner', visits: 1, applications: 1 });
    expect(st.byLang.find((l) => l.lang === 'ja')).toMatchObject({ visits: 1, applications: 1 });
  });
  // 코디네이터 결정(2026-11-30): 형식이 틀린 코드는 무시하고 직접 방문으로 센다(방문자는 랜딩을 그대로 본다). 언어 오류만 거부.
  it('형식이 틀린 코드는 직접 방문으로 기록하고, 잘못된 언어는 거부', async () => {
    const { call } = setup('empty');
    for (const ref of ['Bad Code', 42, null, undefined]) {
      expect((await call<Visit>(`POST ${API}/visits`, { ref, lang: 'ko' })).ref).toBeNull();
    }
    const st = await call<StatsData>(`GET ${API}/stats`);
    expect(st.totals).toEqual({ visits: 4, applications: 0, attributed: 0, rate: null });
    expect(st.byManager).toEqual([{ code: null, name: null, registered: false, visits: 4, applications: 0, rate: null }]);
    await expect(call(`POST ${API}/visits`, { ref: 'ok-01', lang: 'fr' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'lang:invalid' });
  });
  it('신청 검증 실패는 저장하지 않는다, 코드 없는 신청은 직접 유입', async () => {
    const { call } = setup('empty');
    await expect(call(`POST ${API}/applications`, { ...VALID_FORM, email: '', lang: 'ko' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'email:required',
    });
    const { id } = await call<{ id: string }>(`POST ${API}/applications`, { ...VALID_FORM, lang: 'ko' });
    expect(id).toBe('app-0001');
    const st = await call<StatsData>(`GET ${API}/stats`);
    expect(st.totals).toEqual({ visits: 0, applications: 1, attributed: 0, rate: null });
    expect(st.byManager).toEqual([{ code: null, name: null, registered: false, visits: 0, applications: 1, rate: null }]);
  });
});

describe('가상 트래픽', () => {
  it('담당자가 없으면 거부, 있으면 결정적으로 추가', async () => {
    const a = setup('empty');
    await expect(a.call(`POST ${API}/traffic`)).rejects.toMatchObject({ code: 'VALIDATION', message: 'managers:none' });
    const runs = await Promise.all(
      [setup(), setup()].map(async ({ call }) => {
        await call(`POST ${API}/traffic`);
        return (await call<StatsData>(`GET ${API}/stats`)).totals;
      }),
    );
    expect(runs[0]).toEqual(runs[1]);
    const b = setup();
    const before = (await b.call<StatsData>(`GET ${API}/stats`)).totals.visits;
    const r = await b.call<{ batch: number; visits: number }>(`POST ${API}/traffic`);
    expect(r.batch).toBe(1);
    expect((await b.call<StatsData>(`GET ${API}/stats`)).totals.visits).toBe(before + r.visits);
  });
});

describe('시나리오', () => {
  it('오류: 통계 첫 조회와 신청 첫 제출이 한 번씩 실패하고, 다시 하면 성공', async () => {
    const { call } = setup('error');
    await expect(call(`GET ${API}/stats`)).rejects.toMatchObject({ code: 'SIMULATED_FAILURE' });
    await expect(call<StatsData>(`GET ${API}/stats`)).resolves.toMatchObject({ today: '2026-06-30' });
    await expect(call(`POST ${API}/applications`, { ...VALID_FORM, lang: 'en' })).rejects.toMatchObject({ code: 'SIMULATED_FAILURE' });
    await expect(call(`POST ${API}/applications`, { ...VALID_FORM, lang: 'en' })).resolves.toMatchObject({ id: expect.stringMatching(/^app-\d{4}$/) });
  });
  it('빈 시나리오: 방문·신청 0, 전환율 없음', async () => {
    const { call } = setup('empty');
    const st = await call<StatsData>(`GET ${API}/stats`);
    expect(st.totals).toEqual({ visits: 0, applications: 0, attributed: 0, rate: null });
    expect(st.byManager).toEqual([]);
  });
  it('동시 요청도 순번이 겹치지 않는다(직렬화)', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/managers`, { name: 'Sample Owner' });
    const visits = await Promise.all(Array.from({ length: 5 }, () => call<Visit>(`POST ${API}/visits`, { ref: 'sample-owner-01', lang: 'ko' })));
    expect(new Set(visits.map((v) => v.id)).size).toBe(5);
  });
});

describe('서버 쪽 검증(추가)', () => {
  it('방문: 발급한 적 없는 코드·삭제한 담당자의 코드도 기록되어 등록되지 않은 코드 행으로 센다', async () => {
    const { call, store } = setup('empty');
    expect((await call<Visit>(`POST ${API}/visits`, { ref: 'never-issued-01', lang: 'ko' })).ref).toBe('never-issued-01');
    await call(`POST ${API}/managers`, { name: 'Sample Owner' });
    await call(`DELETE ${API}/managers/sample-owner-01`);
    const v = await call<Visit>(`POST ${API}/visits`, { ref: 'sample-owner-01', lang: 'en' });
    expect(v.ref).toBe('sample-owner-01');
    const st = await call<StatsData>(`GET ${API}/stats`);
    expect(st.byManager).toEqual([
      { code: 'never-issued-01', name: null, registered: false, retired: false, visits: 1, applications: 0, rate: 0 },
      { code: 'sample-owner-01', name: null, registered: false, retired: true, visits: 1, applications: 0, rate: 0 },
    ]);
    expect((await store.get<PlState>(STATE_KEY))?.visits).toHaveLength(2);
  });
  it('방문·신청의 날짜·출처·id 는 서버가 정한다(보낸 값 무시)', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/managers`, { name: 'Sample Owner' });
    const v = await call<Visit>(`POST ${API}/visits`, { ref: 'sample-owner-01', lang: 'ko', date: '2020-01-01', origin: 'synthetic', id: 'visit-9999' });
    expect(v).toEqual({ id: 'visit-0001', date: '2026-06-30', ref: 'sample-owner-01', lang: 'ko', origin: 'live' });
    const { id } = await call<{ id: string }>(`POST ${API}/applications`, {
      ...VALID_FORM,
      visitId: v.id,
      lang: 'ko',
      date: '2020-01-01',
      origin: 'synthetic',
      id: 'app-9999',
    });
    expect(id).toBe('app-0001');
    const st = await call<StatsData>(`GET ${API}/stats`);
    expect(st.byDay[st.byDay.length - 1]).toEqual({ date: '2026-06-30', visits: 1, applications: 1 });
  });
  it('신청의 방문 연결: 형식 오류·없는 방문·오늘이 아닌 방문·코드 불일치·방문 없는 코드는 거부하고 저장하지 않는다', async () => {
    const { call, store } = setup();
    await call(`GET ${API}/managers`);
    const s = (await store.get<PlState>(STATE_KEY))!;
    const old = s.visits.find((v) => v.date !== '2026-06-30')!;
    const v = await call<Visit>(`POST ${API}/visits`, { ref: 'demo-manager-a-01', lang: 'ko' });
    const post = (extra: Record<string, unknown>) => call(`POST ${API}/applications`, { ...VALID_FORM, lang: 'ko', ...extra });
    await expect(post({ visitId: 42 })).rejects.toMatchObject({ code: 'VALIDATION', message: 'visit:invalid' });
    await expect(post({ visitId: 'Visit 1' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'visit:invalid' });
    await expect(post({ visitId: 'visit-9999' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'visit:not-found' });
    await expect(post({ visitId: old.id })).rejects.toMatchObject({ code: 'VALIDATION', message: 'visit:not-today' });
    await expect(post({ visitId: v.id, ref: 'demo-manager-b-02' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'visit:ref-mismatch' });
    await expect(post({ visitId: v.id, ref: 'Bad Code' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'ref:invalid' });
    await expect(post({ ref: 'demo-manager-a-01' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'ref:no-visit' });
    await expect(post({ ref: 42 })).rejects.toMatchObject({ code: 'VALIDATION', message: 'ref:invalid' });
    await expect(post({ visitId: v.id, lang: 'xx' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'lang:invalid' });
    expect((await store.get<PlState>(STATE_KEY))!.applications).toHaveLength(s.applications.length);
  });
  it('한 방문에는 신청 하나만 연결된다: 같은 방문으로 두 번째 신청은 거부, 전환율은 100% 를 넘지 않는다', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/managers`, { name: 'Sample Owner' });
    const v = await call<Visit>(`POST ${API}/visits`, { ref: 'sample-owner-01', lang: 'ko' });
    expect((await call<{ id: string }>(`POST ${API}/applications`, { ...VALID_FORM, visitId: v.id, lang: 'ko' })).id).toBe('app-0001');
    await expect(call(`POST ${API}/applications`, { ...VALID_FORM, visitId: v.id, lang: 'ko' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'visit:used' });
    await expect(call(`POST ${API}/applications`, { ...VALID_FORM, visitId: v.id, lang: 'ko' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'visit:used' });
    const st = await call<StatsData>(`GET ${API}/stats`);
    expect(st.totals).toEqual({ visits: 1, applications: 1, attributed: 1, rate: 1 });
    expect([...st.byManager, ...st.byLang].every((r) => r.rate === null || r.rate <= 1)).toBe(true);
  });
  it('방문 뒤 랜딩 언어를 바꿔 신청해도 언어 행에는 방문 언어로 센다', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/managers`, { name: 'Sample Owner' });
    const v = await call<Visit>(`POST ${API}/visits`, { ref: 'sample-owner-01', lang: 'ko' });
    await call(`POST ${API}/applications`, { ...VALID_FORM, visitId: v.id, lang: 'ja' });
    const st = await call<StatsData>(`GET ${API}/stats`);
    expect(st.byLang.find((l) => l.lang === 'ko')).toEqual({ lang: 'ko', visits: 1, applications: 1, rate: 1 });
    expect(st.byLang.find((l) => l.lang === 'ja')).toEqual({ lang: 'ja', visits: 0, applications: 0, rate: null });
  });
  it('삭제한 담당자·발급한 적 없는 코드의 방문으로 온 신청도 받고, 통계 행에 retired 로 구분한다', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/managers`, { name: 'Sample Owner' });
    const retired = await call<Visit>(`POST ${API}/visits`, { ref: 'sample-owner-01', lang: 'en' });
    await call(`DELETE ${API}/managers/sample-owner-01`);
    const unknown = await call<Visit>(`POST ${API}/visits`, { ref: 'never-issued-01', lang: 'ko' });
    await call(`POST ${API}/applications`, { ...VALID_FORM, visitId: retired.id, lang: 'en' });
    await call(`POST ${API}/applications`, { ...VALID_FORM, visitId: unknown.id, ref: 'never-issued-01', lang: 'ko' });
    const st = await call<StatsData>(`GET ${API}/stats`);
    expect(st.byManager).toEqual([
      { code: 'never-issued-01', name: null, registered: false, retired: false, visits: 1, applications: 1, rate: 1 },
      { code: 'sample-owner-01', name: null, registered: false, retired: true, visits: 1, applications: 1, rate: 1 },
    ]);
  });
  it('코드 없는(직접) 방문에 연결한 신청은 직접 유입이고 방문은 한 번만 쓴다', async () => {
    const { call } = setup('empty');
    const d = await call<Visit>(`POST ${API}/visits`, { lang: 'ko' });
    expect((await call<{ id: string }>(`POST ${API}/applications`, { ...VALID_FORM, visitId: d.id, lang: 'ko' })).id).toBe('app-0001');
    await expect(call(`POST ${API}/applications`, { ...VALID_FORM, visitId: d.id, lang: 'ko' })).rejects.toMatchObject({ message: 'visit:used' });
    const st = await call<StatsData>(`GET ${API}/stats`);
    expect(st.totals).toEqual({ visits: 1, applications: 1, attributed: 0, rate: null });
    expect(st.byManager).toEqual([{ code: null, name: null, registered: false, visits: 1, applications: 1, rate: null }]);
  });
  it('담당자: 최대 인원 초과는 too-many, 모르는 코드 삭제는 NOT_FOUND 이고 상태를 바꾸지 않는다', async () => {
    const { call, store } = setup('empty');
    for (let i = 0; i < 30; i++) await call(`POST ${API}/managers`, { name: `Owner ${i}` });
    await expect(call(`POST ${API}/managers`, { name: 'One More' })).rejects.toMatchObject({ code: 'VALIDATION', message: 'name:too-many' });
    const before = await store.get<PlState>(STATE_KEY);
    await expect(call(`DELETE ${API}/managers/no-such-01`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect(await store.get<PlState>(STATE_KEY)).toEqual(before);
    const codes = (await call<ReferralManager[]>(`GET ${API}/managers`)).map((m) => m.code);
    expect(new Set(codes).size).toBe(30);
  });
  it('통계는 기록을 자르지 않는다: 가상 트래픽을 여러 번 더해도 합계 = 기간 안 방문 수', async () => {
    const { call, store } = setup();
    for (let i = 0; i < 12; i++) await call(`POST ${API}/traffic`);
    const s = (await store.get<PlState>(STATE_KEY))!;
    const st = await call<StatsData>(`GET ${API}/stats`);
    expect(st.totals.visits).toBe(s.visits.length);
    expect(st.byManager.reduce((n, m) => n + m.visits, 0)).toBe(s.visits.length);
    expect(st.byDay.reduce((n, d) => n + d.applications, 0)).toBe(s.applications.length);
  });
});
