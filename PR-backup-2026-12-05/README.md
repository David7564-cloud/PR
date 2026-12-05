# David AI Portfolio

AI 기반 업무 자동화 역량을 **실제로 동작하는 데모**로 보여 주는 정적 포트폴리오입니다. 모든 데이터는 시드 기반으로 가상 생성되며, 외부 서버·API·AI 서비스에 연결하지 않습니다.

![홈 화면(다크·한국어)](screenshots/home-dark-ko.png)

## 무엇이 들어 있나

메뉴는 7개입니다: Home · Career · Projects · Business Impact · AI & Technology(AI Automation · Skills · Architecture · Quality & Security 탭) · Case Studies · About. 옛 주소(`/ai-automation`, `/skills`, `/architecture`, `/demo`)는 새 위치로 이동합니다.

| 구분 | 내용 |
|---|---|
| Home · Career | 경력 요약·핵심 역량·대표 프로젝트, 경력 타임라인과 관련 프로젝트(경력은 본인 진술) |
| 라이브 데모 | 데이터 분석·일정 자동화·모니터링·파트너 아웃리치·에이전트 오케스트레이션·웹 애플리케이션 데모. 목록은 `docs/specs/README.md` |
| 사례 카드 | 데모 없이 문제 → 해결 → 구조만 소개하는 사례(설계 단계 항목은 제목에 표시) |
| Business Impact | 프로젝트별 근거의 종류(자동 테스트·설계 문서·본인 진술)와, 처리 시간·건수·성공률 가정값으로 절감 효과를 계산하는 ROI Simulator(가상 시뮬레이션, 데모별 프리셋도 설명용 가정값) |
| AI & Technology | 역량 × 프로젝트 구현 매트릭스, 기술별 사용 프로젝트, 시스템 구조, 품질·보안 검사 |

## 원칙

- **가상 데이터만**: 시드 PRNG 로 만든 합성 데이터만 씁니다. 실제 회사·상품·사람 정보가 없습니다.
- **외부 요청 0건**: CSP 와 E2E 테스트로 같은 출처 밖 요청이 없음을 확인합니다.
- **AI 활용 표기의 정직성**: 원래 업무에 있던 AI 활용(`original`)과 재구현하며 더한 것(`added`)을 나눠 적고, 런타임 AI 가 없던 프로젝트는 그렇게 적습니다. 데모의 AI 기능은 결정적 MockLLM 으로 시연합니다.
- **재구현 작성 주체**: 공개 프로젝트는 실제 업무 도구를 합성 데이터로 독립 재구현한 것입니다. 재구현 코드와 테스트는 AI 코딩 에이전트가 작성했고, 요구사항, 설계 결정, 결과 확인과 공개 승인은 본인이 했습니다.
- **게이트 기반 공개**: 프로젝트마다 등록 → 공개 권한 → 보안 검사 → 일반화 → 재구현 → 합성 데이터 → 데모 → 등록 → 테스트 → 공개 승인 단계를 manifest 로 관리합니다.

## 실행 (Windows)

1. `setup.bat` — 의존성 설치
2. `start.bat` — 개발 서버(`http://localhost:5173`)
3. `test.bat` — 타입 검사·단위·E2E 테스트
4. `security-check.bat` — 보안 검사(저장소 밖 금칙어 목록 필요, `docs/run-guide.md` 참고)

## 화면

| 화면 | 다크·한국어 | 라이트·영어 |
|---|---|---|
| Career | ![Career 다크](screenshots/career-dark-ko.png) | ![Career 라이트](screenshots/career-light-en.png) |
| Projects | ![Projects 다크](screenshots/projects-dark-ko.png) | ![Projects 라이트](screenshots/projects-light-en.png) |
| Business Impact | ![Business Impact 다크](screenshots/impact-dark-ko.png) | ![Business Impact 라이트](screenshots/impact-light-en.png) |
| AI & Technology(AI Automation 탭) | ![AI & Technology AI Automation 탭 다크](screenshots/ai-automation-dark-ko.png) | ![AI & Technology AI Automation 탭 라이트](screenshots/ai-automation-light-en.png) |
| Case Studies | ![Case Studies 다크](screenshots/case-studies-dark-ko.png) | ![Case Studies 라이트](screenshots/case-studies-light-en.png) |
| 콘텐츠 매출 분석 스튜디오 | ![콘텐츠 매출 분석 스튜디오 다크](screenshots/demo-revenue-analytics-dark-ko.png) | ![Revenue Analytics Studio 라이트](screenshots/demo-revenue-analytics-light-en.png) |
| 콘텐츠 공개 일정 운영 보드 | ![콘텐츠 공개 일정 운영 보드 다크](screenshots/demo-launch-calendar-dark-ko.png) | ![Release Schedule Board 라이트](screenshots/demo-launch-calendar-light-en.png) |
| 외부 채널 랭킹 모니터링 | ![외부 채널 랭킹 모니터링 다크](screenshots/demo-market-watch-dark-ko.png) | ![External Ranking Monitor 라이트](screenshots/demo-market-watch-light-en.png) |
| 파트너 발굴·연락 파이프라인 | ![파트너 발굴·연락 파이프라인 다크](screenshots/demo-partner-outreach-dark-ko.png) | ![Partner Outreach Pipeline 라이트](screenshots/demo-partner-outreach-light-en.png) |
| AI 에이전트 업무 배정 사무실 | ![AI 에이전트 업무 배정 사무실 다크](screenshots/demo-agent-office-dark-ko.png) | ![AI Agent Task Office 라이트](screenshots/demo-agent-office-light-en.png) |
| 파트너 랜딩 + 추천 QR | ![파트너 랜딩 + 추천 QR 다크](screenshots/demo-partner-landing-dark-ko.png) | ![Partner Landing + Referral QR 라이트](screenshots/demo-partner-landing-light-en.png) |

## 문서

| 문서 | 위치 |
|---|---|
| 시스템 아키텍처 | `docs/architecture.md` |
| 실행 가이드 | `docs/run-guide.md` |
| 프로젝트별 기능 명세 | `docs/specs/` |
| 기술 스택 | `docs/tech-stack.md` |
| 프로젝트 인벤토리(카테고리 수준) | `docs/inventory.md` |
| 정보보안 검사 보고서 | `docs/security-report.md` |
| 테스트 결과 보고서 | `docs/test-report.md` |
| 이력서용 소개 문구 · 면접 설명 자료 | `docs/career/` |
| 공개 전 최종 체크리스트 | `docs/pre-publish-checklist.md` |

## 라이선스

- 코드·문서·이미지: 모든 권리 보유(All rights reserved). `LICENSE` 참고.
- 폰트: Paperlogy 원본 파일을 수정 없이 번들하며 SIL Open Font License 1.1 을 따릅니다(`shared/design-system/fonts/LICENSE.txt`).
- 자동 보안 검사 통과는 기밀·지식재산권 문제의 완전한 해결을 보장하지 않습니다. 공개 전에 사람이 따로 검토합니다.
