# kdh_workspace 디자인 규칙

이 워크스페이스에서 웹페이지·HTML·UI 디자인을 만들거나 고칠 때(html_storage 등 기존 파일 수정 포함) 아래 순서를 따른다.

1. **스킬 적용**
   - 새로 만들 때: `design-taste-frontend`(안목, 안티-AI슬롭) → `impeccable`(레이아웃·타이포·순서·모션 점검) → `unslop`(AI 티 최종 점검)
   - 세부 인터랙션·모션 다듬기: `emil-design-eng`
   - 기존 페이지 개선: `impeccable`의 critique / polish / audit 계열 + `unslop`
   - `unslop` 적용법: 만들 때부터 `references/signs.md` 의 AI 티를 넣지 않고, 끝내기 전 그 목록과 SKILL.md 의 Checklist 로 점검한다. 한국어 화면은 `references/cjk.md` 를 먼저 읽는다. 방향 확인을 위해 멈추는 것은 사용자가 `/unslop` 을 직접 부른 경우뿐이다.
   - `unslop` 과 [UI_UX.md](UI_UX.md) 가 다르면 **UI_UX.md 가 우선**(예: 32px 굵은 제목, 눌림 표시, 정해진 색·모서리 값). 배치는 아래 4번의 모바일 우선을 따른다(unslop 의 데스크톱 비율 기준은 적용하지 않는다).
2. **Figma MCP**: 사용자가 Figma 링크나 레퍼런스를 주면 `figma` MCP로 디자인을 읽고 맞춰서 작업한다.
3. **Playwright MCP**: 화면을 만든 뒤 반드시 `playwright` MCP로 직접 열어 스크린샷을 확인하고(데스크톱 + 모바일 폭), 깨진 부분을 고친 다음 완료 보고한다.
4. 기본 한국어 UI, 모바일 우선(OPIC/SKCT 페이지는 모바일 사용 전제).
5. **[UI_UX.md](UI_UX.md) 를 반드시 따른다**: 눌림 표시, 진행률, 당겨서 새로고침, 새 버전 알림, 밀리는 탭, 설정 화면, 잠금.
