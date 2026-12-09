import { caseStudySchema, type CaseStudy } from '@shared/registry/schema';

export const launchCalendarCase = caseStudySchema.parse({
  situation: [{
    source: 'original',
    text: {
      ko: '파트너 콘텐츠의 공개 일정이 뉴스·회의록·메신저에 흩어져 있었습니다. 담당자가 보드에 옮겨 적는 과정에서 누락과 중복을 뒤늦게 발견했습니다.',
      en: 'Partner content release dates were scattered across news, meeting notes and chat. Staff copied them to a board by hand and often noticed gaps and duplicates later.',
    },
  }],
  task: [{
    source: 'original',
    text: {
      ko: '흩어진 일정을 한 보드에 모으고, 새 일정을 수집해 보드에 등록하는 반복 업무를 줄이는 것이 목표였습니다.',
      en: 'My goal was to consolidate schedules on one board and reduce the recurring work of collecting and entering new dates.',
    },
  }],
  decisions: [{
    source: 'rebuild',
    decision: {
      ko: '공개 데모에서는 추출한 일정을 제안으로 올리고, 담당자가 승인한 뒤 카드에 반영하도록 했습니다.',
      en: 'In the public demo, I made extracted schedules into proposals that update a card after reviewer approval.',
    },
    why: {
      ko: '등록 전에 추출 날짜와 중복 여부를 확인하고, 이미 입력한 카드 정보는 보존할 수 있습니다.',
      en: 'Reviewers can check the extracted date and potential duplicates before publishing the change, while keeping data already on the card.',
    },
    alternatives: [{
      option: { ko: '추출 직후 자동 등록', en: 'Register immediately after extraction' },
      pros: { ko: '별도 승인 없이 곧바로 보드에 반영됩니다.', en: 'The board updates immediately without a separate approval step.' },
      cons: { ko: '잘못 추출한 날짜나 중복 일정을 반영 전에 확인하기 어렵습니다.', en: 'Incorrect dates and duplicates are harder to catch before they reach the board.' },
    }],
  }],
  actions: [
    {
      who: 'me',
      source: 'original',
      text: {
        ko: '카드의 출처·협업 상태·지원 항목을 설계하고, 소식 수집부터 일정 추출과 등록까지의 흐름을 기획했습니다.',
        en: 'I designed the source, collaboration status and support fields on each card, and planned the flow from collecting updates through extracting and registering dates.',
      },
    },
    {
      who: 'both',
      source: 'rebuild',
      text: {
        ko: 'AI 코딩 에이전트를 활용해 공개 데모를 구현하고, 승인 화면에서 기존 카드의 빈칸을 채우거나 새 카드를 만들도록 했습니다.',
        en: 'Using an AI coding agent, I built the public demo so that approval fills empty fields on an existing card or creates a new card.',
      },
    },
  ],
  result: { metricIds: ['M02'], notes: [] },
  errors: [{
    source: 'rebuild',
    problem: { ko: '공개 시점이 미정인 소식에서는 일정을 추출할 수 없습니다.', en: 'A date cannot be extracted from an announcement that leaves the release timing open.' },
    cause: { ko: '원문에 확정 날짜가 없습니다.', en: 'The source text contains no confirmed date.' },
    fix: { ko: '수신함에 날짜 없음으로 표시해 담당자가 검토할 수 있게 했습니다.', en: 'The inbox flags the missing date for manual review.' },
    verification: { ko: '날짜가 없는 소식에서 추출 실패가 반환되는지 자동 테스트로 확인했습니다.', en: 'An automated test verifies that an announcement without a date returns an extraction failure.' },
  }],
  learning: [{
    source: 'rebuild',
    text: {
      ko: '날짜 없음과 형식 오류를 구분하고, 승인 전에 병합될 내용을 보여줘야 담당자가 예외를 처리할 수 있습니다.',
      en: 'Reviewers can handle exceptions when missing dates and invalid formats are reported distinctly and proposed changes are visible before approval.',
    },
  }],
} satisfies CaseStudy);
