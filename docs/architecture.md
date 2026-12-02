# 시스템 아키텍처

포트폴리오 자체의 구조를 설명한다. 각 데모의 구조도는 프로젝트 상세 페이지의 Architecture 섹션과 `docs/specs/<id>.md` 에 있다.

## 1. 런타임

- Vite + React + TypeScript 단일 페이지 앱(SPA). `HashRouter` 를 써서 정적 호스팅에서도 새로고침이 된다.
- 서버가 없다. 데모는 라우트(`#/demo/<id>`) 단위로 지연 로딩하고, 라우트마다 오류 경계를 둬 한 데모의 오류가 다른 화면으로 번지지 않는다.
- 프로덕션 HTML 에 CSP 메타 태그를 넣는다(`default-src 'self'`, `connect-src 'self'` 등). 외부 스크립트·웹 폰트 서비스·분석 도구가 없다.
- 소스맵을 만들지 않는다.

## 2. 계층

| 계층 | 위치 | 역할 |
|---|---|---|
| 셸 | `apps/portfolio/` | 라우터·레이아웃·메뉴 페이지(Home·Career·Projects·Business Impact·AI & Technology·Case Studies·About)·프로젝트 상세·데모 호스트 |
| 데모 | `projects/<category>/<id>/` | manifest + 화면(`src/`) + 데이터 생성기 + Mock API 핸들러 + 테스트 |
| 사례 카드 | `projects/case-studies/<id>/` | manifest 만(문제 → 해결 → 구조) |
| 공용 | `shared/` | 디자인 시스템·컴포넌트·데모 키트·Mock API·실행 엔진(JobRunner·MockLLM·ROI)·레지스트리·i18n·프로필(`shared/content/`) |
| 합성 데이터 | `synthetic-data/` | 시드 PRNG(mulberry32)·명칭 사전·공용 가상 세계·시나리오 |
| 보안 | `security/` | 금칙어·시크릿·연락처·인프라·업무 식별자·이미지 메타데이터 스캐너 |
| 스크립트 | `scripts/` | 레지스트리·신규 프로젝트·보안 검사·독립 실행 검사·문서 생성·스크린샷·공개 export |

## 3. 메뉴와 라우트

주 메뉴는 7개다.

| 메뉴 | 주소 | 내용 |
|---|---|---|
| Home | `#/` | 경력 요약·핵심 역량·대표 프로젝트(`profile.featured` 3개)·근거 요약·AI 원칙 |
| Career | `#/career` | 경력 요약·타임라인·업무 경험·협업·관련 프로젝트(본인 진술) |
| Projects | `#/projects` | 업무 영역·유형·기술 필터와 검색. 상세는 `#/projects/<id>`(15섹션·목차), 라이브 데모 목록은 `#/projects/demos` |
| Business Impact | `#/impact` | 프로젝트별 근거의 종류(status 모델)와 ROI Simulator(가정값 계산) |
| AI & Technology | `#/ai-technology/<tab>` | AI Automation(역량 × 프로젝트 매트릭스)·Skills·Architecture·Quality & Security 탭 |
| Case Studies | `#/case-studies` | 데모 포함 사례와 사례 카드 |
| About | `#/about` | 원칙·관심 직무·GitHub 링크·버전·갱신일 |

- 데모 화면은 `#/demo/<id>` 에서 지연 로딩한다.
- 옛 주소는 새 위치로 리다이렉트한다: `/ai-automation`·`/ai-technology` → `/ai-technology/automation`, `/skills` → `/ai-technology/skills`, `/architecture` → `/ai-technology/architecture`, `/demo` → `/projects/demos`. 옛 상세 링크 `?section=ai-workflow|overview|tests|stack` 은 새 섹션으로 매핑한다.

## 4. 데모의 데이터 흐름

```text
시드(?seed=N) → 공용 가상 세계 → 데모 생성기 → IndexedDB(데모별 네임스페이스)
화면 → mockFetch('METHOD /api/<demo>/...') → 핸들러(순수 함수) → { data, meta } 또는 { error: { code, message } }
          지연(시드 기반)과 시나리오별 오류(normal·error·empty)를 라우터가 주입
```

- 외부 연동(메일 발송·수집·AI)은 없다. 발송은 미리보기·토스트로, AI 는 규칙·템플릿 기반의 결정적 MockLLM 으로 시연하고 "AI 시뮬레이션" 배지를 단다.
- JobRunner 는 `queued → running → success | failed → retry` 상태 머신과 실행 이력을 공용으로 제공한다.

## 5. 레지스트리, 프로필, 공개 게이트

- `scripts/build-registry.ts` 가 `projects/**/manifest.json` 을 스키마로 검증해 레지스트리를 만든다. 카드·필터·상세·근거 분류·AI 매트릭스·Skills 가 여기서 채워진다. 구현 기능·자동화 수는 라이브 데모만 센다.
- 같은 스크립트가 `shared/content/profile.json`(경력·역량·대표 프로젝트·원칙·관심 직무·연락처)을 스키마로 검증하고, 경력·역량·대표 프로젝트가 가리키는 프로젝트 id 가 레지스트리에 있는지 확인한다. 브라우저 번들은 검증된 JSON 을 타입만 붙여 읽는다(zod 미포함).
- manifest `status` 는 구현 상태(`live-demo`·`design-only`·`in-development`), 데모 방식, 런타임 AI 방식(`mock-llm`·`rule-based`·`none`·`real-llm`), 원본 운영 여부(`self-reported`·`sample-only`·`not-used`·`unknown`), 근거 종류와 위치, 알려진 한계를 담는다. 마지막 검증일은 따로 저장하지 않고 `tests.updated` 에서 계산한다.
- manifest `story` 는 배경·핵심 결정(결정·근거·검토한 대안)·전후 비교·향후 개선을 담는다. 대안과 향후 개선은 근거 있는 것만 적고, 재구현에서 더한 기능을 다루는 문장은 "재구현에서는"으로 표시한다. `contribution` 은 문제 정의·요구사항·설계·업무 규칙·AI 지원 구현·본인 검증·공개용 재구현·미확인 항목으로 나눈다.
- manifest `gate` 10단계 중 `publishApproved` 를 뺀 9단계가 모두 true 인 항목만 프로덕션 빌드에 들어간다. `permission`·`publishApproved` 는 사람만 바꾼다.
- 공개 export(`npm run export:public`)는 게이트를 통과한 항목의 폴더만 싣는다(게이트 미완 프로젝트 폴더는 싣지 않는다). 후보 export(`--candidate`)는 `publishApproved` 를 보지 않고 "후보"로 표시하며, 최종 export 는 실리는 항목이 모두 `publishApproved=true` 일 때만 만들어진다. push 는 자동화하지 않는다.

## 6. 보안 파이프라인

| 단계 | 내용 |
|---|---|
| 정적 검사 | 작업 트리·빌드 산출물(dist)·git 메타데이터와 이력. 금칙어 목록은 저장소 밖에 둔다 |
| 런타임 검사 | Playwright 가 전 라우트를 한·영으로 돌며 외부 요청 0건과 화면·DOM·스토리지 금칙어를 확인 |
| 공개 | 허용 목록 기반 export → 단일 커밋 새 저장소 → 그 안에서 테스트·보안 검사·독립 실행 검사를 다시 실행 |

## 7. 테스트

- Vitest: 시드 재현성, 엔터티 무결성, 시나리오, Mock API 핸들러, JobRunner, MockLLM, ROI, 레지스트리 집계·필터, 스캐너 규칙, 생성 문서 최신 여부, 공개 가드.
- Playwright: 전 라우트, 데모별 흐름, 테마·언어, 375px·1440px, 오류 시나리오, 외부 요청 0건, 금칙어 검사.
- 독립 실행 검사: 커밋된 내용만 임시 폴더로 풀어 설치·빌드·테스트.
