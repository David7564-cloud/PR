# 실행 가이드

## 준비

- Windows 10/11, Node.js 20 이상(`node -v`).
- 처음 한 번: `setup.bat` — 의존성 설치(`npm ci`)와 Playwright Chromium 설치.

## 명령

| 목적 | 명령 | 설명 |
|---|---|---|
| 개발 서버 | `start.bat` | `http://localhost:5173` 을 연다. 게이트 미완 항목도 "준비 중"으로 보인다 |
| 전체 테스트 | `test.bat` | 타입 검사 → 단위 테스트 → E2E |
| 보안 검사 | `security-check.bat` | 프로덕션 빌드 → 작업 트리·dist·git 이력 검사 |
| 독립 실행 검사 | `npm run standalone` | 커밋된 내용만으로 설치·빌드·단위 테스트(`npm run standalone -- --e2e` 는 E2E 포함) |
| 프로덕션 빌드 | `npm run build` | `dist/` 생성(소스맵 없음) |
| 문서 생성 | `npm run docs` | manifest 에서 기능 명세·기술 스택·이력서 문구·면접 자료 생성 |
| 스크린샷 | `npm run screenshots` | 프로덕션 빌드를 띄워 `screenshots/` 를 다시 만든다 |
| 공개 export 후보 | `npm run export:candidate` | HEAD 의 허용 파일만 저장소 밖 `../david-ai-portfolio-publish` 에 커밋 1개짜리 새 저장소로 만든다(게이트 미완 프로젝트 제외, 후보 표시, remote 없음). 작성자 이메일은 환경 변수 `EXPORT_AUTHOR_EMAIL` |
| 공개 export 최종 | `npm run export:public -- --out <폴더> [--replace]` | 실리는 항목이 모두 `publishApproved=true` 일 때만 만든다. `--dry-run` 은 검사만 |
| 신규 프로젝트 | `npm run new:project -- <id> --category <c> [--type live-demo\|case-study]` | 폴더·manifest·CHECKLIST 생성 |

## 데모 쓰는 법

- 주소 뒤에 `?seed=<숫자>` 를 붙이면 같은 가상 데이터가 다시 만들어진다. 화면 위쪽 배너에 현재 시드가 보인다.
- 툴바: 시드·재생성·초기화·데이터 추가·시나리오(정상·오류·빈 데이터).
- 데이터는 브라우저(IndexedDB)에만 저장된다. "초기화"로 지운다.

## 금칙어 목록(보안 검사)

- 보안 검사와 일부 테스트는 저장소 밖 금칙어 목록이 있어야 통과한다(목록 없이 "통과"하지 않도록 설계).
- 기본 위치 `%USERPROFILE%\.david-portfolio\denylist.txt`, 또는 환경 변수 `DAVID_PORTFOLIO_DENYLIST`. 한 줄에 한 항목(UTF-8). 형식은 `security/README.md`.
- 이 저장소를 받아 실행할 때는 막고 싶은 낱말로 자신만의 목록을 만든다.

## 문제 해결

| 증상 | 조치 |
|---|---|
| `[security] 금칙어 목록이 없습니다` | 위 금칙어 목록을 만든다 |
| 포트 5173·4173 사용 중 | 그 포트를 쓰는 프로세스를 끄고 다시 실행 |
| E2E 가 가끔 시간 초과 | PC 부하가 클 때 생긴다(기본 워커 3). 다른 무거운 작업을 끄거나 `npx playwright test --workers=2` 로 다시 실행 |
