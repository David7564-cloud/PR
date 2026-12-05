# 공개 전 최종 체크리스트

공개(GitHub push) 전에 위에서부터 차례로 확인한다. 자동 항목의 결과는 로컬 보고서(`docs/publish-report.local.md`, 커밋하지 않음)와 진행 기록에 남기고, 이 문서는 절차만 담는다. 자동 검사 통과는 기밀·지식재산권 문제의 완전한 해결을 보장하지 않는다.

## 1. 작업 저장소 자동 검사

- [ ] `test.bat` 통과(타입·단위·E2E)
- [ ] `security-check.bat` 통과(작업 트리·dist·git 이력)
- [ ] `npm run standalone -- --e2e` 통과
- [ ] E2E 외부 요청 0건(`tests/e2e/security.spec.ts`)
- [ ] 생성 문서 최신(`tests/unit/docs/generated-docs.test.ts`), 스크린샷 메타데이터 없음

## 2. 사용자 결정(사람만)

- [ ] 공개하는 모든 프로젝트 `permission=true`(게이트 미완 프로젝트는 export 에서 폴더째 빠진다)
- [ ] 폰트: 원본 Paperlogy TTF 를 수정 없이 번들(user-confirmed). 라이선스는 폰트 파일 메타데이터에 적힌 SIL Open Font License 1.1 로 `shared/design-system/fonts/LICENSE.txt` 에 저작권 표시와 전문을 넣었다. 배포처 조건이 이와 같은지 확인
- [ ] 코드 라이선스: 모든 권리 보유(All rights reserved, `LICENSE`)
- [ ] 작업 이력 문서(진행 기록·설계 결정)는 공개 저장소에서 뺀다(결정됨). export 의 `CLAUDE.md`·`AGENTS.md` 는 그 문서를 가리키지 않게 조정된다
- [ ] About 연락처 문구: 지금 "연락처는 공개 직전에 입력됩니다." 그대로 둘지, "GitHub 프로필의 연락 방법을 이용해 주세요." 로 바꿀지(이메일·전화·링크는 스캐너가 막는다)
- [ ] Partner Landing QR 값: 데모 상대 경로 유지(현재) / 공개 URL 기준 절대 주소(공개 URL 확정 뒤 별도 작업)
- [ ] "QR 코드" 상표 표기: 넣지 않음(현재) / 넣음(문구 ko/en)
- [ ] 아래 2-1 공개 콘텐츠 검토
- [ ] 공개하는 모든 프로젝트 `publishApproved=true`(그 전에는 후보 export 만 만든다)
- [ ] 공개 커밋 작성자 이메일(example.com 또는 GitHub no-reply). 주소는 저장소 파일에 쓰지 않고 export 명령에만 넘긴다

### 2-1. 공개 콘텐츠 검토(사실 여부·AI 활용 표기)

화면 확인: `start.bat` 후 각 프로젝트 상세(`#/projects/<id>`)와 `docs/specs/<id>.md`. 카드마다 기술 스택, "실제 동작/시뮬레이션"(사례 카드는 "원래 운영됨/설계만") 구분, 직접 한 일(contribution.me), 그리고 아래 AI 활용 문구(`original` = 원래 업무에 있던 활용, `added` = 재구현 때 추가)를 확인한다. 고칠 것은 manifest 를 고친 뒤 `npm run docs` 로 문서를 다시 만든다.

- [ ] 콘텐츠 공개 일정 운영 보드 / Release Schedule Board (라이브 데모)
  - [original] 원본: 헤드리스 AI 에이전트가 뉴스·회의록 텍스트에서 일정 항목(제목·날짜)을 JSON 으로 추출해 일정 보드에 자동으로 추가
  - [added] 데모: 같은 추출 단계를 규칙 기반 MockLLM 으로 결정적으로 시뮬레이션(실제 AI 호출 없음, 화면에 'AI 시뮬레이션' 표시)
  - [added] 재구현 추가: 추출 신뢰도 점수와 사람 승인(새 카드 등록·기존 카드 일정 갱신·반려) 단계
- [ ] AI 에이전트 업무 배정 사무실 / AI Agent Task Office (라이브 데모)
  - [original] 원본: AI 에이전트 SDK 세션으로 프로젝트를 찾아 역할 에이전트에게 배정하고 실행·승인·세션 이어가기를 처리했으며, 사무실 화면으로 상태를 보였음(샘플 프로젝트로만 검증, 운영 프로젝트에는 적용하지 않음)
  - [added] 데모: 라우팅·계획·결과 요약을 규칙 기반 MockLLM 으로 결정적으로 시뮬레이션(실제 AI 호출 없음, 화면에 'AI 시뮬레이션' 표시)
  - [added] 재구현 추가: 이 포트폴리오의 프로젝트 목록(manifest 레지스트리)을 라우팅 대상으로 쓰고 점수 근거(키워드·분야·기술·세션 맥락)를 공개
- [ ] 콘텐츠 매출 분석 스튜디오 / Revenue Analytics Studio (라이브 데모)
  - AI 활용 없음(화면에 "런타임 AI 기능 없음")
- [ ] 외부 채널 랭킹 모니터링 / External Ranking Monitor (라이브 데모)
  - AI 활용 없음(화면에 "런타임 AI 기능 없음")
- [ ] 파트너 발굴·연락 파이프라인 / Partner Outreach Pipeline (라이브 데모)
  - [original] 원본: 템플릿으로 쓴 소개 메일을 상대 언어(한·영·일·중)로 옮기는 번역에 LLM 을 사용(메일 본문 자체는 템플릿)
  - [added] 데모: 번역 단계를 언어별 템플릿 데이터를 쓰는 규칙 기반 MockLLM 으로 결정적으로 시뮬레이션(실제 AI 호출 없음, 화면에 'AI 시뮬레이션' 표시)
  - [added] 재구현 추가: 후보 특성(수집 소스·콘텐츠 유형)으로 맞춤 문장을 고르는 개인화 초안 단계
- [ ] 파트너 랜딩 + 추천 QR / Partner Landing + Referral QR (라이브 데모)
  - AI 활용 없음(화면에 "런타임 AI 기능 없음")
- [ ] 디자인 검수 스킬 / Design Review Skill (사례 카드)
  - [original] AI 코딩 에이전트가 스킬 지시에 따라 화면을 렌더·측정하고 단계별로 검사·수정합니다
- [ ] 후보 평가 AI 등급 (설계 단계) / AI Candidate Grading (design stage) (사례 카드)
  - AI 활용 없음(화면에 "런타임 AI 기능 없음"). 설계까지 했고 구현·운영되지 않았다고 표기
- [ ] `docs/career/` 의 이력서·면접 문구(위 manifest 내용에서 생성)
- [ ] `docs/inventory.md` 의 카테고리별 원본 수와 반영 표

### 2-2. 공개 승인 때 사용자가 그대로 둔 항목(user left unchanged at approval)

- About 연락처 문구: 자리표시("연락처는 공개 직전에 입력됩니다.") 그대로
- Partner Landing QR 값: 데모 상대 경로 그대로
- 디자인 검수 스킬 사례 카드 문구: 그대로
- 커밋 메시지의 AI 공동 작성자 표기(Co-Authored-By): 그대로
- 라이브 데모·사례 카드의 콘텐츠 유형 구성: 그대로
- 페이지 기본 테마: 다크(사용자 결정, 저장한 선택이 없으면 OS 색 설정과 무관하게 다크로 시작)

## 3. export

- [ ] `npm run export:public -- --dry-run --candidate` 의 제외 목록 확인(허용 목록 밖 파일이 의도한 것인지)
- [ ] 후보: `npm run export:candidate`(작성자 이메일은 환경 변수 `EXPORT_AUTHOR_EMAIL`) 성공, 보고서에 "후보(candidate)" 표시, 커밋 메시지 "candidate — DO NOT PUSH (not approved)", `.git/hooks/pre-push` 가 push 를 막음. 게이트가 바뀌면 같은 명령을 다시 실행한다
- [ ] 후보 폴더는 push 하지 않는다. 공개 승인 뒤에는 최종 export 를 새로 만든다(후보의 훅을 지우거나 우회하지 않는다)
- [ ] 최종(공개 승인 뒤): `npm run export:public -- --out ../david-ai-portfolio-publish --replace` 성공(실리는 항목이 모두 `publishApproved=true` 가 아니면 중단). 커밋 메시지 "chore: initial public release", pre-push 훅 없음
- [ ] export 저장소: 커밋 1개, remote 없음, 작업 트리 깨끗함
- [ ] export 도구가 중단하지 않음: 심볼릭 링크·서브모듈 없음, `projects/` 의 모든 파일이 manifest 있는 프로젝트 폴더 안, 실리는 텍스트 파일에 작업 문서 참조 없음. 게이트 미완 프로젝트는 폴더·E2E·스크린샷이 빠진다(공용 사전 키는 남음)
- [ ] export 안에 내부 설계·계획 문서, 검사 이력(`security/reports/`), `*.local.*`, 작업 이력 문서가 없음(`docs/publish-report.local.md` 의 제외 묶음으로 확인)
- [ ] export 안에서 `npm ci` → `npm run build` → `npm test` → `npm run test:e2e` → `npm run security -- --target all` → `npm run standalone -- --e2e` 통과

## 4. 사용자 로컬 최종 검증(사람만)

- [ ] export 폴더에서 `start.bat` 으로 전 페이지를 한·영, 다크·라이트, 좁은 화면으로 확인
- [ ] `screenshots/` 이미지와 README 표시 확인
- [ ] `docs/career/` 문구를 이력서·면접에 쓸 수 있는지 확인
- [ ] 공개 저장소가 비어 있는지 확인

## 5. 공개(사람의 명시 승인 뒤에만)

- [ ] 사용자가 "push 승인"을 직접 말함
- [ ] remote 추가와 push 는 export 폴더에서만(작업 저장소에는 remote 를 두지 않는다)
- [ ] push 뒤 공개 저장소 화면에서 파일 목록·README 확인
