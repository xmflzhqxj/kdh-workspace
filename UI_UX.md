# UI/UX 규칙 (kdh_workspace 공통)

이 폴더에서 화면을 만들거나 고칠 때는 이 문서대로 한다. 아이폰 홈 화면에 추가해 쓰는 웹앱을 기준으로 한다.

## 어디에서 왔나

- **가계부(`money/moneybook`)**: 눌림 표시, 진행률, 당겨서 새로고침, 새 버전 알림. money 의 md 문서에는 UI 설명이 거의 없어 **코드를 읽고 정리**했다.
- **Apple Human Interface Guidelines**: [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons), [Managing accounts](https://developer.apple.com/design/human-interface-guidelines/managing-accounts)
- **GitHub**: [Embla Carousel](https://github.com/davidjerleke/embla-carousel) (MIT, 옆으로 밀기)
- 적용 예: `stock/web`

## 1. 누를 수 있는 것은 누르는 순간 보인다

HIG: "Always include a press state for a custom button. Without a press state, a button can feel unresponsive."

- 손가락이 닿는 즉시 **회색으로 눌리고**, 떼면 0.28초에 걸쳐 걷힌다. 버튼·탭·접힘 줄(summary)·눌리는 링크 모두.
- 버튼은 살짝 줄어든다(`scale(0.97)`). 진한 바탕 버튼은 회색이 안 보이므로 밝게 덮는다.
- 전역 CSS 한 곳에서 처리한다. 가계부 `app/globals.css` 의 `button::after` 블록을 그대로 쓴다.

```css
button, summary, [role="tab"] { position: relative; }
button::after, summary::after { content: ""; position: absolute; inset: 0; border-radius: inherit;
  background: oklch(0.2 0.01 286 / 16%); box-shadow: inset 0 2px 6px oklch(0.2 0.01 286 / 18%);
  opacity: 0; pointer-events: none; transition: opacity 0.28s ease-out; }
button:not(:disabled):active::after, summary:active::after { opacity: 1; transition-duration: 0s; }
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
