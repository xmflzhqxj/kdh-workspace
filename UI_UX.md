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
- 시트는 0.42초 `cubic-bezier(0.32,0.72,0,1)` 로 올라오고 0.3초에 올라온 길로 내려간다(2026-12-17, 두 앱 같음). 손잡이를 아래로 끌기·바깥 누르기·닫기 버튼·Esc 로 닫는다. `<dialog>` 를 써서 뒤 화면을 막는다.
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
| 화면 밀기 | 설정·지난 예측으로 갈 때 왼쪽, 뒤로 올 때 오른쪽. 0.32초 (15장) |
| 접힘 펼침 | 0.22초 `cubic-bezier(0.23,1,0.32,1)`, 6px 아래에서 떠오름. 접을 때는 바로 |
| 바텀 시트 | 열기 0.42초, 닫기 0.3초 (12장) |

**HIG 근거**: 글 대신 알아보기 쉬운 심볼(`toolbars.md › Actions`). 버튼의 누르는 영역 44×44pt(`buttons.md › Best practices`). 시스템 글꼴(`typography.md › Using system fonts`). 같은 색을 다른 뜻에 쓰지 않는다(`color.md › Best practices`). 아이콘 뒤의 회색 원은 HIG 가 아니라 기존 주식 앱 모양을 따른 것이다(HIG 는 테두리 없는 심볼을 권한다).

**남겨 둔 차이**: 가계부의 지출·입금·카테고리 색, 넓은 화면의 2·3단 배치, 결제 확인 시트, 로그인·설치 안내 흐름.

## 15. 화면 전환 효과 (2026-12-17 사용자 요청)

사용자가 요청한 것은 "어떤 경우에 어떤 것을 쓰는지 정리"이고, 아래 선택과 값은 HIG 를 기준으로 작업하며 고른 것이다.

전환은 **어디에서 어디로 갔는지 알려줄 때만** 쓴다. HIG: "Add motion purposefully"(`motion.md › Best practices`), 자주 하는 동작에는 움직임을 더하지 않고("avoid adding motion to UI interactions that occur frequently"), 움직임이 끝나기를 기다리게 하지 않는다("Let people cancel motion", 둘 다 `motion.md › Providing feedback`).

| 효과 (검색어) | 이런 때 쓴다 | 우리 앱 | 만드는 법 |
|---|---|---|---|
| 푸시 (push transition) | 한 단계 깊이 들어갈 때. 뒤로 가면 반대 방향 | 설정(`/settings`), 주식의 지난 예측(`/forecast`). 2026-12-17 적용 | `SlidePage` + View Transitions, 0.32초 |
| 슬라이드 (slide transition) | 같은 층의 화면을 옆으로 넘길 때 | 주식 탭 | 6장의 Embla 그대로 |
| 바텀 시트 (bottom sheet animation) | 잠깐 띄웠다 닫을 때. 뒤 화면은 그대로 | 주식 상담, 가계부 시트 | 열기 0.42초·닫기 0.3초로 같음(12장). 가계부 결제 확인 화면도 `animate-sheet-up` · `animate-sheet-down` |
| 페이드 · 디졸브 (fade / cross dissolve transition) | 같은 자리의 내용이 바뀔 때, 작은 안내가 나타날 때 | 가계부 `animate-fade-in-up`(새 버전 글자 등) | CSS `opacity`, 0.2초 안팎 |
| 공유 요소 (shared element transition) | 누른 사진·카드가 그대로 커져 다음 화면이 될 때 | 지금은 맞는 화면이 없다. 사진 보기나 카드에서 상세 화면으로 넘어가는 곳이 생기면 쓴다 | `<ViewTransition name="...">` 를 양쪽에 같은 이름으로 |
| 줌 (zoom transition) | 사진·지도를 크게 볼 때 | 지금은 없음 | 생기면 공유 요소로 |
| 모프 (morph transition) | 한 모양이 다른 모양으로 바뀔 때(재생 ↔ 정지 같은 작은 아이콘) | 지금은 없음 | 두 아이콘을 겹쳐 페이드. 모양 자체를 변형해야 할 때만 라이브러리를 검토 |
| 원형 리빌 (circular reveal) | 밝은 화면 ↔ 어두운 화면 전환 | 쓰지 않는다: 두 앱은 밝은 화면만 있다(11장) | |
| 와이프 (wipe transition) | 전·후 비교, 소개 영상·발표 | 쓰지 않는다: 넘어가는 동안 두 화면이 반씩 보여 숫자를 읽기 어렵다 | |
| 플립 (flip transition) | 카드의 앞뒤(단어 암기 카드, 저장 완료) | 가계부 결제 확인: 결제 내용이 적힌 카드 뒷면이 올라오고, 저장하면 앞면으로 뒤집힌다(2026-12-17 사용자 요청). 그 밖에는 쓰지 않는다. OPIC·SKCT 암기 카드를 만들면 쓸 수 있다 | CSS `rotateY` |
| 큐브 (cube transition) | 스토리처럼 묶음을 통째로 넘길 때 | 쓰지 않는다: 화면이 입체로 돌아 읽기를 늦춘다 | |

**헷갈릴 때**: 들어갔다 뒤로 오면 푸시, 옆 탭이면 슬라이드, 닫으면 원래 화면이면 바텀 시트, 자리는 그대로고 내용만 바뀌면 페이드, 그 밖에는 효과 없이 바로.

**만드는 규칙**

- **따로 설치할 것 없음.** React 19.3 의 `<ViewTransition>` 과 브라우저의 View Transitions API 를 쓴다. Next.js 가이드는 App Router 에서 설정 없이 동작한다고 적는다([View transitions](https://nextjs.org/docs/app/guides/view-transitions), 2026-11-16 판). `next.config` 참고 문서는 아직 `experimental.viewTransition` 을 실험 기능으로 적고 있으므로, 처음 넣을 때 빌드해서 확인한다.
- iOS Safari 18.0 부터 기본 전환이 된다([Can I use](https://caniuse.com/view-transitions)). 앞으로·뒤로를 나누는 데 쓰는 전환 종류와 `view-transition-class` 는 18.2 부터다([Can I use](https://caniuse.com/mdn-css_properties_view-transition-class)). 낮은 버전에서 방향이나 효과가 빠져도 화면 이동은 되어야 한다.
- 앞으로·뒤로는 `<Link transitionTypes={['nav-forward']}>` / `['nav-back']` (가계부는 `router.push` 의 `transitionTypes`)로 나눈다. 화면은 `page.tsx` 와 `loading.tsx` 에서 `SlidePage` 로 감싼다.
- **CSS 함정**: 이름 없는 `animation: 0.32s ease both` 줄임꼴은 빌드 압축에서 `animation: none` 이 된다. `animation-duration` 처럼 낱개 속성으로 쓴다. 브라우저의 뒤로 가기(가장자리 밀기 포함)에는 이 효과가 걸리지 않는다.
- 전환이 걸려도 2장의 도는 아이콘, 3·9장의 "값을 먼저 그린다"는 그대로다. 효과 때문에 내용을 늦게 보이지 않는다.
- `prefers-reduced-motion` 이면 바로 바꾼다(6·12장과 같다). `::view-transition-*` 의 애니메이션도 따로 꺼야 한다. HIG 가 드는 다른 방법은 이동하는 전환을 페이드로 바꾸는 것이다(`accessibility.md › Cognitive`).
- 새 한 단계 화면을 만들면 `SlidePage` 로 감싸고 링크에 종류를 붙인다. 두 앱의 CSS 값은 같게 둔다(14장).

## 부록. UI 이름 사전 (2026-12-17 사용자 요청)

1~15장은 지켜야 할 규칙이고, 이 부록은 이름을 찾아보는 곳이다. 서로 다르면 1~15장이 우선이다.

- **이름 목록의 출처**: [우디디자인랩 UI 미니 사전](https://woodydesignlab.com/ui/dict) (2026-12-17 확인). "알림과 피드백"부터 "메뉴 아이콘 별명"까지 10개 주제는 공개된 카드의 이름이고, "차트"와 나머지 21개 주제는 풀버전 전용이라 **공개된 이름만** 가져왔다. 잠긴 카드의 내용은 보지 않았다.
- **"언제 쓰나"와 "우리 앱"**: 사이트의 설명이 아니라 아래 자료와 일반적인 현업 관행을 바탕으로 직접 정리했다. 항목 하나하나를 자료와 대조한 것은 아니다.
- **찾아본 자료**: Apple HIG(`.claude/skills/apple-design/references/hig/` 의 `charting-data`, `ratings-and-reviews`, `launching`, `onboarding`, `managing-accounts`, `searching`, `search-fields`, `pickers`, `lists-and-tables`, `progress-indicators`, `loading`, `feedback`, `activity-views`), [Material 배너](https://material.io/components/banners)·[스낵바](https://material.io/components/snackbars), [NN/g 무한 스크롤과 페이지네이션](https://www.nngroup.com/articles/alternatives-pagination-listing-pages/), [NN/g 피크엔드 법칙](https://www.nngroup.com/articles/peak-end-rule/), [Laws of UX](https://lawsofux.com/), [캐나다 정부의 다크 패턴 유형](https://ised-isde.canada.ca/site/office-consumer-affairs/en/types-dark-patterns)
- **우리 앱**: 가계부(`money/moneybook`)와 주식 알리미(`stock/web`). "소개용"은 `html_storage` 의 소개·홍보 페이지에 맞는 것.

### 알림과 피드백

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 토스트 (Toast) | 결과를 잠깐 알리고 스스로 사라질 때. 누를 것이 없다 | 안 씀: 놓치면 안 되는 말은 화면에 남긴다 |
| 스낵바 (Snackbar) | 결과 + "되돌리기" 같은 버튼 하나 | 후보: 삭제 되돌리기가 필요해지면 |
| 배너 (Banner) | 조건이 풀릴 때까지 남아야 하는 안내 | 씀: KB 오류·만료, 내역 불러오기 실패 |
| 모달 (Modal dialog) | 되돌릴 수 없거나 꼭 답해야 할 때만 | 씀: 삭제 확인(`confirm`) |
| 바텀시트 (Bottom sheet) | 잠깐 띄워 고르거나 적고 닫기 | 씀: 상담, 내역 입력, 분석 설정 (12·15장) |
| 인라인 오류 (Inline error) | 틀린 칸 바로 아래에 이유와 고치는 법 | 씀: 입력 시트 |
| 툴팁 (Tooltip) | 낯선 용어·아이콘의 짧은 설명. 터치 화면에서는 눌러 열기 | 안 씀: 접힘 줄로 설명 |
| 코치마크 (Coach mark) | 처음 온 사람에게 한 곳을 가리켜 알려줄 때. 한 번만 | 안 씀 |
| 뱃지 (Badge) | 새 것·할 일의 개수나 점 | 씀: 새 버전 빨간 점, 탭의 매도·매수 수 |

### 로딩

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 스피너 (Spinner) | 얼마나 걸릴지 모르는 짧은 대기 | 씀: 버튼, 화면 이동 (2장) |
| 스켈레톤 (Skeleton) | 내용의 모양을 알 때 자리부터 | 씀: 가계부 홈 (3·9장) |
| 진행 막대 (Progress bar) | 진척을 잴 수 있거나 예상할 수 있을 때 | 씀: 3장 |
| 원형 진행 (Progress ring) | 좁은 자리의 진척, 목표 달성률 | 안 씀 |
| 단계 표시 (Step indicator) | 순서 있는 절차에서 지금 위치 | 안 씀: 절차 화면이 없음 |
| 버튼 로딩 (Button loading) | 누른 결과가 바로 안 끝날 때 버튼 안에서 | 씀: 2장 |
| 이미지 블러 로딩 (Progressive image) | 큰 사진을 흐린 것부터 | 해당 없음: 사진이 없음 |
| 낙관적 업데이트 (Optimistic update) | 성공할 것이 거의 확실하면 화면부터 바꾸고 실패 시 되돌림 | 씀: 가계부 삭제 |
| 상단 로딩 바 (Top loading bar) | 페이지를 옮기는 동안 맨 위 얇은 선 | 안 씀: 2·3장 방식 |

### 입력 폼

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 텍스트 필드 상태 (Text field states) | 기본·입력 중·오류·비활성을 눈으로 구분 | 씀: 14장 입력칸 |
| 셀렉트 (Select) | 보기가 5개를 넘고 화면이 좁을 때 | 필요하면 |
| 세그먼트 (Segmented control) | 2~4개 중 하나, 바로 반영 | 씀: 14장 |
| 스위치 (Switch) | 누르는 즉시 켜고 끄는 설정 | 필요하면 |
| 체크박스 (Checkbox) | 여러 개 고르기, 동의 | 필요하면 |
| 라디오 (Radio button) | 펼쳐 놓고 하나만 고르기 | 씀: 가계부 카테고리 고르기 |
| 슬라이더 (Slider) | 정확한 숫자보다 대략의 값 | 안 씀: 금액은 직접 입력 |
| 수량 스테퍼 (Stepper) | 작은 수를 1씩 | 안 씀 |
| 날짜 선택 (Date picker) | 날짜를 틀림 없이 받기 | 씀: 가계부 내역 입력의 휠 |

### AI 화면

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 생각 중 표시 (Thinking indicator) | 첫 글자가 나오기 전 | 씀: 상담의 점 세 개 |
| 스트리밍 답변 (Streaming response) | 긴 답을 만들어지는 대로 | 후보: 상담 답이 길어지면 |
| 추천 질문 칩 (Suggested prompts) | 무엇을 물을지 모를 때 | 씀: 상담 첫 화면 |
| 다시 생성 (Regenerate) | 답이 마음에 안 들 때 | 씀: 가계부 소비 분석 다시 |
| 출처 표시 (Citations) | 사실을 확인할 수 있어야 할 때 | 씀: 상담의 확인한 뉴스 |
| 답변 피드백 (Response feedback) | 품질을 모을 때 | 안 씀: 개인용 |
| 고쳐 묻기 (Edit prompt) | 긴 질문을 고쳐 다시 | 안 씀 |
| 파일 첨부 (File attachment) | 사진·문서를 함께 물을 때 | 안 씀 |
| 에이전트 단계 (Agent steps) | 여러 단계를 거치는 작업의 진행 | 안 씀: 진행 막대로 충분 |

### 빈 화면

공통: 왜 비었는지 한 줄 + 다음에 할 일 하나.

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 첫 사용 (First use empty state) | 아직 아무것도 없을 때 시작법 안내 | 씀: 관심 종목 안내 |
| 검색 결과 없음 (No search results) | 검색어 고치기 제안 | 해당 없음 |
| 필터 결과 없음 (No filter results) | 필터 풀기 버튼 | 씀: 가계부 "이 달의 내역이 없어요" |
| 오프라인 (Offline state) | 저장해 둔 것을 보여주고 상태를 알림 | 씀: 지난번 화면 + 실패 배너 |
| 권한 필요 (Permission request) | 쓰려는 순간에 이유와 함께 | 씀: 알림 받기 |
| 모두 완료 (All done) | 할 일을 다 끝냈을 때 | 지금은 카드를 숨긴다 (분류 대기) |
| 삭제 직후 (After delete) | 되돌리기 제공 | 후보: 스낵바와 함께 |
| 오류 화면 (Error state) | 원인 + 다시 시도 | 씀: 다시 시도 |
| 잠김 (Locked state) | 로그인·권한이 필요한 화면 | 씀: 8장 |

### 제스처

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 탭 (Tap) | 기본 동작 | 씀: 1장 |
| 길게 누르기 (Long press) | 부가 메뉴. 같은 일을 하는 버튼도 둔다 | 안 씀 |
| 스와이프 (Swipe) | 옆 화면·항목으로 | 씀: 주식 탭 (6장) |
| 밀어서 삭제 (Swipe to delete) | 목록에서 빠른 삭제 | 안 씀: 삭제 버튼 + 확인 |
| 드래그 (Drag) | 위치·순서 옮기기 | 씀: 상담 버튼, 시트 손잡이 |
| 핀치 (Pinch) | 확대·축소 | 해당 없음 |
| 두 번 탭 (Double tap) | 확대, 좋아요 | 안 씀 |
| 당겨서 새로고침 (Pull to refresh) | 최신 값 다시 받기 | 씀: 4·13장 |
| 가장자리 스와이프 (Edge swipe) | 뒤로 가기. 브라우저 동작과 겹치지 않게 | 브라우저에 맡긴다 |

### 움직임

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 이즈 인 (Ease-in) | 천천히 시작. 화면 밖으로 나갈 때. UI 반응에는 느리게 느껴짐 | 어두운 바탕이 걷힐 때만 |
| 이즈 아웃 (Ease-out) | 빠르게 시작해 멈춤. 나타남·눌림의 기본 | 씀: 기본값 |
| 스프링 (Spring) | 끌던 손을 놓은 뒤처럼 속도를 이어받을 때 | 씀: 탭 넘김(Embla) |
| 바운스 (Bounce) | 장난스러운 강조 | 안 씀: 금액 화면에 안 맞음 |
| 순차 등장 (Stagger) | 드물게 보는 화면의 목록 소개 | 안 씀: 숫자가 늦게 보임 (13장) |
| 페이드 (Fade) | 같은 자리 내용 교체 | 씀: 15장 |
| 슬라이드 (Slide) | 방향이 있는 이동 | 씀: 15장 |
| 확대 전환 (Zoom transition) | 사진 크게 보기 | 해당 없음 |
| 공유 요소 전환 (Shared element transition) | 누른 것이 다음 화면이 될 때 | 지금은 맞는 화면 없음 (15장) |

### 이동 구조

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 하단 탭바 (Tab bar) | 동급 화면 3~5개 | 안 씀: 화면이 적음 |
| 상단 탭 (Top tabs) | 한 화면 안의 동급 묶음 | 씀: 주식 (6장) |
| 드로어 (Drawer) | 메뉴가 많을 때 옆에서 | 안 씀 |
| 브레드크럼 (Breadcrumb) | 깊은 계층의 위치 | 해당 없음 |
| 고정 헤더 (Sticky header) | 스크롤해도 위치·동작 유지 | 씀: 13장 |
| 플로팅 버튼 (Floating action button) | 가장 자주 하는 동작 하나 | 씀: 상담 (12장) |
| 페이지네이션 (Pagination) | 특정 항목을 다시 찾아야 할 때 | 안 씀 |
| 무한 스크롤 (Infinite scroll) | 훑어보는 비슷한 항목 | 안 씀 (13장) |
| 뒤로 가기 (Back navigation) | 왼쪽 위 | 씀: 7장 |

### 다크 패턴 (쓰지 않는다)

아래는 알아보고 **피하기 위한** 이름이다. 우리 화면에는 넣지 않는다.

| 이름 (영문) | 무엇인가 | 대신 |
|---|---|---|
| 숨은 해지 (Roach motel) | 가입은 쉽고 해지는 어려움 | 가입만큼 쉬운 해지 |
| 미리 체크된 동의 (Pre-checked consent) | 동의를 미리 켜 둠 | 꺼진 상태로 |
| 가짜 마감 시계 (Fake countdown) | 다시 시작되는 타이머 | 진짜 마감만 |
| 죄책감 버튼 (Confirmshaming) | 거절 글을 부끄럽게 | "나중에"처럼 중립 |
| 끼워 팔기 (Sneak into basket) | 고르지 않은 것을 담음 | 고른 것만 |
| 가짜 희소성 (Fake scarcity) | 근거 없는 "몇 개 남음" | 실제 재고만 |
| 숨은 비용 (Hidden costs) | 마지막에 수수료 추가 | 처음부터 총액 |
| 몰래 자동 결제 (Forced continuity) | 무료 체험 뒤 말없이 결제 | 결제 전 알림 |
| 끝없는 권유 (Nagging) | 거절해도 계속 뜸 | 한 번 거절하면 그만 |

### 메뉴 아이콘 별명

| 이름 (영문) | 모양과 쓰임 | 우리 앱 |
|---|---|---|
| 햄버거 (Hamburger) | 가로줄 3개, 전체 메뉴 | 안 씀 |
| 케밥 (Kebab) | 세로 점 3개, 항목 하나의 메뉴 | 안 씀 |
| 미트볼 (Meatballs) | 가로 점 3개, 더 보기 | 안 씀: "더보기" 탭·메뉴를 두지 않음 (7장) |
| 와플 (Waffle) | 3×3 점, 다른 서비스로 | 해당 없음 |
| 벤토 (Bento) | 크기 다른 칸, 앱 목록 | 해당 없음 |
| 도너 (Döner) | 길이가 줄어드는 줄, 필터·정렬 | 안 씀 |
| 베지 버거 (Veggie burger) | 가로줄 2개, 가벼운 메뉴 | 안 씀 |
| 계단 (Stairs) | 어긋난 줄, 장식 메뉴 | 안 씀 |
| 슬라이더 아이콘 (Sliders) | 조절 막대, 필터·설정 | 필요하면 |

### 차트

HIG: 흔한 모양(막대·선)을 먼저, 한 차트에 담는 것은 적게(`charting-data.md`).

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 라인 차트 (Line chart) | 시간에 따른 변화 | 씀: 주식 가격 |
| 영역 차트 (Area chart) | 변화 + 쌓인 양 | 안 씀 |
| 막대 차트 (Bar chart) | 항목 간 크기 비교. 0부터 시작 | 씀: 가계부 지난달 비교 |
| 가로 막대 (Horizontal bar) | 항목 이름이 길거나 순위 | 씀: 가계부 카테고리별 |
| 도넛 차트 (Donut chart) | 전체 중 비중, 조각 5개 이하 | 안 씀: 가로 막대가 읽기 쉬움 |
| 퍼널 차트 (Funnel chart) | 단계마다 줄어드는 수 | 해당 없음 |
| 스파크라인 (Sparkline) | 줄 안에 흐름만 작게 | 씀: 종목 줄 |
| 지표 카드 (KPI card) | 가장 중요한 숫자 하나 | 씀: 월 지출, 총 평가금액 |
| 범례 (Legend) | 색·선의 뜻. 가능하면 직접 글자를 붙임 | 씀: 비교 그래프 |
| 히트맵 (Heatmap) | 두 축의 강도(요일×시간 지출 등) | 안 씀 |

### 화면 배치

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 히어로 (Hero section) | 첫 화면의 핵심 문장 + 동작 | 소개용 |
| 벤토 그리드 (Bento grid) | 크기 다른 칸으로 특징 요약 | 소개용 |
| 스플릿 (Split screen) | 두 내용을 반씩 | 소개용 |
| 카드 그리드 (Card grid) | 같은 종류를 나란히 | 씀: 넓은 화면의 2·3단 |
| 사이드바 레이아웃 (Sidebar layout) | 넓은 화면의 고정 메뉴 | 안 씀 |
| 매거진 (Magazine layout) | 글·사진의 강약 | 소개용 |
| 대시보드 (Dashboard) | 지표를 한눈에 | 씀: 두 앱의 홈 |
| Z 패턴 (Z-pattern) | 글이 적은 화면의 시선 흐름 | 소개용 |
| 풀블리드 (Full bleed) | 가장자리까지 채운 사진 | 소개용 |

### 버튼 상태

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 기본 (Default) | 누를 수 있음 | 씀 |
| 호버 (Hover) | 마우스를 올림. 터치에는 없으므로 정보를 숨기지 않기 | 넓은 화면에서만 |
| 눌림 (Pressed) | 누르는 순간 | 씀: 1장 (필수) |
| 포커스 (Focus) | 키보드로 선택 | 씀: `:focus-visible` |
| 비활성 (Disabled) | 지금 못 누름. 이유를 알 수 있게 | 씀 |
| 로딩 (Loading) | 처리 중, 다시 못 누름 | 씀: 2장 |
| 성공 (Success) | 끝났음 | 씀: 알림 문구, 결제 확인 |
| 오류 (Error) | 실패, 다시 시도 | 씀 |
| 선택됨 (Selected) | 켜진 칩·탭 | 씀 |

### 첫 실행

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 스플래시 (Splash screen) | 켜지는 동안. 짧게 | 씀: 3장 |
| 온보딩 (Onboarding) | 꼭 필요한 것만, 건너뛸 수 있게 | 씀: 가계부 단축어 안내 |
| 권한 요청 (Permission request) | 앱 시작이 아니라 필요한 순간 | 씀: 알림 |
| 약관 동의 (Terms agreement) | 필수·선택을 나눠서 | 해당 없음 |
| 프로필 설정 (Profile setup) | 나중에 해도 되게 | 안 씀 |
| 웰컴 화면 (Welcome screen) | 첫 방문 인사와 시작 버튼 | 안 씀: 바로 첫 화면 (8장) |

### 목록 보기

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 리스트 (List) | 글 위주, 훑어 비교 | 씀: 종목, 내역 |
| 그리드 (Grid) | 그림 위주 | 일부: 비교 그래프 칸 |
| 카드 (Card) | 정보 묶음 하나 | 씀: 14장 묶음 |
| 캐러셀 (Carousel) | 옆으로 넘기기. 중요한 것은 넣지 않음 | 씀: 탭 (Embla) |
| 테이블 (Table) | 여러 열을 비교 | 씀: 주간 거래량 |
| 타임라인 (Timeline) | 시간 순 사건 | 씀: 상장 이후 변천사 |
| 아코디언 (Accordion) | 상세를 접기. 결론은 밖에 | 씀: 접힘 줄 |
| 메이슨리 (Masonry) | 높이 다른 사진 벽 | 해당 없음 |

### 날짜 고르기

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 캘린더 (Calendar) | 요일이 중요한 날짜 | 필요하면 |
| 휠 피커 (Wheel picker) | 오늘 근처 날짜를 손가락으로 | 씀: 가계부 입력 |
| 기간 선택 (Date range) | 시작~끝 | 필요하면: 내역 기간 검색 |
| 빠른 선택 칩 (Quick chips) | "오늘·어제·이번 주" | 후보: 내역 입력 |
| 시간 슬롯 (Time slots) | 예약 시간 | 해당 없음 |
| 월 선택 (Month picker) | 월 단위 보기 | 씀: 가계부 홈 |
| 날짜 입력 (Date input) | 먼 날짜는 숫자로 | 안 씀 |
| 체크인 체크아웃 (Check-in, out) | 숙박 기간 | 해당 없음 |
| 반복 설정 (Recurrence) | 매주·매월 | 후보: 고정 지출이 생기면 |

### 글자 모션

숫자와 본문은 뜨자마자 읽혀야 하므로(13장) 두 앱에는 쓰지 않는다. 소개 페이지의 제목 한 곳 정도가 적당하다.

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 타이핑 (Typewriter) | 말하는 느낌 | 소개용 |
| 페이드 업 (Fade up) | 제목이 떠오름 | 펼친 상세에만 (글자별로는 안 함) |
| 글자 순차 등장 (Letter stagger) | 짧은 제목 강조 | 소개용 |
| 카운트 업 (Count up) | 성과 숫자 | 소개용. 앱의 금액에는 안 씀 |
| 스크램블 (Scramble) | 기술적 분위기 | 소개용 |
| 마스크 리빌 (Mask reveal) | 가려진 줄이 드러남 | 소개용 |
| 하이라이트 (Highlight) | 한 구절 강조 | 소개용 |
| 단어 교체 (Word rotate) | 대상 여러 개 나열 | 소개용 |
| 블러 인 (Blur in) | 부드러운 등장 | 소개용 |

### 화면 전환 (사이트 분류)

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 푸시 (Push) | 한 단계 깊이 | 씀: 15장 |
| 모달 등장 (Modal present) | 하던 일 위에 잠깐 | 씀: 시트 |
| 페이드 스루 (Fade through) | 관계없는 화면 교체(사라진 뒤 나타남) | 안 씀 |
| 카드 확장 (Card expand) | 카드가 상세 화면이 됨 | 지금은 맞는 화면 없음 |
| 탭 전환 (Tab switch) | 동급 이동 | 씀: 6장 |
| 시트 확장 (Sheet expand) | 반 시트를 끌어 전체로 | 안 씀 |

### 기본 부품

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 드롭다운 (Dropdown) | 누르면 열리는 보기 | 필요하면 |
| 버튼 (Button) | 동작 실행 | 씀: 14장 |
| 링크 (Link) | 다른 곳으로 이동 | 씀 |
| 플레이스홀더 (Placeholder) | 입력 예시. 라벨을 대신하지 않음 | 씀 |
| 라벨 (Label) | 칸의 이름 | 씀 |
| 앱 바 (App bar) | 제목과 주요 동작 | 씀: 14장 머리 |
| 아바타 (Avatar) | 사람 표시 | 해당 없음 |
| 썸네일 (Thumbnail) | 작은 미리보기 | 해당 없음 |
| 아이콘 버튼 (Icon button) | 잘 알려진 동작만. `aria-label` 필수 | 씀: 설정·새로고침 |

### 디자인 스타일

| 이름 (영문) | 특징 | 우리 앱 |
|---|---|---|
| 플랫 (Flat design) | 면 색으로 구분, 장식 없음 | 씀: 11·14장의 바탕 |
| 스큐어모피즘 (Skeuomorphism) | 실물 흉내 | 안 씀 |
| 뉴모피즘 (Neumorphism) | 같은 색 위의 부드러운 입체. 대비가 약함 | 안 씀 |
| 글래스모피즘 (Glassmorphism) | 반투명 흐림 | 안 씀: 숫자 대비 |
| 클레이모피즘 (Claymorphism) | 말랑한 3D | 안 씀 |
| 머티리얼 (Material Design) | 구글의 디자인 체계 | 안 씀: HIG 기준 |
| 브루탈리즘 (Brutalism) | 날것의 굵은 구성 | 안 씀 |
| 다크 모드 (Dark mode) | 어두운 화면 | 지금은 없음 (11장) |
| 리퀴드 글래스 (Liquid Glass) | 애플의 유리 재질. 웹은 흉내만 가능 | 안 씀 |
| Y2K (Y2K) | 2000년대 크롬·형광 | 안 씀 |
| 미니멀 (Minimalism) | 필요한 것만 | 씀: 방향 |

### 인디케이터

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 페이지 인디케이터 (Page indicator) | 넘기는 화면 중 위치(점) | 안 씀: 탭 이름으로 |
| 스토리 바 (Story progress) | 자동으로 넘어가는 묶음 | 해당 없음 |
| 스크롤 진행 바 (Scroll progress) | 긴 글에서 읽은 정도 | 안 씀 (13장) |
| 강도 표시기 (Strength meter) | 비밀번호 강도 | 필요하면: 비밀번호 바꾸기 |
| 탭 인디케이터 (Tab indicator) | 선택된 탭 | 씀: 흰 알약 |
| 홈 인디케이터 (Home indicator) | 아이폰 아래 막대. 겹치지 않게 여백 | 씀: `safe-area-inset-bottom` |

### 완료 표시

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 체크 그리기 (Check animation) | 중요한 저장·결제 완료 | 씀: 가계부 결제 확인 (`check-pop`) |
| 할 일 줄긋기 (Strikethrough) | 목록의 완료 | 해당 없음 |
| 버튼 모핑 (Button morph) | 버튼이 완료 표시로 바뀜 | 후보: 저장 버튼 |
| 진행률 완료 (Progress complete) | 막대가 다 참 | 씀: 3장 |
| 보냄 애니메이션 (Send animation) | 메시지 전송 | 안 씀 |
| 스탬프 (Stamp) | 출석·인증 | 해당 없음 |
| 배지 획득 (Badge unlock) | 게임식 보상 | 안 씀 |
| 컨페티 (Confetti) | 드문 큰 성취 | 안 씀 |
| 완료 화면 (Success screen) | 절차의 끝을 확실히 | 씀: 결제 확인 |

### 평점

HIG: 충분히 써 본 뒤에, 작업을 끊지 말고, 조르지 않는다(`ratings-and-reviews.md`). 두 앱은 개인용이라 해당 없음.

| 이름 (영문) | 언제 쓰나 |
|---|---|
| 별점 (Star rating) | 상품·앱의 만족도 |
| 반 별점 (Half-star rating) | 평균을 더 정확히 표시 |
| NPS 점수 (Net Promoter Score) | 0~10 추천 의향 |
| 이모지 평가 (Emoji rating) | 가볍고 빠른 감정 |
| 좋아요 싫어요 (Thumbs up / down) | 둘 중 하나 |
| 평점 슬라이더 (Rating slider) | 연속된 점수 |
| 평점 요약 (Rating summary) | 평균 + 분포 |
| 평가 태그 (Rating tags) | 이유를 골라 담기 |
| 평점 배지 (Rating badge) | 목록의 작은 점수 |

### 공유

두 앱은 개인의 금융 정보라 공유 기능을 두지 않는다. 다른 페이지에서는 직접 만든 버튼보다 시스템 공유(`navigator.share`)를 먼저 쓴다(`activity-views.md`).

| 이름 (영문) | 언제 쓰나 |
|---|---|
| iOS 공유 (Share on iOS) | 아이폰 공유 창 |
| 안드로이드 공유 (Share on Android) | 안드로이드 공유 창 |
| 전달 (Forward) | 받은 것을 다른 사람에게 |
| 보내기 (Send) | 특정 사람에게 |
| 링크 복사 (Copy link) | 어디든 붙여 넣기. 복사됨을 알림 |
| 리포스트 (Repost) | 내 피드에 다시 올리기 |
| QR 공유 (QR code) | 옆 사람, 인쇄물 |
| 근처 공유 (Nearby share) | 가까운 기기로 |
| 공유 시트 (Share sheet) | 위의 것을 모은 아래 창 |

### 심리와 편향

알고 쓰되 속이는 데 쓰지 않는다. 특히 투자·지출 화면에서는 행동을 부추기지 않는다.

| 이름 (영문) | 무엇인가 | 우리 앱에서 |
|---|---|---|
| 앵커링 (Anchoring) | 처음 본 숫자가 기준이 됨 | 비교 기준(지난달)을 밝힌다 |
| 손실 회피 (Loss aversion) | 같은 크기의 손실이 더 크게 느껴짐 | 매도 문구를 겁주는 말로 쓰지 않는다 |
| 기본값 효과 (Default effect) | 대부분 기본값을 그대로 둠 | 안전한 쪽을 기본으로 |
| 사회적 증거 (Social proof) | 남들이 하면 따라 함 | 해당 없음 |
| 희소성 (Scarcity) | 적으면 더 원함 | 가짜로 만들지 않는다 |
| 프레이밍 (Framing effect) | 같은 사실도 표현에 따라 다르게 판단 | 오른·내린 것을 함께 |
| 선택 과부하 (Choice overload) | 보기가 많으면 못 고름 | 첫 화면은 할 일만 |
| 피크엔드 법칙 (Peak-end rule) | 가장 강한 순간과 끝이 기억에 남음 | 저장 완료 화면을 분명히 |
| 자이가르닉 효과 (Zeigarnik effect) | 안 끝낸 일이 기억에 남음 | 분류 대기 카드 |
| 타협 효과 (Compromise effect) | 가운데 것을 고름 | 해당 없음 |

### 구매 흐름

두 앱에는 구매가 없다(주식 앱은 알림만, 주문하지 않는다).

| 이름 (영문) | 언제 쓰나 |
|---|---|
| 옵션 선택 (Option picker) | 색·크기 고르기. 품절은 흐리게 |
| 장바구니 (Cart) | 여러 개 모아 결제 |
| 가격 표시 (Price display) | 최종 가격과 할인 전 가격 |
| 쿠폰 적용 (Coupon) | 적용 결과를 바로 |
| 결제 수단 선택 (Payment method) | 자주 쓰는 것을 위에 |
| 주문 요약 (Order summary) | 결제 직전 총액 확인 |
| 하단 고정 버튼 (Sticky CTA) | 스크롤해도 구매 버튼 |
| 배송 정보 (Shipping info) | 도착 예정일·비용 |
| 품절 표시 (Sold out) | 못 산다는 것 + 재입고 알림 |

### 로그인

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 소셜 로그인 (Social login) | 가입 장벽 낮추기 | 안 씀 |
| 인증번호 칸 (OTP input) | 문자·메일 코드. `autocomplete="one-time-code"` | 해당 없음 |
| 매직 링크 (Magic link) | 메일의 링크로 | 안 씀 |
| 패스키 (Passkey) | 비밀번호 없이. HIG 가 권함(`managing-accounts.md`) | 씀: 8장 |
| 얼굴 인식 (Face ID) | 방식 이름을 버튼에 | 씀: 8장 |
| 지문 (Touch ID) | 지문 기기 | 패스키가 알아서 |
| 간편 비밀번호 (PIN) | 숫자 몇 자리 | 안 씀 |
| QR 로그인 (QR login) | 다른 기기로 확인 | 안 씀 |
| 로그인 유지 (Remember me) | 다시 묻지 않기 | 씀: 1년 (8장) |

### 검색

두 앱에는 검색 화면이 없다. 내역이나 종목이 많아져 찾기 어려워지면 넣는다.

| 이름 (영문) | 언제 쓰나 |
|---|---|
| 검색창 (Search bar) | 찾는 것이 분명할 때. 범위를 안내 글에 |
| 자동완성 (Autocomplete) | 입력 중 후보 |
| 최근 검색어 (Recent searches) | 다시 찾기. 지울 수 있게 |
| 인기 검색어 (Trending searches) | 남들이 찾는 것 |
| 필터 (Filter) | 조건으로 좁히기 |
| 정렬 (Sort) | 순서 바꾸기 |
| 검색어 강조 (Search highlight) | 결과에서 맞은 부분 |
| 연관 검색어 (Related searches) | 다음 검색 제안 |
| 검색 범위 탭 (Scope tabs) | 분류별로 나눠 보기 |

### 글자 스타일

그래픽·포스터·소개 페이지의 표현이다. 두 앱은 시스템 글꼴만 쓴다(14장).

| 이름 (영문) | 모양 |
|---|---|
| 애시드 그래픽 (Acid graphic) | 형광색 + 일그러진 글자 |
| 글리치 (Glitch) | 화면 오류처럼 어긋남 |
| 인플레이트 3D (Inflated 3D) | 풍선처럼 부푼 글자 |
| 바우하우스 (Bauhaus) | 기하 도형과 원색 |
| 아르데코 (Art Deco) | 1920년대의 장식 선 |
| 아웃라인 (Outline text) | 테두리만 |
| 모노스페이스 (Monospace) | 글자 폭이 같음. 코드·표 |
| 핸드레터링 (Hand lettering) | 손으로 그린 글자 |
| 미니멀 글자 (Minimal type) | 가늘고 여백 많음 |
| 브루탈리즘 글자 (Brutalist type) | 크고 거칠게 |
| 네오 브루탈리즘 (Neo-brutalism) | 굵은 테두리 + 밝은 색 + 딱딱한 그림자 |
| 스위스 스타일 (Swiss style) | 격자, 산세리프, 왼쪽 정렬 |
| 에디토리얼 (Editorial) | 잡지처럼 크기 대비 |
| 청키 (Chunky type) | 아주 두꺼운 글자 |
| 레트로 그루비 (Retro groovy) | 70년대의 물결 글자 |
| Y2K 크롬 (Y2K chrome) | 금속 광택 |
| 픽셀 (Pixel font) | 도트 |
| 키네틱 (Kinetic type) | 움직이는 글자 |
| 네온 사인 (Neon sign) | 빛나는 관 |
| 그래피티 (Graffiti) | 벽화 글씨 |
| 블랙레터 (Blackletter) | 중세 서체 |
| 스텐실 (Stencil) | 틀로 찍은 글자 |
| 코믹 팝아트 (Comic pop art) | 만화 효과 글자 |
| 콜라주 (Collage type) | 오려 붙인 글자 |
| 3D 입체 (3D extruded) | 옆면이 있는 글자 |
| 그라데이션 글자 (Gradient text) | 색이 번짐 |
| 엠보싱 (Embossed) | 눌러 찍은 요철 |

### 스크롤 효과

13장이 우선이다.

| 이름 (영문) | 언제 쓰나 | 우리 앱 |
|---|---|---|
| 패럴랙스 (Parallax) | 배경이 느리게 | 안 씀 (13장) |
| 가로 스크롤 (Horizontal scroll) | 칩·카드 한 줄 | 씀: 할 일 칩 |
| 스케일 인 (Scale in) | 들어오며 커짐 | 소개용 |
| 텍스트 리빌 (Scroll text reveal) | 읽는 속도에 맞춰 드러남 | 안 씀 (13장) |
| 스크롤 스냅 (Scroll snap) | 항목 머리에서 멈춤 | 씀: 13장 |
| 숨는 헤더 (Hide on scroll header) | 내리면 숨고 올리면 나타남 | 안 씀: 헤더가 작음 |
| 맨 위로 버튼 (Back to top) | 아주 긴 목록 | 안 씀 |
| 고정 섹션 (Pinned section) | 스크롤해도 멈춰 설명 | 안 씀 (13장) |
| 앵커 이동 (Anchor link) | 같은 화면의 위치로 | 씀: 할 일 칩 → 종목 |

### 웹 위쪽 메뉴

PC 웹사이트용. 두 앱에는 해당 없음.

| 이름 (영문) | 언제 쓰나 |
|---|---|
| 메가 메뉴 (Mega menu) | 분류가 많은 사이트 |
| 검색 펼치기 (Expandable search) | 아이콘을 누르면 검색창 |
| 아이콘 메뉴 (Utility icons) | 검색·계정·장바구니 |
| 진행 표시 헤더 (Progress header) | 긴 글의 읽은 정도 |
| 투명 헤더 (Transparent header) | 첫 화면 사진 위 |
| 줄어드는 헤더 (Shrinking header) | 내리면 낮아짐 |
| 헤더 버튼 (Header CTA) | 가입·구매 유도 하나 |
| 언어 선택 (Language switcher) | 언어 이름을 그 언어로 |
| 전체 화면 메뉴 (Fullscreen menu) | 메뉴를 화면 가득 |

### 웹 첫 화면

`html_storage` 같은 소개 페이지용. 두 앱은 첫 화면이 바로 내용이다.

| 이름 (영문) | 언제 쓰나 |
|---|---|
| 제품 미리보기 (Product preview hero) | 실제 화면을 보여줄 수 있을 때 |
| 가운데 정렬 (Centered hero) | 한 문장이 핵심일 때 |
| 검색창 중심 (Search hero) | 찾기가 첫 행동일 때 |
| 영상 배경 (Video hero) | 분위기가 중요할 때. 소리 없이, 멈춤 가능 |
| 슬라이드 배너 (Carousel banner) | 소식 여러 개. 놓쳐도 되는 것만 |
| 스크롤 확장 (Scroll expand hero) | 내리면 그림이 커짐 |
