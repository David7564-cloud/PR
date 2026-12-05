/**
 * 가상 유통 채널 "Orbit Channel (Demo)" 파트너 프로그램 랜딩 문구(한·영·일·중).
 * 사이트 UI 사전(ko/en)과 별개인 데모 전용 콘텐츠다. 모든 혜택·사례·FAQ 는 가상이며 실제 프로그램과 무관하다.
 */
import type { Genre } from '@synthetic/names';

export const LANDING_LANGS = ['ko', 'en', 'ja', 'zh'] as const;
export type LandingLang = (typeof LANDING_LANGS)[number];

export function isLandingLang(v: unknown): v is LandingLang {
  return typeof v === 'string' && (LANDING_LANGS as readonly string[]).includes(v);
}

export const APPLICATION_ERRORS = ['required', 'too-long', 'invalid-email', 'example-only', 'invalid-type', 'consent'] as const;
export type ApplicationError = (typeof APPLICATION_ERRORS)[number];

export interface LandingContent {
  langName: string;
  notice: string;
  hero: { eyebrow: string; title: string; body: string; cta: string };
  benefitsTitle: string;
  benefits: { title: string; body: string }[];
  casesTitle: string;
  caseLabel: string;
  cases: { partner: string; title: string; body: string }[];
  faqTitle: string;
  faq: { q: string; a: string }[];
  form: {
    title: string;
    intro: string;
    company: string;
    contact: string;
    email: string;
    emailHint: string;
    contentType: string;
    choose: string;
    message: string;
    consent: string;
    submit: string;
    submitting: string;
    localNotice: string;
    success: string;
    failure: string;
    /** 다시 해도 같은 결과인 실패(전제 조건). "다시 시도" 를 권하지 않는다. */
    failureFinal: string;
    retry: string;
    contentTypes: Record<Genre, string>;
    errors: Record<ApplicationError, string>;
  };
}

const PROGRAM = 'Orbit Channel (Demo)';

export const LANDING_CONTENT: Record<LandingLang, LandingContent> = {
  ko: {
    langName: '한국어',
    notice: '가상 프로그램 데모입니다. 실제 서비스·혜택이 아니며, 입력한 내용은 이 브라우저에만 저장됩니다.',
    hero: {
      eyebrow: `${PROGRAM} 파트너 프로그램`,
      title: '콘텐츠를 더 많은 이용자에게 소개하세요',
      body: '앱·게임·웹툰·음악·영상·전자책 파트너를 위한 가상 입점 프로그램입니다. 공개 준비부터 운영까지 단계별로 함께합니다.',
      cta: '파트너 신청하기',
    },
    benefitsTitle: '프로그램 혜택 (가상)',
    benefits: [
      { title: '공개 준비 안내', body: '입점 절차와 필요한 자료를 단계별 체크리스트로 안내합니다.' },
      { title: '노출 기회', body: '신규 콘텐츠 소개 구역에 일정 기간 소개될 수 있습니다.' },
      { title: '운영 리포트', body: '유입과 반응을 주간 요약으로 받아 다음 계획에 활용합니다.' },
    ],
    casesTitle: '참여 사례 (가상)',
    caseLabel: '가상 사례',
    cases: [
      { partner: 'Studio Aster-07', title: '사전 공개로 첫 반응 확인', body: '공개 전 소개 페이지로 관심 이용자를 모으고, 반응을 보며 공개일을 정했습니다.' },
      { partner: 'Studio Lumen-12', title: '다국어 소개로 이용자층 확장', body: '네 개 언어 소개 문구를 준비해 다른 지역 이용자에게도 콘텐츠를 알렸습니다.' },
    ],
    faqTitle: '자주 묻는 질문',
    faq: [
      { q: '신청하면 바로 입점되나요?', a: '아니요. 이 데모에서는 신청서가 브라우저에 저장될 뿐이며, 실제 검토나 연락은 없습니다.' },
      { q: '어떤 콘텐츠가 대상인가요?', a: '앱·게임·웹툰·음악·영상·전자책 등 디지털 콘텐츠 전반을 가정합니다.' },
      { q: '추천 코드는 무엇인가요?', a: '담당자별 링크·QR 에 붙는 코드로, 어느 경로로 방문했는지 집계하는 데 씁니다.' },
    ],
    form: {
      title: '파트너 신청',
      intro: '아래 항목을 입력하세요. 모든 항목은 가상 데모용입니다.',
      company: '회사·팀 이름',
      contact: '담당자 이름',
      email: '이메일',
      emailHint: '데모에서는 example.com 주소만 받습니다.',
      contentType: '콘텐츠 유형',
      choose: '선택하세요',
      message: '소개 메시지 (선택)',
      consent: '입력 내용이 이 브라우저에만 저장되는 데모임을 확인했습니다.',
      submit: '신청서 저장',
      submitting: '저장 중…',
      localNotice: '전송하지 않습니다. 신청서는 이 브라우저(IndexedDB)에만 저장되고, 데모 초기화 시 삭제됩니다.',
      success: '신청서를 저장했습니다. (접수 번호 {id})',
      failure: '저장하지 못했습니다. 입력 내용은 그대로 있으니 다시 시도하세요.',
      failureFinal: '이 신청서는 저장할 수 없습니다. 다시 시도해도 결과가 같으니 데모를 새로고침한 뒤 다시 입력하세요.',
      retry: '다시 시도',
      contentTypes: { Game: '게임', Webtoon: '웹툰', Music: '음악', Video: '영상', 'E-book': '전자책', App: '앱', Education: '교육', Lifestyle: '라이프스타일' },
      errors: {
        required: '필수 항목입니다.',
        'too-long': '글자 수가 너무 많습니다.',
        'invalid-email': '이메일 형식이 아닙니다.',
        'example-only': 'example.com 주소만 입력할 수 있습니다.',
        'invalid-type': '목록에서 선택하세요.',
        consent: '확인란에 체크하세요.',
      },
    },
  },
  en: {
    langName: 'English',
    notice: 'This is a fictional program demo. Nothing here is a real offer, and what you enter is stored only in this browser.',
    hero: {
      eyebrow: `${PROGRAM} partner program`,
      title: 'Bring your content to more people',
      body: 'A fictional onboarding program for partners who make apps, games, webtoons, music, video and e-books. We guide you from launch preparation to live operation.',
      cta: 'Apply as a partner',
    },
    benefitsTitle: 'Program benefits (fictional)',
    benefits: [
      { title: 'Launch guidance', body: 'A step-by-step checklist explains the onboarding process and the materials you need.' },
      { title: 'Visibility', body: 'New content may be introduced in a featured section for a limited time.' },
      { title: 'Operating report', body: 'A weekly summary of visits and reactions helps you plan the next step.' },
    ],
    casesTitle: 'Partner stories (fictional)',
    caseLabel: 'Fictional story',
    cases: [
      { partner: 'Studio Aster-07', title: 'Early page, early feedback', body: 'An introduction page before release gathered interested people, and the team set the release date from their reactions.' },
      { partner: 'Studio Lumen-12', title: 'Reaching new regions', body: 'Introductions in four languages helped people in other regions discover the content.' },
    ],
    faqTitle: 'FAQ',
    faq: [
      { q: 'Am I onboarded right after applying?', a: 'No. In this demo the application is only saved in your browser. Nobody reviews it or contacts you.' },
      { q: 'Which content is eligible?', a: 'The demo assumes digital content in general: apps, games, webtoons, music, video, e-books and more.' },
      { q: 'What is a referral code?', a: 'A code attached to each staff link or QR code, used to count which route a visitor came from.' },
    ],
    form: {
      title: 'Partner application',
      intro: 'Fill in the fields below. Everything here is for a fictional demo.',
      company: 'Company or team name',
      contact: 'Contact name',
      email: 'Email',
      emailHint: 'The demo accepts example.com addresses only.',
      contentType: 'Content type',
      choose: 'Select a type',
      message: 'Message (optional)',
      consent: 'I understand this is a demo and my input is stored only in this browser.',
      submit: 'Save application',
      submitting: 'Saving…',
      localNotice: 'Nothing is sent. The application is stored only in this browser (IndexedDB) and is deleted when the demo is reset.',
      success: 'Application saved. (Reference {id})',
      failure: 'Could not save. Your input is kept, so please try again.',
      failureFinal: 'This application cannot be saved. Trying again gives the same result, so reload the demo and enter it again.',
      retry: 'Try again',
      contentTypes: { Game: 'Game', Webtoon: 'Webtoon', Music: 'Music', Video: 'Video', 'E-book': 'E-book', App: 'App', Education: 'Education', Lifestyle: 'Lifestyle' },
      errors: {
        required: 'This field is required.',
        'too-long': 'Too many characters.',
        'invalid-email': 'Not a valid email address.',
        'example-only': 'Only example.com addresses are allowed.',
        'invalid-type': 'Choose an option from the list.',
        consent: 'Please tick the checkbox.',
      },
    },
  },
  ja: {
    langName: '日本語',
    notice: '架空のプログラムのデモです。実際の特典ではなく、入力内容はこのブラウザにのみ保存されます。',
    hero: {
      eyebrow: `${PROGRAM} パートナープログラム`,
      title: 'コンテンツをより多くの人へ',
      body: 'アプリ・ゲーム・ウェブトゥーン・音楽・動画・電子書籍のパートナー向けの架空プログラムです。',
      cta: 'パートナー申し込み',
    },
    benefitsTitle: 'プログラム特典（架空）',
    benefits: [
      { title: '公開準備ガイド', body: '手続きと必要な資料をチェックリストで案内します。' },
      { title: '紹介の機会', body: '新着コンテンツの紹介枠に一定期間掲載される場合があります。' },
      { title: '運営レポート', body: '訪問と反応を週ごとにまとめてお届けします。' },
    ],
    casesTitle: '参加事例（架空）',
    caseLabel: '架空の事例',
    cases: [
      { partner: 'Studio Aster-07', title: '公開前ページで反応を確認', body: '公開前の紹介ページで関心を集め、反応を見て公開日を決めました。' },
      { partner: 'Studio Lumen-12', title: '多言語の紹介で利用者を拡大', body: '四つの言語の紹介文で、ほかの地域の利用者にも届けました。' },
    ],
    faqTitle: 'よくある質問',
    faq: [
      { q: '申し込むとすぐに参加できますか？', a: 'いいえ。このデモでは申込書がブラウザに保存されるだけで、審査や連絡はありません。' },
      { q: '対象のコンテンツは？', a: 'アプリ・ゲーム・ウェブトゥーン・音楽・動画・電子書籍などを想定しています。' },
      { q: '紹介コードとは？', a: '担当者ごとのリンクやQRに付くコードで、訪問経路の集計に使います。' },
    ],
    form: {
      title: 'パートナー申し込み',
      intro: '以下の項目を入力してください。すべて架空のデモ用です。',
      company: '会社・チーム名',
      contact: '担当者名',
      email: 'メールアドレス',
      emailHint: 'デモでは example.com のアドレスのみ受け付けます。',
      contentType: 'コンテンツの種類',
      choose: '選択してください',
      message: 'メッセージ（任意）',
      consent: '入力内容がこのブラウザにのみ保存されるデモであることを確認しました。',
      submit: '申込書を保存',
      submitting: '保存中…',
      localNotice: '送信はしません。申込書はこのブラウザ（IndexedDB）にのみ保存され、デモの初期化で削除されます。',
      success: '申込書を保存しました。（受付番号 {id}）',
      failure: '保存できませんでした。入力内容は残っていますので、もう一度お試しください。',
      failureFinal: 'この申込書は保存できません。再試行しても結果は同じため、デモを再読み込みしてから入力し直してください。',
      retry: '再試行',
      contentTypes: { Game: 'ゲーム', Webtoon: 'ウェブトゥーン', Music: '音楽', Video: '動画', 'E-book': '電子書籍', App: 'アプリ', Education: '教育', Lifestyle: 'ライフスタイル' },
      errors: {
        required: '必須項目です。',
        'too-long': '文字数が多すぎます。',
        'invalid-email': 'メールアドレスの形式ではありません。',
        'example-only': 'example.com のアドレスのみ入力できます。',
        'invalid-type': '一覧から選択してください。',
        consent: 'チェックを入れてください。',
      },
    },
  },
  zh: {
    langName: '中文',
    notice: '这是虚构的项目演示，并非真实优惠，输入内容只保存在此浏览器中。',
    hero: {
      eyebrow: `${PROGRAM} 合作伙伴计划`,
      title: '让更多用户发现您的内容',
      body: '面向应用、游戏、条漫、音乐、视频和电子书合作伙伴的虚构入驻计划。',
      cta: '申请成为合作伙伴',
    },
    benefitsTitle: '计划权益（虚构）',
    benefits: [
      { title: '上线准备指南', body: '用分步清单说明入驻流程和所需资料。' },
      { title: '展示机会', body: '新内容可能在推荐区展示一段时间。' },
      { title: '运营报告', body: '每周汇总访问和反馈，帮助规划下一步。' },
    ],
    casesTitle: '参与案例（虚构）',
    caseLabel: '虚构案例',
    cases: [
      { partner: 'Studio Aster-07', title: '上线前页面收集反馈', body: '通过上线前的介绍页面吸引关注，并根据反馈确定上线日期。' },
      { partner: 'Studio Lumen-12', title: '多语言介绍扩大用户', body: '准备四种语言的介绍，让其他地区的用户也能了解内容。' },
    ],
    faqTitle: '常见问题',
    faq: [
      { q: '申请后会立即入驻吗？', a: '不会。本演示只把申请保存在浏览器中，不会有审核或联系。' },
      { q: '哪些内容可以参加？', a: '假设为应用、游戏、条漫、音乐、视频、电子书等数字内容。' },
      { q: '推荐码是什么？', a: '附在每位负责人的链接或二维码上的代码，用于统计访问来源。' },
    ],
    form: {
      title: '合作伙伴申请',
      intro: '请填写以下信息。所有内容仅用于虚构演示。',
      company: '公司或团队名称',
      contact: '联系人姓名',
      email: '电子邮箱',
      emailHint: '演示仅接受 example.com 地址。',
      contentType: '内容类型',
      choose: '请选择',
      message: '留言（可选）',
      consent: '我已确认这是演示，输入内容只保存在此浏览器中。',
      submit: '保存申请',
      submitting: '保存中…',
      localNotice: '不会发送任何内容。申请只保存在此浏览器（IndexedDB）中，重置演示时删除。',
      success: '申请已保存。（编号 {id}）',
      failure: '保存失败。输入内容已保留，请重试。',
      failureFinal: '无法保存此申请。重试结果相同，请刷新演示后重新填写。',
      retry: '重试',
      contentTypes: { Game: '游戏', Webtoon: '条漫', Music: '音乐', Video: '视频', 'E-book': '电子书', App: '应用', Education: '教育', Lifestyle: '生活' },
      errors: {
        required: '此项为必填。',
        'too-long': '字数过多。',
        'invalid-email': '邮箱格式不正确。',
        'example-only': '只能填写 example.com 地址。',
        'invalid-type': '请从列表中选择。',
        consent: '请勾选确认框。',
      },
    },
  },
};

/** `{name}` 자리 치환(랜딩 문구용). */
export function fill(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
