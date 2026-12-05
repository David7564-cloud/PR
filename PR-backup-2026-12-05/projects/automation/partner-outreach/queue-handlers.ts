import type { MockApi } from '@shared/mock-api/router';
import { MockApiError, ok } from '@shared/mock-api/types';
import { API, capLeft, MAX_SEND_ATTEMPTS, sendQueue, type CleanupResult, type QueueResult, type RepliesResult } from './domain';
import { queueShouldFail, sendOutcome, willReply } from './simulate';
import { mutateState, parseRunBody, type HandlerEnv } from './state';

/** 발송 큐(dry-run·일일 한도)·회신 확인·반송 정리. 메일 전송 코드는 없고 결과는 simulate.ts 가 정한다. */
export function registerQueueHandlers(api: MockApi, env: HandlerEnv): void {
  const stamp = () => env.now().toISOString();

  api.register(`POST ${API}/queue/run`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const { runIndex, attempt } = parseRunBody(req.body);
      if (queueShouldFail(ctx.scenario, runIndex, attempt)) throw new MockApiError('SIMULATED_TIMEOUT', '오류 시나리오: 발송 큐 시간 초과');
      const queue = sendQueue(s.leads);
      const left = capLeft(s);
      const batch = queue.slice(0, left);
      const planned = batch.map((l) => l.id);
      if (s.settings.dryRun) {
        return ok<QueueResult>({ dryRun: true, planned, delivered: 0, bounced: 0, capLeft: left, waiting: queue.length });
      }
      const at = stamp();
      let delivered = 0;
      let bounced = 0;
      for (const lead of batch) {
        const n = lead.sendAttempts + 1;
        // 승인된 후보는 늘 연락처가 있다(초안은 연락처가 있어야 만들고, 승인 뒤에는 연락처를 바꿀 수 없다).
        const outcome = sendOutcome(ctx.seed, ctx.scenario, lead.id, lead.contact?.email ?? '', n);
        s.sends.push({ leadId: lead.id, date: s.today, attempt: n, outcome });
        lead.sendAttempts = n;
        lead.approvedSeq = null;
        lead.updatedAt = at;
        if (outcome === 'delivered') {
          lead.status = 'sent';
          lead.lastBounce = null;
          delivered += 1;
        } else {
          lead.status = 'bounced';
          lead.lastBounce = outcome === 'soft-bounce' ? 'soft' : 'hard';
          bounced += 1;
        }
      }
      return ok<QueueResult>({ dryRun: false, planned, delivered, bounced, capLeft: left - batch.length, waiting: queue.length - batch.length });
    }),
  );

  api.register(`POST ${API}/replies/check`, (_req, ctx) =>
    mutateState(ctx, (s) => {
      const at = stamp();
      const r: RepliesResult = { checked: 0, replied: 0 };
      for (const l of s.leads) {
        if (l.status !== 'sent' || l.replyChecked) continue;
        l.replyChecked = true;
        r.checked += 1;
        if (willReply(ctx.seed, l.id)) {
          l.status = 'replied';
          l.updatedAt = at;
          r.replied += 1;
        }
      }
      return ok(r);
    }),
  );

  /** 재시도 정책: 일시 반송 + 시도 < MAX_SEND_ATTEMPTS → 큐 맨 뒤로 재대기, 그 밖은 주소 무효. */
  api.register(`POST ${API}/bounces/cleanup`, (_req, ctx) =>
    mutateState(ctx, (s) => {
      const at = stamp();
      const r: CleanupResult = { requeued: 0, invalidated: 0 };
      for (const l of s.leads) {
        if (l.status !== 'bounced') continue;
        l.updatedAt = at;
        if (l.lastBounce === 'soft' && l.sendAttempts < MAX_SEND_ATTEMPTS) {
          s.seq.approved += 1;
          l.approvedSeq = s.seq.approved;
          l.status = 'approved';
          r.requeued += 1;
        } else {
          l.status = 'invalid';
          r.invalidated += 1;
        }
      }
      return ok(r);
    }),
  );
}
