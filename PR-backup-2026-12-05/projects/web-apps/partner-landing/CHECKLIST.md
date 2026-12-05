# 등록 체크리스트

manifest.json 의 gate 값과 함께 갱신한다. publishApproved 를 제외한 모든 단계가 true 여야 공개 빌드에 포함된다.

- [x] registered — 프로젝트 등록
- [x] permission — 공개 권한 확인 (사용자 승인 2026-11-30, "QR 인식 확인했어, P2-06 공개해")
- [x] securityScan — 원본 위험 평가 + 금칙어 목록 보강
- [x] generalized — 일반 비즈니스 문제로 재정의
- [x] reimplemented — 원본 코드 참조 없이 독립 재구현
- [x] syntheticData — 합성 데이터 생성기 연결
- [x] demo — 데모 화면 구현
- [x] listed — manifest 내용(ko/en) 완성
- [x] tested — 단위·E2E·security-check 통과
- [x] publishApproved — 사용자 최종 공개 승인 (2026-12-01, "최종 공개 승인")
