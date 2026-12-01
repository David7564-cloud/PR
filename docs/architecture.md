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
| 셸 | `apps/portfolio/` | 라우터·레이아웃·메뉴 페이지(Home·Projects·Live Demo·AI Automation·Skills·Architecture·Case Studies·About)·ROI |
| 데모 | `projects/<category>/<id>/` | manifest + 화면(`src/`) + 데이터 생성기 + Mock API 핸들러 + 테스트 |
| 사례 카드 | `projects/case-studies/<id>/` | manifest 만(문제 → 해결 → 구조) |
| 공용 | `shared/` | 디자인 시스템·컴포넌트·데모 키트·Mock API·실행 엔진(JobRunner·MockLLM·ROI)·레지스트리·i18n |
| 합성 데이터 | `synthetic-data/` | 시드 PRNG(mulberry32)·명칭 사전·공용 가상 세계·시나리오 |
| 보안 | `security/` | 금칙어·시크릿·연락처·인프라·업무 식별자·이미지 메타데이터 스캐너 |
| 스크립트 | `scripts/` | 레지스트리·신규 프로젝트·보안 검사·독립 실행 검사·문서 생성·스크린샷·공개 export |

## 3. 데모의 데이터 흐름

```text
시드(?seed=N) → 공용 가상 세계 → 데모 생성기 → IndexedDB(데모별 네임스페이스)
화면 → mockFetch('METHOD /api/<demo>/...') → 핸들러(순수 함수) → { data, meta } 또는 { error: { code, message } }
          지연(시드 기반)과 시나리오별 오류(normal·error·empty)를 라우터가 주입
```

- 외부 연동(메일 발송·수집·AI)은 없다. 발송은 미리보기·토스트로, AI 는 규칙·템플릿 기반의 결정적 MockLLM 으로 시연하고 "AI 시뮬레이션" 배지를 단다.
- JobRunner 는 `queued → running → success | failed → retry` 상태 머신과 실행 이력을 공용으로 제공한다.

## 4. 레지스트리와 공개 게이트

- `scripts/build-registry.ts` 가 `projects/**/manifest.json` 을 스키마로 검증해 레지스트리를 만든다. 홈 수치·카드·필터·AI 매트릭스·Skills 가 여기서 채워진다. 구현 기능·자동화 수는 라이브 데모만 센다.
- manifest `gate` 10단계 중 `publishApproved` 를 뺀 9단계가 모두 true 인 항목만 프로덕션 빌드에 들어간다. `permission`·`publishApproved` 는 사람만 바꾼다.
- 공개 export(`npm run export:public`)는 게이트를 통과한 항목의 폴더만 싣는다(게이트 미완 프로젝트 폴더는 싣지 않는다). 후보 export(`--candidate`)는 `publishApproved` 를 보지 않고 "후보"로 표시하며, 최종 export 는 실리는 항목이 모두 `publishApproved=true` 일 때만 만들어진다. push 는 자동화하지 않는다.

## 5. 보안 파이프라인

| 단계 | 내용 |
|---|---|
| 정적 검사 | 작업 트리·빌드 산출물(dist)·git 메타데이터와 이력. 금칙어 목록은 저장소 밖에 둔다 |
| 런타임 검사 | Playwright 가 전 라우트를 한·영으로 돌며 외부 요청 0건과 화면·DOM·스토리지 금칙어를 확인 |
| 공개 | 허용 목록 기반 export → 단일 커밋 새 저장소 → 그 안에서 테스트·보안 검사·독립 실행 검사를 다시 실행 |

## 6. 테스트

- Vitest: 시드 재현성, 엔터티 무결성, 시나리오, Mock API 핸들러, JobRunner, MockLLM, ROI, 레지스트리 집계·필터, 스캐너 규칙, 생성 문서 최신 여부, 공개 가드.
- Playwright: 전 라우트, 데모별 흐름, 테마·언어, 375px·1440px, 오류 시나리오, 외부 요청 0건, 금칙어 검사.
- 독립 실행 검사: 커밋된 내용만 임시 폴더로 풀어 설치·빌드·테스트.
