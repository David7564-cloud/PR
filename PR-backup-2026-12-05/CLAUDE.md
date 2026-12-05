# David AI Portfolio — 작업 규칙

회사 정보 없이 AI 활용·자동화 역량을 실제 동작하는 데모로 보여 주는 정적 포트폴리오.

## 최우선 원칙 (기능·디자인·편의보다 우선)

1. 원본 업무 프로젝트는 읽기 전용. 이 저장소에 원본 경로·폴더명·회사명·상품·콘텐츠명·담당자명을 쓰지 않는다.
2. 원본 코드·문구·디자인·알고리즘을 복사하지 않는다. 일반화한 요구사항에서 독립 재구현한다.
3. 실제 데이터는 열지도, 변형하지도, 재사용하지도 않는다. 데이터는 `synthetic-data/` 생성기만 쓴다.
4. 외부 API·AI 서비스·메일 발송 코드를 만들지 않는다. 외부 연동은 Mock API·MockLLM 으로만.
5. GitHub push·배포·공개 URL 생성은 사용자 최종 승인 후에만. remote 추가도 승인 전 금지.
6. 커밋 작성자는 저장소 로컬 설정(David)을 쓴다. 전역 git 설정을 이 저장소에 쓰지 않는다.

## 금칙어 목록

- 위치: `%USERPROFILE%\.david-portfolio\denylist.txt` (저장소 밖, 평문·해시 모두 커밋 금지).
- 목록이 없으면 `security-check` 가 실패한다.

## 명령

| 목적 | 명령 |
|---|---|
| 설치 | `setup.bat` |
| 개발 서버 | `start.bat` (`npm run dev`) |
| 전체 테스트 | `test.bat` (typecheck + Vitest + Playwright) |
| 보안 검사 | `security-check.bat` (build → 소스·dist·git 이력) |
| 독립 실행 검사 | `npm run standalone` |
| 신규 프로젝트 | `npm run new:project -- <id> --category <c> [--type live-demo\|case-study]` |

## 커밋 전 필수

`npm test` 와 `security-check.bat` 이 모두 PASS 여야 커밋한다. 테스트 기대값을 바꿔 통과시키지 않는다.

## 신규 프로젝트 등록 프로세스

프로젝트 등록 → 공개 권한 확인 → 보안 검사 → 기능 일반화 → 독립 재구현 → 더미 데이터 생성 → 데모 구축 → 통합 포트폴리오 등록 → 테스트 → 공개 승인.

- 각 단계는 `manifest.json` 의 `gate` 값과 프로젝트 폴더의 `CHECKLIST.md` 로 관리한다.
- `publishApproved` 를 제외한 모든 gate 가 true 가 아니면 프로덕션 빌드에서 자동 제외된다.
- `permission`(공개 권한)과 `publishApproved`(공개 승인)는 사용자만 true 로 바꿀 수 있다.
- 데모를 추가하면 `apps/portfolio/src/demos.ts` 에 지연 로더를 한 줄 추가한다.
- manifest `aiUsage.origin` 은 원본에 실제로 있던 AI 활용만 `original`, 재구현 시 추가한 것은 `added`.

## 디렉터리

`apps/portfolio` 셸 · `projects/<category>/<id>` 데모·사례 · `shared/` 공용(디자인 시스템·컴포넌트·Mock API·엔진·레지스트리·i18n) · `synthetic-data/` 합성 데이터 · `security/` 스캐너 · `tests/` · `scripts/` · `docs/`.

## 사용자 확인 필수 (임의 진행 금지)

회사 자료 접근·사용 권한, 지식재산권·공개 권한, 외부 API 호출, 실제 데이터 전송, 원본 수정, 외부 배포, GitHub 업로드.
