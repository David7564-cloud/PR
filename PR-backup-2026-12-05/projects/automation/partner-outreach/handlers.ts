import type { LLMProvider } from '@shared/engine/llm';
import type { MockApi } from '@shared/mock-api/router';
import { MockApiError, ok } from '@shared/mock-api/types';
import { addDays } from '@synthetic/world';
import {
  API, COLLECT_BATCH, CONTACT_EDITABLE, isMailLang, SKIPPABLE, sentOn, validateContact, validateDraftEdit, validateSettings,
  type CollectResult, type Lead, type LeadsData, type MailLang, type PoState, type ScreenResult, type SourceCandidate,
} from './domain';
import { parseHookOutput, parseMailOutput, PERSONALIZE_TASK, TRANSLATE_TASK, type DraftFacts, type TranslateInput } from './drafting';
import { makeExtraCandidate } from './generator';
import { classifyMatch, matchPartner, nameKey } from './matching';
import { registerQueueHandlers } from './queue-handlers';
import { findLead, mutateState, parseRunBody, readState, requireStatus, validationError, worldFor, type HandlerEnv } from './state';

export { createOutreachLLM } from './drafting';
export { STATE_KEY, worldFor } from './state';

export interface OutreachDeps { llm: LLMProvider; now?: () => Date }

const leadsView = (s: PoState): LeadsData => ({
  leads: [...s.leads].sort((a, b) => a.id.localeCompare(b.id)),
  today: s.today,
  settings: s.settings,
  sentToday: sentOn(s.sends, s.today),
  pendingPool: s.pool.length - s.consumed.length,
});

function newLead(c: SourceCandidate, at: string): Lead {
  return {
    id: c.id,
    name: c.name,
    source: c.source,
    region: c.region,
    contentType: c.contentType,
    contact: c.contact ? { ...c.contact } : null,
    status: 'collected',
    match: null,
    excludedBy: null,
    draft: null,
    approvedSeq: null,
    sendAttempts: 0,
    lastBounce: null,
    replyChecked: false,
    updatedAt: at,
  };
}

/** `/api/partner-outreach/...` 핸들러 등록. 모두 순수 함수 + 저장소(ctx.store) 만 쓴다. */
export function registerPartnerOutreach(api: MockApi, deps: OutreachDeps): void {
  const env: HandlerEnv = { llm: deps.llm, now: deps.now ?? (() => new Date()) };
  const stamp = () => env.now().toISOString();

  api.register(`GET ${API}/leads`, (_req, ctx) => readState(ctx, (s) => ok(leadsView(s))));

  api.register(`POST ${API}/collect`, (req, ctx) =>
    mutateState(ctx, (s) => {
      parseRunBody(req.body);
      const consumed = new Set(s.consumed);
      const fresh = s.pool.filter((c) => !consumed.has(c.id)).slice(0, COLLECT_BATCH);
      const keys = new Set(s.leads.map((l) => nameKey(l.name)));
      const at = stamp();
      let imported = 0;
      let duplicates = 0;
      for (const c of fresh) {
        s.consumed.push(c.id);
        const key = nameKey(c.name);
        // 빈 키(글자·숫자 없는 이름)는 비교할 근거가 없으므로 중복으로 보지 않는다.
        if (key !== '' && keys.has(key)) {
          duplicates += 1;
          continue;
        }
        keys.add(key);
        s.leads.push(newLead(c, at));
        imported += 1;
      }
      return ok<CollectResult>({ imported, duplicates, remaining: s.pool.length - s.consumed.length });
    }),
  );

  api.register(`POST ${API}/screen`, (_req, ctx) =>
    mutateState(ctx, (s) => {
      const at = stamp();
      const r: ScreenResult = { excluded: 0, ready: 0, review: 0 };
      for (const l of s.leads) {
        if (l.status !== 'collected') continue;
        l.match = matchPartner({ name: l.name, email: l.contact?.email ?? null }, s.partners);
        const cls = classifyMatch(l.match);
        l.updatedAt = at;
        if (cls === 'exclude') {
          l.status = 'excluded';
          l.excludedBy = 'match';
          r.excluded += 1;
        } else {
          l.status = 'ready';
          r.ready += 1;
          if (cls === 'review') r.review += 1;
        }
      }
      return ok(r);
    }),
  );

  api.register(`PUT ${API}/leads/:id/contact`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const lead = findLead(s, req.params.id);
      requireStatus(lead, CONTACT_EDITABLE);
      const v = validateContact(req.body);
      if (!v.ok) throw validationError(v.errors);
      // 반송으로 무효가 된 주소를 그대로 다시 넣으면 같은 반송이 반복되므로 받지 않는다.
      if (lead.status === 'invalid' && lead.contact?.email === v.value.email) throw validationError({ email: 'unchanged' });
      // 메일 언어가 바뀌면 이전 언어 초안은 다시 만들 때까지 승인하지 않는다(초안 언어로 되돌리면 풀림).
      if (lead.draft && lead.contact?.language !== v.value.language) {
        lead.draft = { ...lead.draft, stale: lead.draft.language !== v.value.language };
      }
      lead.contact = v.value;
      lead.updatedAt = stamp();
      // 보낸 주소를 그대로 믿지 않고 기존 파트너와 다시 맞춰 본다(같은 주소면 제외).
      lead.match = matchPartner({ name: lead.name, email: v.value.email }, s.partners);
      if (classifyMatch(lead.match) === 'exclude') {
        lead.status = 'excluded';
        lead.excludedBy = 'match';
        lead.approvedSeq = null;
        // 주소 무효였던 후보의 발송 기록도 비운다(제외된 후보에 지난 반송 표시가 남지 않게).
        lead.sendAttempts = 0;
        lead.lastBounce = null;
        lead.replyChecked = false;
        return ok(lead);
      }
      if (lead.status === 'invalid') {
        // 주소를 고치면 발송 이력을 새로 시작한다.
        lead.status = lead.draft ? 'drafted' : 'ready';
        lead.sendAttempts = 0;
        lead.lastBounce = null;
        lead.replyChecked = false;
      }
      return ok(lead);
    }),
  );

  // LLM 지연 동안 저장소를 잠그지 않도록 읽기 → 맞춤 문장 → 번역 → 쓰기로 나눈다.
  api.register(`POST ${API}/leads/:id/draft`, async (req, ctx) => {
    const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as { language?: unknown; overwrite?: unknown };
    const requested = body.language;
    if (requested !== undefined && !isMailLang(requested)) throw validationError({ language: 'invalid-language' });
    if (body.overwrite !== undefined && typeof body.overwrite !== 'boolean') throw validationError({ overwrite: 'invalid' });
    const overwrite = body.overwrite === true;
    /** 사람이 고친 초안은 명시적으로 덮어쓰기를 요청해야 다시 만든다. */
    const guardEdited = (lead: Lead) => {
      if (lead.draft?.edited && !overwrite) throw new MockApiError('DRAFT_EDITED', `사람이 고친 초안: ${lead.id}`);
    };
    const { facts, lang } = await readState(ctx, (s) => {
      const lead = findLead(s, req.params.id);
      requireStatus(lead, ['ready', 'drafted']);
      if (!lead.contact) throw new MockApiError('NO_CONTACT', `연락 주소 없음: ${lead.id}`);
      guardEdited(lead);
      const f: DraftFacts = { name: lead.name, source: lead.source, region: lead.region, contentType: lead.contentType };
      return { facts: f, lang: (requested as MailLang | undefined) ?? lead.contact.language };
    });
    const personalized = await env.llm.complete({ task: PERSONALIZE_TASK, input: JSON.stringify(facts) });
    const hook = parseHookOutput(personalized.data);
    if (!hook) throw new MockApiError('INVALID_OUTPUT', 'AI 시뮬레이션 응답 형식 오류: 맞춤 문장');
    const input: TranslateInput = { lang, hook, partner: facts.name, contentType: facts.contentType };
    const translated = await env.llm.complete({ task: TRANSLATE_TASK, input: JSON.stringify(input) });
    const mail = parseMailOutput(translated.data);
    if (!mail) throw new MockApiError('INVALID_OUTPUT', 'AI 시뮬레이션 응답 형식 오류: 번역');
    return mutateState(ctx, (s) => {
      const lead = findLead(s, req.params.id);
      requireStatus(lead, ['ready', 'drafted']);
      guardEdited(lead);
      const at = stamp();
      lead.draft = { language: lang, subject: mail.subject, body: mail.body, hook, edited: false, generatedAt: at };
      lead.status = 'drafted';
      lead.updatedAt = at;
      return ok(lead);
    });
  });

  api.register(`PUT ${API}/leads/:id/draft`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const lead = findLead(s, req.params.id);
      requireStatus(lead, ['drafted']);
      if (!lead.draft) throw new MockApiError('INVALID_STATE', `초안 없음: ${lead.id}`);
      const v = validateDraftEdit(req.body);
      if (!v.ok) throw validationError(v.errors);
      if (lead.draft.subject !== v.value.subject || lead.draft.body !== v.value.body) {
        lead.draft = { ...lead.draft, ...v.value, edited: true };
        lead.updatedAt = stamp();
      }
      return ok(lead);
    }),
  );

  api.register(`POST ${API}/leads/:id/approve`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const lead = findLead(s, req.params.id);
      requireStatus(lead, ['drafted']);
      if (lead.draft?.stale) throw new MockApiError('DRAFT_STALE', `메일 언어가 바뀐 초안: ${lead.id}`);
      s.seq.approved += 1;
      lead.approvedSeq = s.seq.approved;
      lead.status = 'approved';
      lead.updatedAt = stamp();
      return ok(lead);
    }),
  );

  api.register(`POST ${API}/leads/:id/skip`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const lead = findLead(s, req.params.id);
      requireStatus(lead, SKIPPABLE);
      lead.status = 'excluded';
      lead.excludedBy = 'manual';
      lead.approvedSeq = null;
      lead.updatedAt = stamp();
      return ok(lead);
    }),
  );

  api.register(`PUT ${API}/settings`, (req, ctx) =>
    mutateState(ctx, (s) => {
      const v = validateSettings(req.body);
      if (!v.ok) throw validationError(v.errors);
      s.settings = v.value;
      return ok(s.settings);
    }),
  );

  api.register(`POST ${API}/day/next`, (_req, ctx) =>
    mutateState(ctx, (s) => {
      s.today = addDays(s.today, 1);
      return ok({ today: s.today });
    }),
  );

  api.register(`POST ${API}/sources/add`, (_req, ctx) =>
    mutateState(ctx, (s) => {
      s.seq.added += 1;
      const used = new Set([...s.partners.map((p) => p.name), ...s.pool.map((c) => c.name)]);
      const taken = new Set(s.pool.map((c) => nameKey(c.name)));
      const candidate = makeExtraCandidate(worldFor(ctx.seed, ctx.scenario), s.seq.added, used, taken);
      s.pool.push(candidate);
      return ok(candidate);
    }),
  );

  registerQueueHandlers(api, env);
}
