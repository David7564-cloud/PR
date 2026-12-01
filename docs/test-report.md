# 테스트 결과 보고서

- 기준: 공개 export 를 만든 작업 저장소 커밋(공개 저장소의 단일 커밋과 내용이 같다)
- 실행일: 2026-12-01
- 환경: Windows, Node v24.15.0, Playwright 1.65.1 (Chromium)

## 1. 요약

| 검사 | 명령 | 결과 |
|---|---|---|
| 타입 검사 | `npm run typecheck` | PASS |
| 단위 테스트 | `npm test` | 1022 passed |
| E2E | `npm run test:e2e` | 189 passed · 7 skipped(모바일 전용 항목은 desktop 에서 skipped) |
| 보안 검사 | `security-check.bat` | PASS (작업 트리·dist·git 이력) |
| 독립 실행 | `npm run standalone -- --e2e` | OK (커밋된 내용만으로 설치·빌드·단위 1022·E2E 189 passed · 7 skipped) |
| 공개 승인 가드 | `npm run export:public -- --dry-run` | 공개 승인 전 최종 export 는 exit 1 로 중단, 출력 폴더 생성 안 됨. 후보 export(`--candidate`)는 "후보"로 표시하고 만든다 |

검증 중 한 번은 E2E 1건이 테스트 본문이 아니라 Playwright 트레이스 파일 잠금(`EBUSY`, 브라우저 컨텍스트를 닫을 때)으로 실패했고 다시 실행해 통과했다. 독립 실행 검사에서 git 이 없는 압축 해제본에서도 돌도록 공개 가드 단위 테스트 1건을 고쳤다(위 표는 고친 뒤 결과).

## 2. 프로젝트별

프로젝트별 단위·E2E 테스트 수는 `docs/specs/<id>.md` 의 "테스트" 절(manifest `tests`)에 있다. 사례 카드는 데모가 없어 manifest 검증·라우트 E2E·사례 카드 E2E·보안 검사만 한다.

## 3. 범위

- 단위(Vitest): 시드 재현성, 엔터티 무결성, 시나리오, Mock API 핸들러, JobRunner, MockLLM, ROI·프리셋, 레지스트리 집계·필터, 스캐너 규칙, PNG 메타데이터 제거, 생성 문서 최신 여부, 공개 가드·허용 목록·export 지침 조정.
- E2E(Playwright, 1440px·375px): 전 라우트, 데모별 흐름, 테마·언어, 필터, 사례 카드, 오류 시나리오, 외부 요청 0건, 한·영 화면·DOM·스토리지 금칙어.

## 4. 자동 검사로 확인하지 않는 것

- 화면의 시각적 품질(스크린샷을 사람이 확인).
- QR 코드의 실기기 카메라 인식(사용자 확인 항목, Partner Landing 은 확인됨).
- 사례 카드·데모 문구의 사실 여부와 AI 활용 표기(사용자 확인 항목, `docs/pre-publish-checklist.md` 2-1).
