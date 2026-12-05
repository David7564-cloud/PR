import { locked } from '@shared/demo-kit/lock';
import type { MockApi } from '@shared/mock-api/router';
import { MockApiError, ok } from '@shared/mock-api/types';
import { isLandingLang } from './content';
import { aggregateStats, API, isReferralCode, isVisitId, pad4, referralCode, validateApplication, validateManagerName, type Application, type ReferralManager, type Visit } from './domain';
import { appendTraffic } from './generator';
import { failOnce, loadState, mutateState, readState, STATE_KEY, validationError, type HandlerEnv } from './state';

export { STATE_KEY, worldFor } from './state';

export interface PartnerLandingDeps { now?: () => Date }

/**
 * `/api/partner-landing/...` 핸들러 등록. 모두 순수 함수 + 저장소(ctx.store) 만 쓴다. 외부 전송 없음.
 * 서버가 정할 수 있는 값(id·날짜·출처·추천 코드)은 보낸 값을 믿지 않는다.
 */
export function registerPartnerLanding(api: MockApi, deps: PartnerLandingDeps = {}): void {
  const env: HandlerEnv = { now: deps.now ?? (() => new Date()) };

  api.register(`GET ${API}/managers`, (_req, ctx) => readState(ctx, env, (s) => ok(s.managers)));

  api.register(`POST ${API}/managers`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const v = validateManagerName((req.body as { name?: unknown } | null | undefined)?.name, s.managers);
      if (!v.ok) throw validationError({ name: v.error });
      // 순번은 삭제 뒤에도 되돌리지 않는다: 코드의 마지막 부분이 순번이라 삭제한 담당자의 코드와 겹치지 않는다.
      s.seq.manager += 1;
      const manager: ReferralManager = { code: referralCode(v.value, s.seq.manager), name: v.value, createdAt: env.now().toISOString(), source: 'manual' };
      s.managers.push(manager);
      return ok(manager);
    }),
  );

  api.register(`DELETE ${API}/managers/:code`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const code = req.params.code;
      if (!s.managers.some((m) => m.code === code)) throw new MockApiError('NOT_FOUND', `담당자 없음: ${code}`);
      s.managers = s.managers.filter((m) => m.code !== code);
      // 방문·신청 기록은 지우지 않는다. 이미 나간 QR 로 오는 방문도 '등록되지 않은 코드' 로 계속 센다.
      // 통계가 '삭제된 담당자'와 '발급한 적 없는 코드'를 구분하도록 삭제한 코드를 남긴다.
      if (!s.retiredCodes.includes(code)) s.retiredCodes.push(code);
      return ok({ code });
    }),
  );

  api.register(`POST ${API}/visits`, (req, ctx) =>
    mutateState(ctx, env, (s) => {
      const body = (req.body ?? {}) as { ref?: unknown; lang?: unknown };
      if (!isLandingLang(body.lang)) throw validationError({ lang: 'invalid' });
      // 방문자는 어떤 링크로 왔든 랜딩을 본다: 형식이 맞는 코드는 발급 여부와 상관없이 그 코드로(등록되지 않은 코드 행),
      // 형식이 틀리거나 없는 코드는 무시하고 직접 방문으로 센다(코디네이터 결정 2026-11-30).
      const ref = isReferralCode(body.ref) ? body.ref : null;
      s.seq.visit += 1;
      const visit: Visit = { id: `visit-${pad4(s.seq.visit)}`, date: s.today, ref, lang: body.lang, origin: 'live' };
      s.visits.push(visit);
      return ok(visit);
    }),
  );

  api.register(`POST ${API}/applications`, (req, ctx) =>
    locked(ctx.store, async () => {
      const s = await loadState(ctx, env);
      await failOnce(ctx, s, 'submitFailedOnce', '오류 시나리오: 첫 제출을 일부러 실패시킵니다');
      const body = (req.body ?? {}) as { ref?: unknown; lang?: unknown; visitId?: unknown };
      const v = validateApplication(req.body);
      if (!v.ok) throw validationError(v.errors);
      if (!isLandingLang(body.lang)) throw validationError({ lang: 'invalid' });
      const sentRef = body.ref !== undefined && body.ref !== null;
      if (sentRef && !isReferralCode(body.ref)) throw validationError({ ref: 'invalid' });
      // 추천 신청은 기록된 방문 하나에 이어진다(검토 반영): 추천 코드는 서버가 그 방문에서 정하고, 방문 하나에 신청 하나만.
      // 그래서 방문 없는 전환·한 방문의 여러 신청이 전환율을 100% 넘게 부풀리지 않는다.
      let ref: string | null = null;
      let visitId: string | null = null;
      if (body.visitId === undefined || body.visitId === null) {
        if (sentRef) throw validationError({ ref: 'no-visit' });
      } else {
        if (!isVisitId(body.visitId)) throw validationError({ visit: 'invalid' });
        const visit = s.visits.find((x) => x.id === body.visitId);
        if (!visit) throw validationError({ visit: 'not-found' });
        if (visit.date !== s.today) throw validationError({ visit: 'not-today' });
        if (sentRef && body.ref !== visit.ref) throw validationError({ visit: 'ref-mismatch' });
        if (s.applications.some((a) => a.visitId === visit.id)) throw validationError({ visit: 'used' });
        // 등록·삭제·미발급 코드, 코드 없는 방문 모두 받는다(방문과 같은 기준).
        ref = visit.ref;
        visitId = visit.id;
      }
      s.seq.application += 1;
      const application: Application = {
        id: `app-${pad4(s.seq.application)}`,
        date: s.today,
        ref,
        visitId,
        lang: body.lang,
        origin: 'live',
        ...v.value,
      };
      s.applications.push(application);
      await ctx.store.set(STATE_KEY, s);
      return ok({ id: application.id });
    }),
  );

  api.register(`GET ${API}/stats`, (_req, ctx) =>
    locked(ctx.store, async () => {
      const s = await loadState(ctx, env);
      await failOnce(ctx, s, 'statsFailedOnce', '오류 시나리오: 통계 첫 조회를 일부러 실패시킵니다');
      return ok(aggregateStats(s));
    }),
  );

  api.register(`POST ${API}/traffic`, (_req, ctx) =>
    mutateState(ctx, env, (s) => {
      if (s.managers.length === 0) throw validationError({ managers: 'none' });
      return ok(appendTraffic(s));
    }),
  );
}
