import { describe, expect, it } from 'vitest';
import { callApi } from '@shared/demo-kit/callApi';
import { DEMO_META_KEY } from '@shared/demo-kit/DemoProvider';
import { createMockLLM } from '@shared/engine/llm';
import { createMockApi } from '@shared/mock-api/router';
import { createMemoryStore } from '@shared/mock-api/store';
import { API, COLLECT_BATCH, type CollectResult, type Lead, type LeadsData, type PoState, type ScreenResult } from '../domain';
import { chooseHook, HOME_CHANNEL, PERSONALIZE_TASK, TRANSLATE_TASK } from '../drafting';
import { initialState, POOL_SIZE } from '../generator';
import { registerPartnerOutreach, STATE_KEY, worldFor } from '../handlers';
import { classifyMatch, matchPartner } from '../matching';
import { renderMail } from '../templates';
import { collectAll, leadsOf, prepared, setup, type Call } from './api-helpers';
import { FAST_API, FAST_LLM, NOW } from './helpers';

const leadOf = async (call: Call, id: string): Promise<Lead> => (await leadsOf(call)).find((l) => l.id === id)!;

describe('후보 조회·수집', () => {
  it('첫 조회: 후보 없음, 풀 24건 대기, dry-run 기본', async () => {
    const { call, store } = setup();
    expect(await call<LeadsData>(`GET ${API}/leads`)).toEqual({
      leads: [], today: '2026-06-30', settings: { dryRun: true, dailyCap: 5 }, sentToday: 0, pendingPool: POOL_SIZE,
    });
    expect((await store.get<PoState>(STATE_KEY))?.seed).toBe(42);
  });
  // 저장소는 키트(DemoProvider)가 시드·시나리오를 바꿀 때마다 먼저 비운다. 그래서 seed·scenario 가 다른 상태·메타는
  // 이전 API 인스턴스의 늦은 요청뿐이다: 새 세계를 덮어쓰지 않고 INVALID_STATE 로 거부한다(다른 데모와 같은 규칙).
  it('다른 시드로 저장된 상태가 있으면 거부하고 그 상태를 건드리지 않는다', async () => {
    const { call, store } = setup();
    const other = { ...initialState(worldFor(7, 'normal')), pool: [] };
    await store.set(STATE_KEY, other);
    await expect(call(`GET ${API}/leads`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`POST ${API}/collect`, { runIndex: 1, attempt: 1 })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get<PoState>(STATE_KEY)).toEqual(other);
  });
  it('키트 메타가 다른 시드·시나리오면(비운 뒤 새 세계로 바뀐 저장소) 상태를 새로 만들지 않고 거부한다', async () => {
    const { call, store } = setup();
    await store.set(DEMO_META_KEY, { seed: 9, scenario: 'normal' });
    await expect(call(`GET ${API}/leads`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await store.get(STATE_KEY)).toBeUndefined();
    await store.set(DEMO_META_KEY, { seed: 42, scenario: 'normal' });
    await call(`GET ${API}/leads`);
    expect((await store.get<PoState>(STATE_KEY))?.seed).toBe(42);
  });
  it('한 번에 최대 8건씩 수집하고, 끝까지 모으면 풀이 빈다', async () => {
    const { call } = setup();
    const first = await call<CollectResult>(`POST ${API}/collect`, { runIndex: 1, attempt: 1 });
    expect(first.imported + first.duplicates).toBe(COLLECT_BATCH);
    expect(first.remaining).toBe(POOL_SIZE - COLLECT_BATCH);
    const rest = await collectAll(call);
    expect(first.imported + first.duplicates + rest.imported + rest.duplicates).toBe(POOL_SIZE);
    const leads = await leadsOf(call);
    expect(leads).toHaveLength(first.imported + rest.imported);
    expect(leads.every((l) => l.status === 'collected' && /^cand-\d{3}$/.test(l.id))).toBe(true);
    expect(await call<CollectResult>(`POST ${API}/collect`, { runIndex: 9, attempt: 1 })).toEqual({ imported: 0, duplicates: 0, remaining: 0 });
  });
  it('잘못된 실행 번호는 VALIDATION', async () => {
    const { call } = setup();
    await expect(call(`POST ${API}/collect`, { runIndex: 0, attempt: 1 })).rejects.toMatchObject({ code: 'VALIDATION' });
  });
  it('실행 번호는 number 타입 정수만 받고, 거부된 요청은 풀을 소비하지 않는다', async () => {
    const { call } = setup();
    await expect(call(`POST ${API}/collect`, { runIndex: '1', attempt: 1 })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(call(`POST ${API}/collect`, { runIndex: 1.5, attempt: 1 })).rejects.toMatchObject({ code: 'VALIDATION' });
    await expect(call(`POST ${API}/collect`)).rejects.toMatchObject({ code: 'VALIDATION' });
    expect((await call<LeadsData>(`GET ${API}/leads`)).pendingPool).toBe(POOL_SIZE);
  });
  it('오류 시나리오: 다른 소스에서 온 같은 후보는 중복으로 건너뛴다', async () => {
    const { call } = setup('error');
    const r = await collectAll(call);
    expect(r.duplicates).toBeGreaterThanOrEqual(POOL_SIZE / 6);
    expect(r.imported + r.duplicates).toBe(POOL_SIZE + POOL_SIZE / 6);
    expect((await leadsOf(call)).some((l) => l.id.endsWith('-dup'))).toBe(false);
  });
  it('정상 시나리오: 데이터 추가를 여러 번 해도 수집에서 중복으로 건너뛰는 후보가 없다', async () => {
    const { call } = setup();
    for (let i = 0; i < 8; i++) await call(`POST ${API}/sources/add`);
    expect(await collectAll(call)).toEqual({ imported: POOL_SIZE + 8, duplicates: 0 });
  });
  it('글자·숫자가 없는 이름(빈 이름 키)끼리는 중복으로 보지 않고, 흔한 단어만 있는 이름은 그 단어로 비교한다', async () => {
    const { call, store } = setup('empty');
    await call(`GET ${API}/leads`);
    const s = (await store.get<PoState>(STATE_KEY))!;
    const c = (id: string, name: string) => ({ id, name, source: 'directory' as const, region: 'KR' as const, contentType: 'Game' as const, contact: null });
    s.pool = [c('cand-001', '★'), c('cand-002', '☆'), c('cand-003', 'Studio'), c('cand-004', 'STUDIO'), c('cand-005', '별빛-07'), c('cand-006', '별빛 07')];
    await store.set(STATE_KEY, s);
    expect(await call<CollectResult>(`POST ${API}/collect`, { runIndex: 1, attempt: 1 })).toEqual({ imported: 4, duplicates: 2, remaining: 0 });
    expect((await leadsOf(call)).map((l) => l.id)).toEqual(['cand-001', 'cand-002', 'cand-003', 'cand-005']);
  });
  it('빈 시나리오: 후보 없음, 데이터 추가로 풀에 1건', async () => {
    const { call } = setup('empty');
    expect((await call<LeadsData>(`GET ${API}/leads`)).pendingPool).toBe(0);
    expect(await call<CollectResult>(`POST ${API}/collect`, { runIndex: 1, attempt: 1 })).toEqual({ imported: 0, duplicates: 0, remaining: 0 });
    expect(await call<{ id: string }>(`POST ${API}/sources/add`)).toMatchObject({ id: 'extra-001' });
    expect((await call<LeadsData>(`GET ${API}/leads`)).pendingPool).toBe(1);
  });
});

describe('제외 매칭', () => {
  it('기존 파트너와 일치하면 제외, 아니면 초안 대기(유사하면 확인 필요로 집계)', async () => {
    const { call } = setup();
    await collectAll(call);
    const r = await call<ScreenResult>(`POST ${API}/screen`);
    const leads = await leadsOf(call);
    const partners = initialState(worldFor(42, 'normal')).partners;
    const expected = leads.map((l) => classifyMatch(matchPartner({ name: l.name, email: l.contact?.email ?? null }, partners)));
    expect(leads.map((l) => l.status)).toEqual(expected.map((c) => (c === 'exclude' ? 'excluded' : 'ready')));
    expect(r).toEqual({
      excluded: expected.filter((c) => c === 'exclude').length,
      ready: expected.filter((c) => c !== 'exclude').length,
      review: expected.filter((c) => c === 'review').length,
    });
    expect(r.excluded).toBeGreaterThan(0);
    expect(leads.filter((l) => l.status === 'excluded').every((l) => l.excludedBy === 'match')).toBe(true);
    expect(await call<ScreenResult>(`POST ${API}/screen`)).toEqual({ excluded: 0, ready: 0, review: 0 });
  });
});

describe('연락처(최소 수집)', () => {
  it('example.com 주소와 지원 언어만 저장한다', async () => {
    const { call } = await prepared();
    await expect(call(`PUT ${API}/leads/extra-004/contact`, { email: 'someone@example.org', language: 'en' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'email:invalid-email',
    });
    await expect(call(`PUT ${API}/leads/extra-004/contact`, { email: 'hello@example.com', language: 'fr' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'language:invalid-language',
    });
    const lead = await call<Lead>(`PUT ${API}/leads/extra-004/contact`, { email: 'Hello@Example.com', language: 'ja' });
    expect(lead.contact).toEqual({ email: 'hello@example.com', language: 'ja' });
  });
  it('기존 파트너의 주소를 넣으면 서버가 다시 매칭해 제외한다(보낸 값만 믿지 않음)', async () => {
    const { call } = setup();
    await collectAll(call);
    await call(`POST ${API}/screen`);
    const partner = initialState(worldFor(42, 'normal')).partners[0];
    const target = (await leadsOf(call)).find((l) => l.status === 'ready' && l.match === null)!;
    expect(target, '매칭 없는 초안 대기 후보가 하나는 있어야 한다').toBeDefined();
    const lead = await call<Lead>(`PUT ${API}/leads/${target.id}/contact`, { email: partner.email, language: 'en' });
    expect(lead).toMatchObject({ status: 'excluded', excludedBy: 'match', match: { partnerName: partner.name, score: 1, by: 'email' } });
  });
  it('매칭 전(수집됨)에는 바꿀 수 없고, 없는 후보는 NOT_FOUND', async () => {
    const { call } = setup('empty');
    await call(`POST ${API}/sources/add`);
    await call(`POST ${API}/collect`, { runIndex: 1, attempt: 1 });
    await expect(call(`PUT ${API}/leads/extra-001/contact`, { email: 'hello@example.com', language: 'en' })).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await expect(call(`PUT ${API}/leads/none/contact`, { email: 'hello@example.com', language: 'en' })).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('AI 초안(시뮬레이션)', () => {
  it('연락처 언어로 템플릿을 채워 초안을 만들고, 요청한 언어로 다시 만들 수 있다', async () => {
    const { call } = await prepared();
    const before = await leadOf(call, 'extra-001');
    const hook = chooseHook({ name: before.name, source: before.source, region: before.region, contentType: before.contentType });
    const lead = await call<Lead>(`POST ${API}/leads/extra-001/draft`);
    const mail = renderMail(before.contact!.language, { partner: before.name, contentType: before.contentType, hook, channel: HOME_CHANNEL });
    expect(lead).toMatchObject({
      status: 'drafted',
      draft: { language: before.contact!.language, subject: mail.subject, body: mail.body, hook, edited: false, generatedAt: NOW.toISOString() },
    });
    const ja = await call<Lead>(`POST ${API}/leads/extra-001/draft`, { language: 'ja' });
    expect(ja.draft).toMatchObject({
      language: 'ja',
      subject: renderMail('ja', { partner: before.name, contentType: before.contentType, hook, channel: HOME_CHANNEL }).subject,
    });
  });
  it('AI 시뮬레이션 응답의 모양이 틀리면 초안을 저장하지 않고 INVALID_OUTPUT', async () => {
    const store = createMemoryStore();
    const api = createMockApi({ seed: 42, scenario: 'empty', store, ...FAST_API });
    const llm = createMockLLM({ seed: 42, ...FAST_LLM });
    llm.register(PERSONALIZE_TASK, () => ({ output: 'x', data: { hook: 'not-a-hook' } }));
    llm.register(TRANSLATE_TASK, () => ({ output: 'x', data: { subject: 'S', body: 'B' } }));
    registerPartnerOutreach(api, { llm, now: () => NOW });
    const call = <T>(spec: string, body?: unknown) => callApi<T>(api, spec, body);
    await call(`POST ${API}/sources/add`);
    await call(`POST ${API}/collect`, { runIndex: 1, attempt: 1 });
    await call(`POST ${API}/screen`);
    await expect(call(`POST ${API}/leads/extra-001/draft`)).rejects.toMatchObject({ code: 'INVALID_OUTPUT' });
    expect(await leadOf(call, 'extra-001')).toMatchObject({ status: 'ready', draft: null });
  });
  it('연락처 없음·잘못된 언어·제외된 후보', async () => {
    const { call } = await prepared();
    await expect(call(`POST ${API}/leads/extra-004/draft`)).rejects.toMatchObject({ code: 'NO_CONTACT' });
    await expect(call(`POST ${API}/leads/extra-001/draft`, { language: 'fr' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'language:invalid-language',
    });
    await call(`POST ${API}/leads/extra-002/skip`);
    await expect(call(`POST ${API}/leads/extra-002/draft`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
  it('사람 수정: 바뀐 내용만 저장하고 수정 표시, 빈 제목은 VALIDATION', async () => {
    const { call } = await prepared();
    const drafted = await call<Lead>(`POST ${API}/leads/extra-001/draft`);
    const same = await call<Lead>(`PUT ${API}/leads/extra-001/draft`, { subject: drafted.draft!.subject, body: drafted.draft!.body });
    expect(same.draft!.edited).toBe(false);
    const edited = await call<Lead>(`PUT ${API}/leads/extra-001/draft`, { subject: 'Edited subject', body: drafted.draft!.body });
    expect(edited.draft).toMatchObject({ subject: 'Edited subject', edited: true });
    await expect(call(`PUT ${API}/leads/extra-001/draft`, { subject: '', body: 'x' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'subject:required',
    });
    await expect(call(`PUT ${API}/leads/extra-002/draft`, { subject: 'a', body: 'b' })).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
});

describe('초안 덮어쓰기·언어 변경', () => {
  it('사람이 고친 초안은 overwrite: true 없이 다시 만들지 않는다', async () => {
    const { call } = await prepared();
    const drafted = await call<Lead>(`POST ${API}/leads/extra-001/draft`);
    await call(`PUT ${API}/leads/extra-001/draft`, { subject: 'Edited subject', body: drafted.draft!.body });
    await expect(call(`POST ${API}/leads/extra-001/draft`)).rejects.toMatchObject({ code: 'DRAFT_EDITED' });
    expect((await leadOf(call, 'extra-001')).draft).toMatchObject({ subject: 'Edited subject', edited: true });
    await expect(call(`POST ${API}/leads/extra-001/draft`, { overwrite: 'yes' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'overwrite:invalid',
    });
    const again = await call<Lead>(`POST ${API}/leads/extra-001/draft`, { overwrite: true });
    expect(again.draft).toMatchObject({ subject: drafted.draft!.subject, edited: false });
  });
  it('연락처 언어를 바꾸면 이전 언어 초안은 다시 만들 때까지 승인할 수 없다', async () => {
    const { call } = await prepared();
    const drafted = await call<Lead>(`POST ${API}/leads/extra-001/draft`);
    const other = drafted.draft!.language === 'ja' ? 'zh' : 'ja';
    const changed = await call<Lead>(`PUT ${API}/leads/extra-001/contact`, { email: drafted.contact!.email, language: other });
    expect(changed.draft).toMatchObject({ language: drafted.draft!.language, stale: true });
    await expect(call(`POST ${API}/leads/extra-001/approve`)).rejects.toMatchObject({ code: 'DRAFT_STALE' });
    const redrafted = await call<Lead>(`POST ${API}/leads/extra-001/draft`);
    expect(redrafted.draft).toMatchObject({ language: other });
    expect(redrafted.draft!.stale).toBeFalsy();
    expect(await call<Lead>(`POST ${API}/leads/extra-001/approve`)).toMatchObject({ status: 'approved' });
  });
  it('언어를 초안 언어로 되돌리면 다시 승인할 수 있다', async () => {
    const { call } = await prepared();
    const drafted = await call<Lead>(`POST ${API}/leads/extra-001/draft`);
    const lang = drafted.draft!.language;
    await call(`PUT ${API}/leads/extra-001/contact`, { email: drafted.contact!.email, language: lang === 'ja' ? 'zh' : 'ja' });
    const back = await call<Lead>(`PUT ${API}/leads/extra-001/contact`, { email: drafted.contact!.email, language: lang });
    expect(back.draft!.stale).toBe(false);
    expect(await call<Lead>(`POST ${API}/leads/extra-001/approve`)).toMatchObject({ status: 'approved' });
  });
});

describe('승인·제외', () => {
  it('초안이 있어야 승인, 승인 순서대로 번호, 승인한 후보도 제외(보류)할 수 있다', async () => {
    const { call } = await prepared();
    await expect(call(`POST ${API}/leads/extra-001/approve`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    await call(`POST ${API}/leads/extra-002/draft`);
    await call(`POST ${API}/leads/extra-001/draft`);
    expect(await call<Lead>(`POST ${API}/leads/extra-002/approve`)).toMatchObject({ status: 'approved', approvedSeq: 1 });
    expect(await call<Lead>(`POST ${API}/leads/extra-001/approve`)).toMatchObject({ status: 'approved', approvedSeq: 2 });
    await expect(call(`POST ${API}/leads/extra-001/approve`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(await call<Lead>(`POST ${API}/leads/extra-001/skip`)).toMatchObject({ status: 'excluded', excludedBy: 'manual', approvedSeq: null });
    await expect(call(`POST ${API}/leads/extra-001/skip`)).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
});

describe('설정·가상 날짜', () => {
  it('설정 검증과 저장, 다음 날', async () => {
    const { call } = setup();
    await expect(call(`PUT ${API}/settings`, { dryRun: 'no', dailyCap: 0 })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'dryRun:invalid,dailyCap:out-of-range',
    });
    expect(await call(`PUT ${API}/settings`, { dryRun: false, dailyCap: 3 })).toEqual({ dryRun: false, dailyCap: 3 });
    expect(await call(`POST ${API}/day/next`)).toEqual({ today: '2026-07-01' });
    expect(await call<LeadsData>(`GET ${API}/leads`)).toMatchObject({ today: '2026-07-01', settings: { dryRun: false, dailyCap: 3 } });
  });
});
