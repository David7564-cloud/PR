<!-- 이 문서는 `npm run docs` 가 manifest 에서 생성한다. 직접 고치지 말고 manifest 를 고친 뒤 다시 생성한다. -->

# 이력서용 프로젝트 소개 문구

> manifest 내용만으로 만든다. 검증할 수 없는 실제 업무 성과·수치는 쓰지 않는다. 데모의 데이터는 모두 가상으로 생성한 것이다.

## 콘텐츠 공개 일정 운영 보드 (Release Schedule Board)

- 형태: 합성 데이터로 독립 재구현한 라이브 데모
- 한 줄: 파트너 콘텐츠의 공개 일정을 리스트·월 캘린더·통계 보기와 구간별 카드 패널로 관리합니다. 마감 임박·지남·날짜 미정 카드는 빠른 조건과 할 일 레인으로 모이고, 가상 원천 3종의 소식에서 AI 시뮬레이션이 일정을 뽑으면 사람이 승인한 뒤에만 기존 카드에 합치거나 새 카드로 반영합니다.
- 직접 한 일: 흩어진 공개 일정을 한 보드로 모으는 운영 흐름 설계; 운영 피드백을 반영한 개선 우선순위 결정; 카드 상태 세 축(출처·협업 상태·지원 항목)과 카드 필드 설계; 소식 수집 → AI 추출 → 등록으로 이어지는 자동화 흐름 기획
- AI: 원래 업무: 헤드리스 AI 에이전트가 뉴스·회의록 텍스트에서 일정 항목(제목·날짜)을 JSON 으로 추출해 일정 보드에 자동으로 추가; 카드 정보로 AI 우선순위 점수(항목별 점수·신뢰도·추정 등급)를 내고, 사람이 등급 적용을 눌러야 내부 등급에 반영 / 재구현 때 추가: 데모: 일정 추출과 우선순위 점수를 규칙 기반 MockLLM 으로 결정적으로 시뮬레이션(실제 AI 호출 없음, 화면에 'AI 시뮬레이션' 표시); 재구현 추가: 추출 신뢰도 표시와 사람 검토·승인·반려 단계(승인 전에는 카드가 생기거나 바뀌지 않음)
- 기술: React, TypeScript, IndexedDB, SVG, Vitest, Playwright

**English**

- Format: Live demo rebuilt independently on synthetic data
- One line: Manage partner content release schedules with list, month calendar and stats views next to a card panel grouped by segment. Quick filters and to-do lanes gather cards that are due soon, overdue or undated, and when an AI simulation pulls dates from three synthetic sources, a person approves each item before it merges into an existing card or becomes a new one.
- My role: An operating flow that gathers scattered release schedules on one board; Prioritized improvements from operating feedback; Card status in three axes (source, collaboration status, support items) and card field design; Planned the collect → AI extract → register automation flow
- AI: Original: a headless AI agent extracted schedule items (title, date) as JSON from news and meeting-note text and added them to the schedule board automatically; an AI priority score (item scores, confidence, estimated grade) was produced from card data, and the internal grade changed only when a person applied it / Added in rebuild: Demo: schedule extraction and the priority score are simulated deterministically by a rule-based MockLLM (no real AI calls, labelled 'AI simulation'); Added in rebuild: an extraction confidence display and a human review, approve or reject step (nothing changes on the cards before approval)
- Stack: React, TypeScript, IndexedDB, SVG, Vitest, Playwright

## AI 에이전트 업무 배정 사무실 (AI Agent Task Office)

- 형태: 합성 데이터로 독립 재구현한 라이브 데모
- 한 줄: 채팅으로 지시하면 라우터가 이 포트폴리오의 프로젝트 목록에서 대상을 고르고(점수 표시) 역할 에이전트가 계획을 세웁니다. 사람이 승인하면 가상 도구 호출이 단계별로 실행되고, 세션은 저장해 다시 열 수 있습니다.
- 직접 한 일: 프로젝트·세션을 찾아다니는 시간을 줄이는 지시 → 배정 흐름; 역할 구성(분석·구현·QA·보고)과 사람 승인 게이트 기준 설계; 승인 전 실행 금지 규칙; 단계 실패 시 자동 재시도 규칙; 샘플 프로젝트 검증 범위와 운영 적용 보류 결정
- AI: 원래 업무: AI 에이전트 SDK 세션으로 프로젝트를 찾아 역할 에이전트에게 배정하고 실행·승인·세션 이어가기를 처리했으며, 사무실 화면으로 상태를 보였음(샘플 프로젝트로만 검증, 운영 프로젝트에는 적용하지 않음) / 재구현 때 추가: 데모: 라우팅·계획·결과 요약을 규칙 기반 MockLLM 으로 결정적으로 시뮬레이션(실제 AI 호출 없음, 화면에 'AI 시뮬레이션' 표시); 재구현 추가: 이 포트폴리오의 프로젝트 목록(manifest 레지스트리)을 라우팅 대상으로 쓰고 점수 근거(키워드·분야·기술·세션 맥락)를 공개
- 기술: React, TypeScript, SVG, IndexedDB, Vitest, Playwright

**English**

- Format: Live demo rebuilt independently on synthetic data
- One line: Type an instruction and a router picks a target from this portfolio's own project list, showing its scores, then role agents draft a plan. Once a person approves, simulated tool calls run step by step, and sessions are saved so you can reopen them.
- My role: An instruction-to-assignment flow that cuts the time spent hunting for projects and sessions; Designed the role set (analysis, build, QA, report) and the human approval gate criteria; Rule that nothing runs before approval; Rule that a failed step is retried automatically; Set the sample-project verification scope and decided to hold off on production use
- AI: Original: AI agent SDK sessions found the project, assigned it to role agents, and handled execution, approval and session continuation, with an office view of their status (verified on sample projects only, not used on production projects) / Added in rebuild: Demo: routing, planning and the result summary are simulated deterministically by a rule-based MockLLM (no real AI calls, labelled 'AI simulation'); Added in rebuild: this portfolio's own project list (manifest registry) is the routing target, and the score breakdown (keywords, field, tech stack, session context) is shown
- Stack: React, TypeScript, SVG, IndexedDB, Vitest, Playwright

## 콘텐츠 매출 분석 스튜디오 (Revenue Analytics Studio)

- 형태: 합성 데이터로 독립 재구현한 라이브 데모
- 한 줄: 가상 거래액 약 4만 행(730일)을 기간·파트너·콘텐츠·장르·국가·유통 채널·담당자로 거르고, KPI 6칸과 개요·파트너·국가·결제수단·데일리 등 세부 탭으로 봅니다. 조건은 주소에 남아 같은 화면을 공유할 수 있고, CSV 업로드 → 검증 → 적재 파이프라인도 직접 체험합니다.
- 직접 한 일: 채널마다 흩어진 매출을 한 화면에서 비교하는 분석 흐름 설계; 운영 피드백을 반영한 개선 우선순위 결정; 지표 화면 구성; 수집 → 검증 → 적재로 이어지는 데이터 파이프라인 흐름 기획; 지표 정의(기간 합계·전일 대비·전월 대비·채널 점유율)
- AI: 런타임 AI 없음(설계·개발 단계에서 AI 코딩 에이전트 활용)
- 기술: React, TypeScript, IndexedDB, SVG, Vitest, Playwright

**English**

- Format: Live demo rebuilt independently on synthetic data
- One line: Filter about 40,000 synthetic revenue rows (730 days) by period, partner, content, genre, country, channel and manager, and read six KPIs with detail tabs for overview, partners, countries, payment methods, daily figures and more. Filters live in the address so the same view can be shared, and you can try a CSV upload → validate → load pipeline yourself.
- My role: An analysis flow that compares revenue scattered across channels on one screen; Prioritized improvements from operating feedback; Screen layout for the metrics; Planned the collect → validate → load data pipeline; Metric definitions (period total, day-over-day, month-over-month, channel share)
- AI: No runtime AI (AI coding agents used for design and development)
- Stack: React, TypeScript, IndexedDB, SVG, Vitest, Playwright

## 외부 채널 랭킹 모니터링 (External Ranking Monitor)

- 형태: 합성 데이터로 독립 재구현한 라이브 데모
- 한 줄: 가상 외부 유통 채널의 일일 상위 100 랭킹을 모아 전일 대비 변동과 우리 채널 취급 여부를 보여 주고, 수집 작업의 재시도·회차 누락·지연을 헬스 패널로 감시합니다.
- 직접 한 일: 매일 눈으로 보던 외부 랭킹 확인을 자동 수집·리포트로 바꾸는 흐름 설계; 리포트 구성 결정; 우리 채널 취급 여부 판정 기준 결정; 실패 재시도·회차 누락을 실패로 보는 운영 규칙 정의
- AI: 런타임 AI 없음(설계·개발 단계에서 AI 코딩 에이전트 활용)
- 기술: React, TypeScript, IndexedDB, Vitest, Playwright

**English**

- Format: Live demo rebuilt independently on synthetic data
- One line: Collects daily top-100 rankings from fictional external channels, shows day-over-day changes and whether our channel carries each item, and watches the collection jobs for retries, missed runs and staleness.
- My role: Turning daily manual ranking checks into automatic collection and reporting; Defined the report layout; Defined the carry-check criteria; Defined operating rules for retries and treating missed runs as failures
- AI: No runtime AI (AI coding agents used for design and development)
- Stack: React, TypeScript, IndexedDB, Vitest, Playwright

## 파트너 발굴·연락 파이프라인 (Partner Outreach Pipeline)

- 형태: 합성 데이터로 독립 재구현한 라이브 데모
- 한 줄: 가상 소스에서 파트너 후보를 모아 기존 파트너를 걸러 내고, AI 시뮬레이션(규칙 기반 MockLLM)이 맞춤 문장을 고르고 소개 메일 템플릿을 4개 언어로 채워 옮긴 초안 중 사람이 승인한 건만 일일 한도 안에서 발송 큐로 보냅니다(발송은 시뮬레이션).
- 직접 한 일: 스프레드시트·수동 메일로 하던 파트너 발굴·연락을 단계가 있는 파이프라인으로 재구성; 후보 수집 → 기존 파트너 제외 → 연락 → 추적 단계와 상태 모델 설계; 템플릿 메일과 다국어 번역 흐름 기획; 발송 한도·dry-run 기본값·반송 주소 정리 같은 운영 안전장치 기준 결정
- AI: 원래 업무: 템플릿으로 쓴 소개 메일을 상대 언어(한·영·일·중)로 옮기는 번역에 LLM 을 사용(메일 본문 자체는 템플릿) / 재구현 때 추가: 데모: 번역 단계를 언어별 템플릿 데이터를 쓰는 규칙 기반 MockLLM 으로 결정적으로 시뮬레이션(실제 AI 호출 없음, 화면에 'AI 시뮬레이션' 표시); 재구현 추가: 후보 특성(수집 소스·콘텐츠 유형)으로 맞춤 문장을 고르는 개인화 초안 단계
- 기술: React, TypeScript, IndexedDB, Vitest, Playwright

**English**

- Format: Live demo rebuilt independently on synthetic data
- One line: Collect partner candidates from synthetic sources, filter out existing partners, let an AI simulation (rule-based MockLLM) pick a tailored sentence and render the intro mail template in four languages, and send only human-approved drafts through a daily-capped queue (sending is simulated).
- My role: Turned spreadsheet-and-manual-mail partner outreach into a staged pipeline; Designed the collect → exclude existing → contact → track stages and status model; Planned the template mail and multilingual translation flow; Set operating safeguards such as send caps, dry-run by default and bounced-address cleanup
- AI: Original: an LLM translated template-based intro mails into the recipient's language (Korean, English, Japanese, Chinese); the mail content itself came from templates / Added in rebuild: Demo: the translation step is simulated deterministically by a rule-based MockLLM that uses per-language template data (no real AI calls, labelled 'AI simulation'); Added in rebuild: a personalized draft step that picks a tailored sentence from candidate traits (source and content type)
- Stack: React, TypeScript, IndexedDB, Vitest, Playwright

## 파트너 랜딩 + 추천 QR (Partner Landing + Referral QR)

- 형태: 합성 데이터로 독립 재구현한 라이브 데모
- 한 줄: 가상 유통 채널의 파트너 프로그램 랜딩(한·영·일·중)과 신청 폼, 담당자별 추천 코드·QR, 방문·전환 통계를 브라우저 안에서만 동작하게 재구현했습니다.
- 직접 한 일: 신청서 앞에 프로그램 소개를 두고 유입 경로를 남기는 흐름 설계; 통계 항목 기획; 담당자별 추천 코드·QR 운영 방식 기획; 다국어 랜딩 구성; 랜딩 문구 기준 정리
- AI: 런타임 AI 없음(설계·개발 단계에서 AI 코딩 에이전트 활용)
- 기술: React, TypeScript, SVG, IndexedDB, Vitest, Playwright

**English**

- Format: Live demo rebuilt independently on synthetic data
- One line: A partner program landing page for a fictional distribution channel (Korean, English, Japanese, Chinese) with an application form, per-staff referral codes and QR codes, and visit and conversion stats, all running inside the browser.
- My role: Put a program introduction before the form and keep the referral route; Planned the stats to track; Planned how per-staff referral codes and QR codes are used; Structured the multilingual landing page; Set the guidelines for the landing copy
- AI: No runtime AI (AI coding agents used for design and development)
- Stack: React, TypeScript, SVG, IndexedDB, Vitest, Playwright

## 디자인 검수 스킬 (Design Review Skill)

- 형태: 사례 소개(데모 없음)
- 한 줄: 기존 웹 화면의 디자인 검수·개선을 AI 코딩 에이전트가 정해진 단계 순서로 진행하도록 묶은 에이전트 스킬(지시 문서) 사례입니다.
- 직접 한 일: 검수 단계와 순서 설계; 보고서 형식 정의; 단계별 완료 기준 설계; 수정 전 멈춤 지점 정의
- AI: 원래 업무: AI 코딩 에이전트가 스킬 지시에 따라 화면을 렌더·측정하고 단계별로 검사·수정합니다
- 기술: Markdown, AI coding agent, Browser automation

**English**

- Format: Case study (no demo)
- One line: An agent skill (an instruction document) that makes an AI coding agent review and improve the design of an existing web page in a fixed order of stages.
- My role: Designed the stages and their order; Defined the report format; Designed the per-stage exit criteria; Defined the stop point before edits
- AI: Original: An AI coding agent follows the skill to render and measure the page, then checks and fixes it stage by stage
- Stack: Markdown, AI coding agent, Browser automation

## 후보 평가 AI 등급 (설계 단계) (AI Candidate Grading (design stage))

- 형태: 사례 소개(데모 없음)
- 한 줄: 파트너·콘텐츠 후보 카드를 여러 평가 항목으로 점수화하고 AI 가 추정 등급과 근거를 제안하는 흐름을 설계한 사례입니다. 설계까지 마쳤고 구현·운영되지 않았습니다.
- 직접 한 일: AI 추정 등급이 들어갈 검토 흐름 설계; 평가 항목과 점수화 방식 정의
- AI: 런타임 AI 없음(설계·개발 단계에서 AI 코딩 에이전트 활용)
- 기술: Workflow design, Markdown

**English**

- Format: Case study (no demo)
- One line: A design for scoring partner and content candidate cards on several criteria, with AI proposing an estimated grade and its reasons. The design was completed, but it has not been built or operated.
- My role: Designed the review flow that includes the AI-estimated grade; Defined the criteria and the scoring approach
- AI: No runtime AI (AI coding agents used for design and development)
- Stack: Workflow design, Markdown
