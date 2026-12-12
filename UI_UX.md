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

## 4. 새로고침은 한 가지 동작

- 오른쪽 위 버튼과 **맨 위에서 아래로 당기기**는 같다: 정보를 새로 가져온 뒤 앱 코드까지 다시 불러온다.
- 당기면 둥근 아이콘이 따라 내려오며 돌고, 56px 넘게 당기면 실행한다. 옆으로 미는 중에는 무시한다.
- `overscroll-behavior-y: contain` 으로 브라우저 기본 새로고침과 겹치지 않게 한다.

## 5. 새 버전 알림

- 빌드할 때 시각을 `NEXT_PUBLIC_BUILD` 로 박고, 서버의 값(`/api/version`)과 견준다. **서버가 더 새것이면** 첫 화면에 "새 버전이 있습니다. 새로고침해 주세요"와 새로고침 아이콘의 빨간 점을 띄운다.
- 앱을 열 때, 다시 돌아올 때, 열어 두면 1분마다 확인한다.

## 6. 탭은 손가락을 따라 밀린다

- 직접 만들지 말고 Embla Carousel 을 쓴다(`Tabs.tsx`). 손가락을 따라 움직이고, 선택 표시(pill)도 같이 미끄러진다.
- 탭 안의 가로 스크롤 줄에는 `data-noswipe` 를 붙인다.
- 보이지 않는 탭은 `inert`, 높이는 보이는 탭에 맞춘다. `prefers-reduced-motion` 이면 바로 넘긴다.
- 탭 이름 아래에 지금 할 일 개수(매도 n · 매수 n)를 적는다.

## 7. 설정은 따로 된 화면

- 탭에 "더보기"를 두지 않는다. 톱니바퀴 → `/settings`, 왼쪽 위 뒤로.
- 설정 화면은 카드 묶음 + 접힘 줄. 첫 화면에는 지금 볼 것만 둔다.

## 8. 로그인과 잠금

HIG: 인증 방법의 이름을 버튼에 적는다("Face ID로 로그인"). 기기에서 쓸 수 있는 방법만 말한다.

- 앱을 끝냈다가 다시 열거나 **1시간 넘게 뒤에 두었다가** 돌아오면 다시 확인한다. 쓰는 동안에는 묻지 않는다.
- Face ID 창을 먼저 띄우고, 바로 아래에 **"비밀번호 입력"을 항상** 둔다(아이폰 앱들의 "암호 입력" 대체 버튼 방식).
- 5번 실패하면 비밀번호만 받는다.
- 웹앱의 한계: 취소와 얼굴 불일치를 구분할 수 없어 둘 다 1번으로 센다. Face ID 창 안에서 여러 번 틀리면 아이폰이 기기 암호를 묻는 것은 막을 수 없다.

## 9. 그 밖

- 한국어, 모바일 우선. 상승=빨강, 하락=파랑, 색만으로 구분하지 않고 글자를 함께 쓴다.
- 화면을 만든 뒤에는 휴대폰 폭과 데스크톱 폭을 스크린샷으로 확인한다.
