import { createMockLLM, type LLMProvider, type MockLLMOptions } from '@shared/engine/llm';
import { GENRES, MARKET_NAMES, type Genre, type Region } from '@synthetic/names';
import { HOOKS, isMailLang, type HookId, type MailLang, type SourceKind } from './domain';
import { renderMail } from './templates';

/** 재구현 추가(aiUsage added): 후보 특성으로 맞춤 문장을 고르는 단계. */
export const PERSONALIZE_TASK = 'partner-outreach.personalize';
/**
 * 원본에 있던 AI 활용(aiUsage original)에 대응: 템플릿 메일을 상대 언어로 옮기는 단계.
 * 데모에서는 언어별 템플릿 데이터로 결정적으로 시뮬레이션한다(실제 번역 호출 없음).
 */
export const TRANSLATE_TASK = 'partner-outreach.translate';
/** 메일에 쓰는 우리 채널 이름(합성 세계의 첫 유통 채널). */
export const HOME_CHANNEL: string = MARKET_NAMES[0];
/** 이 데모의 MockLLM 기본 지연(임의값). 초안 1건에 호출이 2번이라 키트 기본값보다 짧게 둔다. */
export const DEFAULT_LLM_LATENCY: [number, number] = [150, 450];

export interface DraftFacts { name: string; source: SourceKind; region: Region; contentType: Genre }
export interface TranslateInput { lang: MailLang; hook: HookId; partner: string; contentType: Genre }

const MEDIA: readonly Genre[] = ['Game', 'Webtoon', 'Music', 'Video'];

/** 맞춤 문장 규칙: 외부 채널 신규 목록 → 신작 일정, 행사 → 지역, 디렉터리의 미디어 유형 → 카탈로그, 그 밖 → 일반. */
export function chooseHook(f: DraftFacts): HookId {
  if (f.source === 'chart') return 'new-format';
  if (f.source === 'event') return 'region-fit';
  return MEDIA.includes(f.contentType) ? 'catalog-fit' : 'general';
}

/** 맞춤 문장·번역 규칙을 등록한 MockLLM. 실제 LLM 호출 없음. */
export function createOutreachLLM(seed: number, opts: Omit<MockLLMOptions, 'seed'> = {}): LLMProvider {
  const llm = createMockLLM({ seed, latencyMs: DEFAULT_LLM_LATENCY, ...opts });
  llm.register(PERSONALIZE_TASK, (req) => {
    const hook = chooseHook(JSON.parse(req.input) as DraftFacts);
    return { output: hook, data: { hook } };
  });
  llm.register(TRANSLATE_TASK, (req) => {
    const x = JSON.parse(req.input) as TranslateInput;
    const valid =
      isMailLang(x.lang) &&
      (HOOKS as readonly string[]).includes(x.hook) &&
      (GENRES as readonly string[]).includes(x.contentType) &&
      typeof x.partner === 'string' &&
      x.partner.trim() !== '';
    // 모르는 언어·문장 종류·콘텐츠 유형이면 자리표시자가 남은 초안을 만들지 않고 실패한다.
    if (!valid) throw new Error('잘못된 번역 입력');
    const mail = renderMail(x.lang, { partner: x.partner, contentType: x.contentType, hook: x.hook, channel: HOME_CHANNEL });
    return { output: `${mail.subject}\n\n${mail.body}`, data: mail };
  });
  return llm;
}

/** 맞춤 문장 응답(`LLMResponse.data`) 검증. 모양이 틀리면 null. */
export function parseHookOutput(data: unknown): HookId | null {
  const hook = (typeof data === 'object' && data !== null ? (data as { hook?: unknown }).hook : undefined);
  return typeof hook === 'string' && (HOOKS as readonly string[]).includes(hook) ? (hook as HookId) : null;
}

/** 번역 응답 검증: 비지 않은 제목·본문 문자열. 모양이 틀리면 null. */
export function parseMailOutput(data: unknown): { subject: string; body: string } | null {
  if (typeof data !== 'object' || data === null) return null;
  const { subject, body } = data as { subject?: unknown; body?: unknown };
  if (typeof subject !== 'string' || typeof body !== 'string' || subject.trim() === '' || body.trim() === '') return null;
  return { subject, body };
}
