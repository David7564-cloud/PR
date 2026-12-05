import type { Genre } from '@synthetic/names';
import type { HookId, MailLang } from './domain';

/**
 * 소개 메일 템플릿 데이터(가상의 일반 비즈니스 문구). 사이트 UI 사전이 아니라 "초안 생성 데이터"다.
 * 자리표시자: {partner} 후보 이름, {type} 콘텐츠 유형 표기, {channel} 우리 채널 이름.
 */
export interface MailTemplate {
  subject: string;
  greeting: string;
  intro: string;
  hooks: Record<HookId, string>;
  ask: string;
  closing: string;
}

export const MAIL_TEMPLATES: Record<MailLang, MailTemplate> = {
  ko: {
    subject: '[제휴 제안] {channel} 입점 안내 · {partner}',
    greeting: '{partner} 담당자님께,',
    intro: '안녕하세요. 디지털 콘텐츠 유통 채널 {channel}의 파트너십 담당입니다.',
    hooks: {
      'catalog-fit': '{type} 분야 콘텐츠를 꾸준히 선보여 오신 점이 인상 깊어 연락드립니다.',
      'region-fit': '저희 채널은 귀사가 활동하는 지역의 이용자에게 콘텐츠를 소개하는 데 힘쓰고 있습니다.',
      'new-format': '새로운 {type} 콘텐츠를 준비 중이시라면 공개 전 단계부터 일정을 함께 맞춰 드릴 수 있습니다.',
      general: '귀사의 콘텐츠를 더 많은 이용자에게 소개할 방법을 함께 찾고 싶습니다.',
    },
    ask: '편하신 때에 짧은 소개 미팅을 제안드립니다. 관심이 있으시면 이 메일에 회신해 주세요.',
    closing: '감사합니다.\n{channel} 파트너십 담당 드림',
  },
  en: {
    subject: 'Partnership proposal from {channel} · {partner}',
    greeting: 'Hello {partner} team,',
    intro: 'I work on partnerships at {channel}, a digital content distribution channel.',
    hooks: {
      'catalog-fit': 'Your steady line-up of {type} content caught our attention.',
      'region-fit': 'We focus on introducing content to users in the region where you are active.',
      'new-format': 'If you are preparing new {type} content, we can plan the schedule together from before release.',
      general: 'We would like to explore ways to bring your content to more users.',
    },
    ask: 'Would you be open to a short introductory call? Just reply to this email if you are interested.',
    closing: 'Best regards,\nPartnerships, {channel}',
  },
  ja: {
    subject: '【提携のご提案】{channel} からのご案内・{partner}',
    greeting: '{partner} ご担当者様',
    intro: 'デジタルコンテンツ流通チャネル {channel} のパートナーシップ担当です。',
    hooks: {
      'catalog-fit': '{type} 分野のコンテンツを継続して展開されている点に注目し、ご連絡いたしました。',
      'region-fit': '当チャネルは、貴社が活動される地域のユーザーへのコンテンツ紹介に力を入れています。',
      'new-format': '新しい {type} コンテンツをご準備中でしたら、公開前から日程調整をご一緒できます。',
      general: '貴社のコンテンツをより多くのユーザーに届ける方法をご一緒に検討できれば幸いです。',
    },
    ask: 'ご都合のよい時に、短いご紹介の打ち合わせはいかがでしょうか。ご関心があれば本メールにご返信ください。',
    closing: 'よろしくお願いいたします。\n{channel} パートナーシップ担当',
  },
  zh: {
    subject: '【合作邀请】来自 {channel} 的合作提案 · {partner}',
    greeting: '{partner} 团队，您好：',
    intro: '我们是数字内容分发渠道 {channel} 的合作伙伴团队。',
    hooks: {
      'catalog-fit': '贵方持续推出的 {type} 类内容令我们印象深刻，因此与您联系。',
      'region-fit': '我们致力于向贵方所在地区的用户推荐优质内容。',
      'new-format': '如果贵方正在筹备新的 {type} 内容，我们可以从上线前开始共同规划日程。',
      general: '希望与贵方一起探讨让更多用户接触到贵方内容的方式。',
    },
    ask: '方便时是否可以安排一次简短的介绍会议？如有兴趣，请直接回复本邮件。',
    closing: '此致\n{channel} 合作伙伴团队',
  },
};

/** 메일 본문에 들어가는 콘텐츠 유형 표기(언어별). */
export const GENRE_LABELS: Record<MailLang, Record<Genre, string>> = {
  ko: { Game: '게임', Webtoon: '웹툰', Music: '음악', Video: '영상', 'E-book': '전자책', App: '앱', Education: '교육', Lifestyle: '라이프스타일' },
  en: { Game: 'game', Webtoon: 'webtoon', Music: 'music', Video: 'video', 'E-book': 'e-book', App: 'app', Education: 'education', Lifestyle: 'lifestyle' },
  ja: { Game: 'ゲーム', Webtoon: 'ウェブトゥーン', Music: '音楽', Video: '動画', 'E-book': '電子書籍', App: 'アプリ', Education: '教育', Lifestyle: 'ライフスタイル' },
  zh: { Game: '游戏', Webtoon: '条漫', Music: '音乐', Video: '视频', 'E-book': '电子书', App: '应用', Education: '教育', Lifestyle: '生活方式' },
};

/** 문장 사이 공백(한·영은 띄움, 일·중은 붙임). */
const SENTENCE_GAP: Record<MailLang, string> = { ko: ' ', en: ' ', ja: '', zh: '' };

export interface MailVars { partner: string; contentType: Genre; hook: HookId; channel: string }

function fill(text: string, vars: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}

/** 템플릿을 채워 제목·본문을 만든다. 결정적이다. */
export function renderMail(lang: MailLang, vars: MailVars): { subject: string; body: string } {
  const tpl = MAIL_TEMPLATES[lang];
  const v = { partner: vars.partner, type: GENRE_LABELS[lang][vars.contentType], channel: vars.channel };
  const body = [
    fill(tpl.greeting, v),
    '',
    `${fill(tpl.intro, v)}${SENTENCE_GAP[lang]}${fill(tpl.hooks[vars.hook], v)}`,
    '',
    fill(tpl.ask, v),
    '',
    fill(tpl.closing, v),
  ].join('\n');
  return { subject: fill(tpl.subject, v), body };
}
