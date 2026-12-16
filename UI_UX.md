# UI/UX 규칙 (kdh_workspace 공통)

이 폴더에서 화면을 만들거나 고칠 때는 이 문서대로 한다. 아이폰 홈 화면에 추가해 쓰는 웹앱을 기준으로 한다.

## 어디에서 왔나

- **가계부(`money/moneybook`)**: 눌림 표시, 진행률, 당겨서 새로고침, 새 버전 알림. money 의 md 문서에는 UI 설명이 거의 없어 **코드를 읽고 정리**했다.
- **Apple Human Interface Guidelines**: [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons), [Managing accounts](https://developer.apple.com/design/human-interface-guidelines/managing-accounts)
- **GitHub**: [Embla Carousel](https://github.com/davidjerleke/embla-carousel) (MIT, 옆으로 밀기)
- **HIG (2026-12-17 두 앱 통일)**: `toolbars.md`, `buttons.md`, `typography.md`, `color.md`, `layout.md` (`.claude/skills/apple-design/references/hig/`)
- 적용 예: `stock/web`, `money/moneybook`

## 1. 누를 수 있는 것은 누르는 순간 보인다

HIG: "Always include a press state for a custom button. Without a press state, a button can feel unresponsive."

- 손가락이 닿는 즉시 **회색으로 눌리고**, 떼면 0.28초에 걸쳐 걷힌다. 버튼·탭·접힘 줄(summary)·눌리는 링크 모두.
- 버튼은 살짝 줄어든다(`scale(0.97)`). 진한 바탕 버튼은 회색이 안 보이므로 밝게 덮는다.
- 전역 CSS 한 곳에서 처리한다. 가계부 `app/globals.css` 의 `button::after` 블록을 그대로 쓴다.

```css
button, summary, [role="tab"] { position: relative; }
button::after, summary::after, [role="tab"]::after { content: ""; position: absolute; inset: 0; border-radius: inherit;
  background: oklch(0.2 0.01 286 / 16%); box-shadow: inset 0 2px 6px oklch(0.2 0.01 286 / 18%);
  opacity: 0; pointer-events: none; transition: opacity 0.28s ease-out; }
button:not(:disabled):active::after, summary:active::after, [role="tab"]:active::after { opacity: 1; transition-duration: 0s; }
```

- **iOS 함정**: 문서에 `touchstart` 리스너가 하나도 없으면 `:active` 가 안 먹는다. 빈 리스너를 건다(`Guard.tsx`, 가계부 `MobileShell.tsx`).
- `-webkit-tap-highlight-color: transparent` 로 사파리 기본 하이라이트는 끈다.
- 누르는 영역은 최소 44×44pt (HIG).

## 2. 바로 끝나지 않으면 돌고 있음을 보인다

HIG: "Configure a button to display an activity indicator when you need to provide feedback about an action that doesn't instantly complete."

- 버튼 안에 도는 아이콘 + 바뀐 글자("확인 중"), 그동안 비활성.
- 새로고침은 `RotateCw` 아이콘이 돈다. 톱니바퀴처럼 화면을 옮기는 버튼도 옮겨질 때까지 돈다.

## 3. 오래 걸리면 검은 화면 대신 진행률

가계부 `LoadProgress.tsx` 방식(주식은 `LoadBar.tsx`).

- 서버가 몇 % 끝났는지는 알 수 없으므로 **이 기기의 최근 5번 시간의 중앙값**으로 예상 진행을 그린다.
- 90%까지는 예상 시간에 맞춰 차고, 늦어지면 아주 천천히, 응답이 와야 끝난다. "약 3초", 4초 넘게 늦으면 "평소보다 오래 걸리고 있어요".
- 앱 코드가 붙기 전에도 막대가 움직이게 CSS 애니메이션으로 시작한다.
- 서버에서 그리는 화면은 `loading.tsx` 로 뼈대(skeleton)를 먼저 보낸다. 값이 없을 때 "0원", "없음"으로 보이면 안 된다.

**앱을 켤 때는 대기 전용 화면** (2026-12-13 사용자 결정, `Splash.tsx`). 네이티브 앱의 부트스플래시 방식: 켜는 순간부터 화면 전체를 덮고 0%부터 센다. **저장해 둔 값이 그려지면 100%**이고 1초 안팎을 목표로 한다(2026-12-14 사용자 결정. 전에는 KB 잔고까지 기다렸다). KB 잔고처럼 느린 값은 홈에서 작은 도는 아이콘을 보이며 이어서 바꾼다. 화면 안에서의 새로고침은 위의 막대 방식 그대로다. 서비스 워커가 저장해 둔 대기 화면을 바로 보여줘 검은 화면이 없게 한다.

## 4. 새로고침은 한 가지 동작

- 오른쪽 위 버튼과 **맨 위에서 아래로 당기기**는 같다: 정보를 새로 가져온 뒤 앱 코드까지 다시 불러온다.
- 당기면 둥근 아이콘이 따라 내려오며 돌고, 56px 넘게 당기면 실행한다. 옆으로 미는 중에는 무시한다.
- `overscroll-behavior-y: contain` 으로 브라우저 기본 새로고침과 겹치지 않게 한다.

## 5. 새 버전 알림

- 빌드할 때 시각을 `NEXT_PUBLIC_BUILD` 로 박고, 서버의 값(`/api/version`)과 견준다. **서버가 더 새것이면** 첫 화면에 가계부와 같은 모양으로 알린다: 제목 바로 아래 작은 파란 글자 "새 버전으로 업데이트"(누르면 다시 불러온다)와 새로고침 아이콘의 빨간 점. 따로 상자를 띄우지 않는다.
- 앱을 열 때, 다시 돌아올 때, 열어 두면 1분마다 확인한다.

## 6. 탭은 손가락을 따라 밀린다

- 직접 만들지 말고 Embla Carousel 을 쓴다(`Tabs.tsx`). 손가락을 따라 움직이고, 선택 표시(pill)도 같이 미끄러진다.
- 탭 안의 가로 스크롤 줄에는 `data-noswipe` 를 붙인다.
- 보이지 않는 탭은 `inert`, 높이는 보이는 탭에 맞춘다. `prefers-reduced-motion` 이면 바로 넘긴다.
- 탭 이름 아래에 지금 할 일 개수(매도 n · 매수 n)를 적는다.

## 7. 설정은 따로 된 화면

- 탭에 "더보기"를 두지 않는다. 톱니바퀴 → `/settings`, 왼쪽 위 뒤로.
- 설정 화면은 카드 묶음 + 접힘 줄. 첫 화면에는 지금 볼 것만 둔다.

## 8. 로그인

HIG: 인증 방법의 이름을 버튼에 적는다("Face ID로 로그인"). 기기에서 쓸 수 있는 방법만 말한다.

- **로그인은 1년에 한 번.** 그동안은 앱을 열면 바로 첫 화면이다. 비밀번호를 바꾸면 모두 다시 로그인한다. (2026-12-13 사용자 결정. 잠금 해제된 휴대폰을 든 사람은 볼 수 있다)
- 로그인 화면은 Face ID 창을 먼저 띄우고, 바로 아래에 **"비밀번호 입력"을 항상** 둔다.
- 5번 실패하면 비밀번호만 받는다.
- 웹앱의 한계: 아이폰의 패스키 확인 창("패스키 사용")은 애플 시스템 화면이라 건너뛸 수 없다. Face ID 를 바로 부르는 것은 네이티브 앱만 된다.

## 9. 화면은 먼저 그리고, 새 값은 나중에

- 앱을 켤 때도 아래대로다. 3장의 대기 화면은 화면이 그려질 때까지만 덮는다(2026-12-14).
- 서버 화면은 DB 에 저장해 둔 값으로 바로 그린다. 느린 외부 호출(증권사 API 등)은 화면이 뜬 뒤에 부른다(stale-while-revalidate).
- 화면 옮기기 링크는 `<Link prefetch>`, `staleTimes` 로 방금 본 화면은 다시 받지 않는다.
- 새로고침은 화면을 막지 않는다: 빠른 값 먼저, 오래 걸리는 분석은 진행률을 보이며 뒤에서.
- 주기 확인은 "바뀐 시각"만 묻고, 달라졌을 때만 다시 가져온다.

## 10. 그 밖

- 한국어, 모바일 우선. 상승=빨강, 하락=파랑, 색만으로 구분하지 않고 글자를 함께 쓴다.
- 화면을 만든 뒤에는 휴대폰 폭과 데스크톱 폭을 스크린샷으로 확인한다.

## 11. 밝은 화면은 애플 기본 앱처럼 (2026-12-14 사용자 결정, `stock/web`)

메모·미리 알림·사진의 방식. 근거는 HIG `color.md`, `typography.md`, `layout.md`, `sheets.md`.

- 바탕은 **흰색**, 묶음은 옅은 회색(`#f5f5f7`), 묶음 안의 작은 상자는 다시 흰색. 그림자 대신 면 색으로 나눈다.
- 글자는 검정(`#1d1d1f`)·회색(`#626267`). 글꼴은 `-apple-system`(아이폰에서는 SF)을 맨 앞에 둔다.
- 화면 제목은 큰 제목(32px 굵게). 탭은 회색 줄 위에 흰 알약이 미끄러지는 분할 컨트롤.
- 색 하나는 뜻 하나: 주식 앱에서 빨강=상승, 파랑=하락이므로 누르는 버튼은 검정으로 한다.
- 대기 화면(`launch.html`, `Splash.tsx`, `public/splash/`)도 같은 흰 바탕.
- 홈 화면 아이콘도 기본 앱처럼 **두 색**(2026-12-14 사용자 결정): 흰 바탕 + 빨강 그림 하나(알림 종 안의 오르는 화살표). 같은 색의 명암과 옅은 그림자로만 입체감을 준다. 검은 바탕, 격자선, 글자는 넣지 않는다. 그림을 바꿀 때는 파일 이름도 바꾼다(아이폰이 옛 아이콘을 붙잡는다).

- 좋은 내용은 빨강, 나쁜 내용은 파랑 꼬리표에 **글자(긍정·부정)를 함께** 쓴다.
- "알림이 꺼져 있습니다" 같은 안내는 **기기의 실제 상태**를 읽어 꺼져 있을 때만 보인다. 켠 직후와 화면으로 돌아올 때 다시 확인한다.

## 12. 떠 있는 버튼과 아래에서 올라오는 시트 (`Chat.tsx`)

- 52px 둥근 버튼, 엄지가 닿는 아래 옆. 넘기는 동안 흐려지고, 내용을 가리면 끌어서 옮긴다(자리 기억). 목록 아래에 버튼만큼 여백을 둔다.
- 시트는 0.42초 `cubic-bezier(0.32,0.72,0,1)` 로 올라온다. 손잡이를 아래로 끌기·바깥 누르기·닫기 버튼·Esc 로 닫는다. `<dialog>` 를 써서 뒤 화면을 막는다.
- 아이폰 키보드가 올라오면 `visualViewport` 높이에 맞춘다. 입력 글자는 16px 이상(확대 방지).
- `prefers-reduced-motion` 이면 바로 뜬다(전역 CSS).

## 13. 스크롤 효과 (2026-12-17, 두 앱)

매일 여러 번 여는 앱이라 **상태를 알려주는 효과만** 쓴다. 숫자는 뜨자마자 읽혀야 한다.

- **고정 헤더**: 맨 위에서는 경계선이 없고, 내용이 밑으로 들어가면 선이 생긴다. 가계부는 월 선택 줄이 가려지면 제목 자리에 "2026년 12월"이 보인다(높이는 그대로). 주식은 탭 줄만 붙는다. 고정 줄을 두 개 쌓지 않는다.
- **스크롤 스냅**: 가로 칩 줄은 칩 앞머리에 맞춰 멈춘다(`snap-x`, 강제하지 않음).
- **당겨서 새로고침**: 56px 를 넘으면 아이콘의 색과 크기가 바뀐다.
- **쓰지 않는다**: 패럴랙스, 스크롤 리빌, 진행 표시줄, 핀 고정, 줌, 스크럽, 글자 채우기, 무한 스크롤. 소개 페이지·긴 글에 맞는 효과이거나, 볼 때마다 내용을 늦게 보여준다. 가계부는 한 달 내역을 이미 다 받아 둔다.

## 14. 두 앱이 같이 쓰는 모양 (2026-12-17 사용자 요청으로 통일, `stock/web` · `money/moneybook`)

사용자가 요청한 것은 "공통 요소 통일"이고, 아래 값은 11장과 HIG 를 기준으로 작업하며 고른 것이다. 11장에서는 면 색, 글자 색, 글꼴, 검정 버튼만 가계부에도 적용한다(꼬리표 색, 아이콘, 대기 화면은 주식 앱만).

두 앱에 모두 있는 것은 같은 모양으로 만든다. 한쪽을 바꾸면 다른 쪽도 바꾼다. 앱마다 다른 내용(차트, 카테고리, 탭, 상담)은 각자 둔다.

| 무엇 | 값 |
|---|---|
| 글꼴 | 글자·숫자 모두 `-apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Pretendard Variable", "Pretendard"`. 숫자는 `tabular-nums`, 자간 -0.02em. 따로 받는 숫자 글꼴은 쓰지 않는다 |
| 색 | 바탕 `#ffffff`, 묶음 `#f5f5f7`, 선 `#e3e3e8`, 글자 `#1d1d1f`, 옅은 글자 `#626267`, 주 버튼 `#1d1d1f` 바탕에 흰 글자 |
| 화면 옆 여백 | 16px |
| 첫 화면 제목 | 32px 굵게. 새 버전 글자는 그 아래 12px 파랑 (5장) |
| 오른쪽 위 버튼 | 설정, 새로고침 순서. 44px 원, 옅은 회색 바탕, 검정 아이콘 19px, 사이 8px. 빨간 점은 새로고침 오른쪽 위 |
| 화면 옮기기 | 톱니바퀴와 뒤로 버튼은 옮겨질 때까지 돈다 (2장) |
| 설정 화면 머리 | 흰 바탕, 뒤로 버튼(바탕 없음) + 20px 굵은 "설정" |
| 묶음(섹션) | 모서리 20px, 안쪽 16px, 테두리·그림자 없음. 묶음 사이 12px. 제목 16px 굵게, 설명 12px 옅은 글자 |
| 접힘 줄 | 묶음 하나에 줄 하나. 높이 48px 이상, 왼쪽 정렬, 16px 굵게 |
| 버튼·입력칸 | 모서리 12px, 주 버튼 높이 48px, 글자 14px 600. 누르는 영역 44px 이 목표이며 가계부의 작은 버튼 일부(분류 대기 삭제·취소, 소비 분석, 분석 설정)는 아직 32~40px. 입력칸은 흰 바탕 + 선, 글자 16px |
| 나눠 고르기 | 회색 줄 위에 흰 알약 (11장의 탭과 같다) |
| 눌림 | 1장 그대로 + 0.97 로 줄어든다. 진한 바탕은 흰색 24% 로 덮는다 |
| 당겨서 새로고침 | 36px 원. 56px 를 넘으면 검정 바탕 흰 아이콘 (4·13장) |

**HIG 근거**: 글 대신 알아보기 쉬운 심볼(`toolbars.md › Actions`). 버튼의 누르는 영역 44×44pt(`buttons.md › Best practices`). 시스템 글꼴(`typography.md › Using system fonts`). 같은 색을 다른 뜻에 쓰지 않는다(`color.md › Best practices`). 아이콘 뒤의 회색 원은 HIG 가 아니라 기존 주식 앱 모양을 따른 것이다(HIG 는 테두리 없는 심볼을 권한다).

**남겨 둔 차이**: 가계부의 지출·입금·카테고리 색, 넓은 화면의 2·3단 배치, 결제 확인 시트, 로그인·설치 안내 흐름.

## 15. 화면 전환 효과 (2026-12-17 사용자 요청)

사용자가 요청한 것은 "어떤 경우에 어떤 것을 쓰는지 정리"이고, 아래 선택과 값은 HIG 를 기준으로 작업하며 고른 것이다.

전환은 **어디에서 어디로 갔는지 알려줄 때만** 쓴다. HIG: "Add motion purposefully"(`motion.md › Best practices`), 자주 하는 동작에는 움직임을 더하지 않고("avoid adding motion to UI interactions that occur frequently"), 움직임이 끝나기를 기다리게 하지 않는다("Let people cancel motion", 둘 다 `motion.md › Providing feedback`).

| 효과 (검색어) | 이런 때 쓴다 | 우리 앱 | 만드는 법 |
|---|---|---|---|
| 푸시 (push transition) | 한 단계 깊이 들어갈 때. 뒤로 가면 반대 방향 | 설정(`/settings`), 지난 예측(`/forecast`). 아직 전환 없음 | View Transitions, 0.3초 안팎 |
| 슬라이드 (slide transition) | 같은 층의 화면을 옆으로 넘길 때 | 주식 탭 | 6장의 Embla 그대로 |
| 바텀 시트 (bottom sheet animation) | 잠깐 띄웠다 닫을 때. 뒤 화면은 그대로 | 주식 상담, 가계부 시트 | 주식 0.42초(12장), 가계부 `animate-sheet-up` 0.36초(아직 다름). 가계부 결제 확인 시트는 `animate-fade-in-up` |
| 페이드 · 디졸브 (fade / cross dissolve transition) | 같은 자리의 내용이 바뀔 때, 작은 안내가 나타날 때 | 가계부 `animate-fade-in-up`(새 버전 글자 등) | CSS `opacity`, 0.2초 안팎 |
| 공유 요소 (shared element transition) | 누른 사진·카드가 그대로 커져 다음 화면이 될 때 | 지금은 맞는 화면이 없다. 사진 보기나 카드에서 상세 화면으로 넘어가는 곳이 생기면 쓴다 | `<ViewTransition name="...">` 를 양쪽에 같은 이름으로 |
| 줌 (zoom transition) | 사진·지도를 크게 볼 때 | 지금은 없음 | 생기면 공유 요소로 |
| 모프 (morph transition) | 한 모양이 다른 모양으로 바뀔 때(재생 ↔ 정지 같은 작은 아이콘) | 지금은 없음 | 두 아이콘을 겹쳐 페이드. 모양 자체를 변형해야 할 때만 라이브러리를 검토 |
| 원형 리빌 (circular reveal) | 밝은 화면 ↔ 어두운 화면 전환 | 쓰지 않는다: 두 앱은 밝은 화면만 있다(11장) | |
| 와이프 (wipe transition) | 전·후 비교, 소개 영상·발표 | 쓰지 않는다: 넘어가는 동안 두 화면이 반씩 보여 숫자를 읽기 어렵다 | |
| 플립 (flip transition) | 카드의 앞뒤(단어 암기 카드) | 주식·가계부에는 쓰지 않는다: 뒷면에 둘 내용은 접힘 줄로 충분하다. OPIC·SKCT 암기 카드를 만들면 쓸 수 있다 | CSS `rotateY` |
| 큐브 (cube transition) | 스토리처럼 묶음을 통째로 넘길 때 | 쓰지 않는다: 화면이 입체로 돌아 읽기를 늦춘다 | |

**헷갈릴 때**: 들어갔다 뒤로 오면 푸시, 옆 탭이면 슬라이드, 닫으면 원래 화면이면 바텀 시트, 자리는 그대로고 내용만 바뀌면 페이드, 그 밖에는 효과 없이 바로.

**만드는 규칙**

- **따로 설치할 것 없음.** React 19.3 의 `<ViewTransition>` 과 브라우저의 View Transitions API 를 쓴다. Next.js 가이드는 App Router 에서 설정 없이 동작한다고 적는다([View transitions](https://nextjs.org/docs/app/guides/view-transitions), 2026-11-16 판). `next.config` 참고 문서는 아직 `experimental.viewTransition` 을 실험 기능으로 적고 있으므로, 처음 넣을 때 빌드해서 확인한다.
- iOS Safari 18.0 부터 기본 전환이 된다([Can I use](https://caniuse.com/view-transitions)). 앞으로·뒤로를 나누는 데 쓰는 전환 종류와 `view-transition-class` 는 18.2 부터다([Can I use](https://caniuse.com/mdn-css_properties_view-transition-class)). 낮은 버전에서 방향이나 효과가 빠져도 화면 이동은 되어야 한다.
- 앞으로·뒤로는 `<Link transitionTypes={['nav-forward']}>` / `['nav-back']` 로 나눈다. 브라우저의 뒤로 가기(가장자리 밀기 포함)에는 이 효과가 걸리지 않는다.
- 전환이 걸려도 2장의 도는 아이콘, 3·9장의 "값을 먼저 그린다"는 그대로다. 효과 때문에 내용을 늦게 보이지 않는다.
- `prefers-reduced-motion` 이면 바로 바꾼다(6·12장과 같다). `::view-transition-*` 의 애니메이션도 따로 꺼야 한다. HIG 가 드는 다른 방법은 이동하는 전환을 페이드로 바꾸는 것이다(`accessibility.md › Cognitive`).
- 한쪽 앱에 푸시를 넣으면 다른 앱에도 넣는다(14장).
