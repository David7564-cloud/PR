import { describe, expect, it } from 'vitest';
import { GENRES } from '@synthetic/names';
import { HOOKS, MAIL_LANGS } from '../domain';
import { chooseHook, createOutreachLLM, HOME_CHANNEL, PERSONALIZE_TASK, TRANSLATE_TASK } from '../drafting';
import { GENRE_LABELS, MAIL_TEMPLATES, renderMail } from '../templates';
import { FAST_LLM } from './helpers';

const PARTNER = 'Studio Pebble-33';

describe('메일 템플릿 데이터', () => {
  it('4개 언어 × 맞춤 문장 4종 × 콘텐츠 유형 8종이 자리표시자 없이 채워진다', () => {
    for (const lang of MAIL_LANGS) {
      expect(Object.keys(GENRE_LABELS[lang]).sort()).toEqual([...GENRES].sort());
      for (const hook of HOOKS) {
        for (const contentType of GENRES) {
          const m = renderMail(lang, { partner: PARTNER, contentType, hook, channel: HOME_CHANNEL });
          expect(m.subject, `${lang}/${hook}/${contentType}`).toContain(PARTNER);
          expect(m.body).toContain(PARTNER);
          expect(`${m.subject}${m.body}`).not.toMatch(/[{}]/);
        }
      }
    }
  });
  it('영어 초안 예시', () => {
    const m = renderMail('en', { partner: PARTNER, contentType: 'Game', hook: 'catalog-fit', channel: 'Orbit Channel (Demo)' });
    expect(m.subject).toBe('Partnership proposal from Orbit Channel (Demo) · Studio Pebble-33');
    expect(m.body.split('\n')[0]).toBe('Hello Studio Pebble-33 team,');
    expect(m.body).toContain('Your steady line-up of game content caught our attention.');
  });
  it('일본어·중국어는 해당 언어 템플릿과 유형 표기를 쓴다', () => {
    const vars = { partner: PARTNER, contentType: 'Music' as const, hook: 'catalog-fit' as const, channel: HOME_CHANNEL };
    const ja = renderMail('ja', vars).body;
    const zh = renderMail('zh', vars).body;
    expect(ja).toContain(MAIL_TEMPLATES.ja.ask);
    expect(ja).toContain(`${GENRE_LABELS.ja.Music} 分野`);
    expect(zh).toContain(MAIL_TEMPLATES.zh.ask);
    expect(zh).toContain(`${GENRE_LABELS.zh.Music} 类内容`);
  });
});

describe('제목 구분자', () => {
  it('한·영·중 제목은 가운뎃점 ` · ` 로 후보 이름을 붙인다(일본어 문장부호 ・ 는 일본어 제목에만)', () => {
    const vars = { partner: PARTNER, contentType: 'Game' as const, hook: 'general' as const, channel: HOME_CHANNEL };
    for (const lang of ['ko', 'en', 'zh'] as const) {
      expect(renderMail(lang, vars).subject, lang).toContain(` · ${PARTNER}`);
      expect(renderMail(lang, vars).subject, lang).not.toContain('・');
    }
  });
});

describe('MockLLM 규칙', () => {
  it('chooseHook: 소스·유형 규칙', () => {
    const base = { name: PARTNER, region: 'KR' as const, contentType: 'Game' as const };
    expect(chooseHook({ ...base, source: 'chart' })).toBe('new-format');
    expect(chooseHook({ ...base, source: 'event' })).toBe('region-fit');
    expect(chooseHook({ ...base, source: 'directory' })).toBe('catalog-fit');
    expect(chooseHook({ ...base, source: 'directory', contentType: 'Education' })).toBe('general');
  });
  it('개인화·번역 task 가 결정적으로 답하고 시뮬레이션으로 표시된다', async () => {
    const llm = createOutreachLLM(42, FAST_LLM);
    const p = await llm.complete({
      task: PERSONALIZE_TASK,
      input: JSON.stringify({ name: PARTNER, source: 'chart', region: 'JP', contentType: 'Video' }),
    });
    expect(p).toMatchObject({ data: { hook: 'new-format' }, simulated: true, provider: 'mock' });
    const input = { lang: 'zh', hook: 'new-format', partner: PARTNER, contentType: 'Video' };
    const a = await llm.complete({ task: TRANSLATE_TASK, input: JSON.stringify(input) });
    const b = await llm.complete({ task: TRANSLATE_TASK, input: JSON.stringify(input) });
    expect(a.data).toEqual(renderMail('zh', { partner: PARTNER, contentType: 'Video', hook: 'new-format', channel: HOME_CHANNEL }));
    expect(a.data).toEqual(b.data);
    await expect(llm.complete({ task: TRANSLATE_TASK, input: JSON.stringify({ ...input, lang: 'fr' }) })).rejects.toThrow();
  });
  it('번역 입력의 콘텐츠 유형·후보 이름이 잘못되면 자리표시자가 남은 초안 대신 실패한다', async () => {
    const llm = createOutreachLLM(42, FAST_LLM);
    const input = { lang: 'en', hook: 'catalog-fit', partner: PARTNER, contentType: 'Game' };
    await expect(llm.complete({ task: TRANSLATE_TASK, input: JSON.stringify({ ...input, contentType: 'Podcast' }) })).rejects.toThrow();
    await expect(llm.complete({ task: TRANSLATE_TASK, input: JSON.stringify({ ...input, partner: ' ' }) })).rejects.toThrow();
    await expect(llm.complete({ task: TRANSLATE_TASK, input: JSON.stringify({ ...input, hook: 'unknown' }) })).rejects.toThrow();
  });
});
