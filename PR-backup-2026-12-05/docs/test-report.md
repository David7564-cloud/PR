# 테스트 결과 보고서

- 기준: 브랜치 `feat/redesign-1`, 개편 1차(커밋 897bd94) 뒤 공개 전 수정을 반영한 작업 트리. 이 보고서와 같은 커밋 묶음에 들어간 코드로 실행했다
- 실행일: 2026-12-02
- 환경: Windows, Node v24.15.0, Playwright 1.65.1 (Chromium)

## 1. 요약

| 검사 | 명령 | 결과 |
|---|---|---|
| 타입 검사 | `npx tsc --noEmit` | PASS |
| 단위 테스트 | `npx vitest run` | 1121 passed (144 파일) |
| E2E | `npx playwright test` | 221 passed · 9 skipped(모바일 전용 항목은 desktop 에서 skipped) |
| 보안 검사 | `security-check.bat` | PASS (작업 트리·dist·git 이력) |
| 독립 실행 | `npm run standalone -- --e2e` | 이번 수정 뒤에는 실행하지 않음. 개편 1차 커밋 897bd94 에서 OK (단위·E2E 221 passed · 9 skipped) |
| 공개 승인 가드 | `npm run export:public -- --dry-run` | 이번 수정 뒤에는 실행하지 않음. 2026-12-01 결과: 공개 승인 전 최종 export 는 exit 1 로 중단, 출력 폴더 생성 안 됨. 후보 export(`--candidate`)는 "후보"로 표시하고 만든다 |

개편 1차 커밋 897bd94 의 결과는 단위 1117 passed, E2E 221 passed · 9 skipped 였다. 이번 수정에서 단위 테스트 4건(새 템플릿의 대안·향후 개선, 대표 프로젝트 버튼의 초점 이동, 목차 버튼의 `aria-controls`, 상세 기여 섹션의 재구현 안내)을 더했다.

## 2. 프로젝트별

프로젝트별 단위·E2E 테스트 수는 `docs/specs/<id>.md` 의 "테스트" 절(manifest `tests`)에 있다. 사례 카드는 데모가 없어 manifest 검증·라우트 E2E·사례 카드 E2E·보안 검사만 한다.

## 3. 범위

- 단위(Vitest): 시드 재현성, 엔터티 무결성, 시나리오, Mock API 핸들러, JobRunner, MockLLM, ROI·프리셋, 레지스트리 집계·필터, 스캐너 규칙, PNG 메타데이터 제거, 생성 문서 최신 여부, 공개 가드·허용 목록·export 지침 조정.
- E2E(Playwright, 1440px·375px): 전 라우트, 메뉴 7개·옛 주소 리다이렉트·AI & Technology 탭·상세 목차, 데모별 흐름, 테마·언어, 필터, 사례 카드, 오류 시나리오, 외부 요청 0건, 한·영 화면·DOM·스토리지 금칙어.

## 4. 자동 검사로 확인하지 않는 것

- 화면의 시각적 품질(스크린샷을 사람이 확인).
- QR 코드의 실기기 카메라 인식(사용자 확인 항목, Partner Landing 은 확인됨).
- 사례 카드·데모 문구의 사실 여부와 AI 활용 표기(사용자 확인 항목, `docs/pre-publish-checklist.md` 2-1).
