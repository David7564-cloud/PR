import { describe, expect, it } from 'vitest';
import { API, MAX_SEND_ATTEMPTS, type CleanupResult, type Lead, type LeadsData, type PoState, type QueueResult, type RepliesResult } from '../domain';
import { initialState } from '../generator';
import { STATE_KEY, worldFor } from '../handlers';
import { sendOutcome, willReply } from '../simulate';
import { collectAll, leadsOf, prepared, setup, type Call } from './api-helpers';

const run = (call: Call, runIndex: number, attempt = 1) => call<QueueResult>(`POST ${API}/queue/run`, { runIndex, attempt });

async function draftAndApprove(call: Call, ids: readonly string[]) {
  for (const id of ids) {
    await call(`POST ${API}/leads/${id}/draft`);
    await call(`POST ${API}/leads/${id}/approve`);
  }
}
const THREE = ['extra-001', 'extra-002', 'extra-003'] as const;

describe('발송 큐', () => {
  it('dry-run(기본): 보낼 대상만 보여 주고 상태를 바꾸지 않는다', async () => {
    const { call } = await prepared();
    await draftAndApprove(call, THREE);
    expect(await run(call, 1)).toEqual({ dryRun: true, planned: [...THREE], delivered: 0, bounced: 0, capLeft: 5, waiting: 3 });
    const data = await call<LeadsData>(`GET ${API}/leads`);
    expect(data.sentToday).toBe(0);
    expect(data.leads.filter((l) => l.status === 'approved')).toHaveLength(3);
  });
  it('시뮬레이션 발송: 일일 한도까지만 보내고, 다음 날 남은 건을 보낸다', async () => {
    const { call } = await prepared();
    await draftAndApprove(call, THREE);
    await call(`PUT ${API}/settings`, { dryRun: false, dailyCap: 2 });
    const emailOf = Object.fromEntries((await leadsOf(call)).map((l) => [l.id, l.contact?.email ?? '']));
    const r1 = await run(call, 1);
    const firstTwo = ['extra-001', 'extra-002'].map((id) => sendOutcome(42, 'empty', id, emailOf[id], 1));
    expect(r1).toMatchObject({ dryRun: false, planned: ['extra-001', 'extra-002'], capLeft: 0, waiting: 1 });
    expect(r1.delivered).toBe(firstTwo.filter((o) => o === 'delivered').length);
    expect(r1.bounced).toBe(2 - r1.delivered);
    expect(await run(call, 2)).toMatchObject({ planned: [], capLeft: 0, waiting: 1 });
    await call(`POST ${API}/day/next`);
    expect(await run(call, 3)).toMatchObject({ planned: ['extra-003'], waiting: 0 });
    const leads = await leadsOf(call);
    for (const id of THREE) {
      const l = leads.find((x) => x.id === id)!;
      expect(l.status, id).toBe(sendOutcome(42, 'empty', id, emailOf[id], 1) === 'delivered' ? 'sent' : 'bounced');
      expect(l.sendAttempts).toBe(1);
    }
    expect((await call<LeadsData>(`GET ${API}/leads`)).sentToday).toBe(1);
  });
  it('오류 시나리오: 1차 시도는 실패, 3번째 실행은 모든 시도 실패', async () => {
    const { call } = setup('error');
    await expect(run(call, 1, 1)).rejects.toMatchObject({ code: 'SIMULATED_TIMEOUT' });
    await expect(run(call, 1, 2)).resolves.toMatchObject({ dryRun: true });
    for (const attempt of [1, 2, 3]) await expect(run(call, 3, attempt)).rejects.toMatchObject({ code: 'SIMULATED_TIMEOUT' });
  });
  it('시뮬레이션 시간 초과로 실패한 시도는 상태를 바꾸지 않아 재시도해도 두 번 보내지 않는다', async () => {
    const { call } = setup('error');
    await call(`POST ${API}/sources/add`);
    await collectAll(call);
    await call(`POST ${API}/screen`);
    const id = (await leadsOf(call)).find((l) => l.status === 'ready' && l.contact !== null)!.id;
    await draftAndApprove(call, [id]);
    await call(`PUT ${API}/settings`, { dryRun: false, dailyCap: 10 });
    await expect(run(call, 1, 1)).rejects.toMatchObject({ code: 'SIMULATED_TIMEOUT' });
    const before = await call<LeadsData>(`GET ${API}/leads`);
    expect(before.sentToday).toBe(0);
    expect(before.leads.find((l) => l.id === id)).toMatchObject({ status: 'approved', sendAttempts: 0 });
    expect(await run(call, 1, 2)).toMatchObject({ planned: [id] });
    expect((await call<LeadsData>(`GET ${API}/leads`)).sentToday).toBe(1);
  });
  it('잘못된 실행 번호는 VALIDATION', async () => {
    const { call } = setup();
    await expect(call(`POST ${API}/queue/run`, { runIndex: 1, attempt: 0 })).rejects.toMatchObject({ code: 'VALIDATION' });
  });
});

describe('회신 확인·반송 정리', () => {
  it('회신은 발송된 건만 한 번씩 확인한다', async () => {
    const { call } = await prepared();
    await draftAndApprove(call, THREE);
    await call(`PUT ${API}/settings`, { dryRun: false, dailyCap: 5 });
    await run(call, 1);
    const sent = (await leadsOf(call)).filter((l) => l.status === 'sent').map((l) => l.id);
    expect(await call<RepliesResult>(`POST ${API}/replies/check`)).toEqual({ checked: sent.length, replied: sent.filter((id) => willReply(42, id)).length });
    expect(await call<RepliesResult>(`POST ${API}/replies/check`)).toEqual({ checked: 0, replied: 0 });
  });
  it('오류 시나리오: 첫 발송은 모두 반송 → 일시 반송은 재대기 후 전달, 영구 반송은 무효 → 주소를 고치면 초안 단계로', async () => {
    const { call } = setup('error');
    await collectAll(call);
    await call(`POST ${API}/screen`);
    const readyLeads = (await leadsOf(call)).filter((l) => l.status === 'ready' && l.contact !== null);
    const ready = readyLeads.map((l) => l.id);
    const emailOf = Object.fromEntries(readyLeads.map((l) => [l.id, l.contact!.email]));
    const isHard = (id: string) => sendOutcome(42, 'error', id, emailOf[id], 1) === 'hard-bounce';
    const hardId = ready.find(isHard);
    expect(hardId, '영구 반송 후보가 하나는 있어야 한다').toBeDefined();
    const ids = [hardId!, ...ready.filter((id) => !isHard(id)).slice(0, 2)];
    expect(ids).toHaveLength(3);
    await draftAndApprove(call, ids);
    await call(`PUT ${API}/settings`, { dryRun: false, dailyCap: 10 });

    expect(await run(call, 1, 2)).toMatchObject({ delivered: 0, bounced: 3 });
    expect(await call<CleanupResult>(`POST ${API}/bounces/cleanup`)).toEqual({ requeued: 2, invalidated: 1 });
    expect(await run(call, 2, 2)).toMatchObject({ delivered: 2, bounced: 0, waiting: 0 });
    const leads = await leadsOf(call);
    expect(ids.map((id) => leads.find((l) => l.id === id)!.status)).toEqual(['invalid', 'sent', 'sent']);
    expect(await call<CleanupResult>(`POST ${API}/bounces/cleanup`)).toEqual({ requeued: 0, invalidated: 0 });

    // 반송된 주소 그대로는 받지 않는다(같은 영구 반송 반복 방지).
    await expect(call(`PUT ${API}/leads/${hardId}/contact`, { email: emailOf[hardId!], language: 'en' })).rejects.toMatchObject({
      code: 'VALIDATION',
      message: 'email:unchanged',
    });
    // 새 주소는 새 결과를 뽑는다: 영구 반송이 아닌 주소를 골라 고치면 결국 전달된다(오류 시나리오는 1차 시도가 일시 반송).
    const newEmail = Array.from({ length: 20 }, (_, n) => `fixed.address.${n}@example.com`).find(
      (e) => sendOutcome(42, 'error', hardId!, e, 1) !== 'hard-bounce',
    )!;
    const fixed = await call<Lead>(`PUT ${API}/leads/${hardId}/contact`, { email: newEmail, language: 'en' });
    expect(fixed).toMatchObject({ status: 'drafted', sendAttempts: 0, lastBounce: null });
    await call(`POST ${API}/leads/${hardId}/approve`);
    expect(await run(call, 4, 2)).toMatchObject({ planned: [hardId], delivered: 0, bounced: 1 });
    expect(await call<CleanupResult>(`POST ${API}/bounces/cleanup`)).toEqual({ requeued: 1, invalidated: 0 });
    expect(await run(call, 5, 2)).toMatchObject({ planned: [hardId], delivered: 1, bounced: 0 });
    expect((await leadsOf(call)).find((l) => l.id === hardId)!.status).toBe('sent');
  });
  it('정상 시나리오: 영구 반송된 주소를 고쳐 다시 승인하면 전달된다', async () => {
    const { call } = setup();
    await collectAll(call);
    await call(`POST ${API}/screen`);
    const lead = (await leadsOf(call)).find((l) => l.status === 'ready' && l.contact !== null && l.match === null)!;
    const tries = Array.from({ length: 200 }, (_, n) => `try.${n}@example.com`);
    const hardEmail = tries.find((e) => sendOutcome(42, 'normal', lead.id, e, 1) === 'hard-bounce')!;
    const goodEmail = tries.find((e) => sendOutcome(42, 'normal', lead.id, e, 1) === 'delivered')!;
    await call(`PUT ${API}/leads/${lead.id}/contact`, { email: hardEmail, language: 'en' });
    await draftAndApprove(call, [lead.id]);
    await call(`PUT ${API}/settings`, { dryRun: false, dailyCap: 10 });
    expect(await run(call, 1)).toMatchObject({ bounced: 1 });
    expect(await call<CleanupResult>(`POST ${API}/bounces/cleanup`)).toEqual({ requeued: 0, invalidated: 1 });
    await expect(call(`PUT ${API}/leads/${lead.id}/contact`, { email: hardEmail, language: 'en' })).rejects.toMatchObject({ code: 'VALIDATION' });
    expect(await call<Lead>(`PUT ${API}/leads/${lead.id}/contact`, { email: goodEmail, language: 'en' })).toMatchObject({ status: 'drafted' });
    await call(`POST ${API}/leads/${lead.id}/approve`);
    expect(await run(call, 2)).toMatchObject({ planned: [lead.id], delivered: 1 });
    expect((await leadsOf(call)).find((l) => l.id === lead.id)).toMatchObject({ status: 'sent', sendAttempts: 1 });
  });
  it('주소 무효 후보에 기존 파트너 주소를 넣어 제외되면 발송 기록도 비운다', async () => {
    const { call } = setup();
    await collectAll(call);
    await call(`POST ${API}/screen`);
    const lead = (await leadsOf(call)).find((l) => l.status === 'ready' && l.contact !== null && l.match === null)!;
    const hardEmail = Array.from({ length: 200 }, (_, n) => `try.${n}@example.com`).find(
      (e) => sendOutcome(42, 'normal', lead.id, e, 1) === 'hard-bounce',
    )!;
    await call(`PUT ${API}/leads/${lead.id}/contact`, { email: hardEmail, language: 'en' });
    await draftAndApprove(call, [lead.id]);
    await call(`PUT ${API}/settings`, { dryRun: false, dailyCap: 10 });
    await run(call, 1);
    await call(`POST ${API}/bounces/cleanup`);
    const partner = initialState(worldFor(42, 'normal')).partners[0];
    expect(await call<Lead>(`PUT ${API}/leads/${lead.id}/contact`, { email: partner.email, language: 'en' })).toMatchObject({
      status: 'excluded', excludedBy: 'match', sendAttempts: 0, lastBounce: null,
    });
  });
  it('시도를 다 쓴 일시 반송은 재대기하지 않고 주소 무효(기본 반송 규칙 아래에서는 생기지 않는 경로의 방어)', async () => {
    const { call, store } = setup();
    await collectAll(call);
    await call(`POST ${API}/screen`);
    const s = (await store.get<PoState>(STATE_KEY))!;
    const lead = s.leads.find((l) => l.status === 'ready' && l.contact !== null)!;
    Object.assign(lead, { status: 'bounced', lastBounce: 'soft', sendAttempts: MAX_SEND_ATTEMPTS });
    await store.set(STATE_KEY, s);
    expect(await call<CleanupResult>(`POST ${API}/bounces/cleanup`)).toEqual({ requeued: 0, invalidated: 1 });
  });
});
