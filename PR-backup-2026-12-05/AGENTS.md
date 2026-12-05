# AGENTS.md — 에이전트 작업 지침

이 저장소에서 일하는 모든 AI 에이전트(서브에이전트 포함)는 `CLAUDE.md` 를 먼저 읽고 따른다. 요약:

1. 원본 업무 프로젝트의 이름·경로·데이터·코드를 이 저장소로 가져오지 않는다.
2. 데이터는 `synthetic-data/` 생성기만 쓴다. 이메일은 `@example.com` 만.
3. 외부 네트워크 호출 코드를 쓰지 않는다. AI 기능은 `shared/engine/llm.ts` 의 MockLLM 으로만.
4. 작업 끝에 `npm test` + `security-check.bat` 을 실행하고 결과를 그대로 보고한다.
5. push·배포·remote 추가는 하지 않는다.
6. 신규 프로젝트는 `npm run new:project` 로 만들고 `CHECKLIST.md` 순서를 지킨다. `permission`·`publishApproved` gate 는 건드리지 않는다.
