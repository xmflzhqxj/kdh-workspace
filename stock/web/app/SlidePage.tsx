import { ViewTransition, type ReactNode } from "react";

/**
 * 한 단계 들어가면 왼쪽으로, 뒤로 오면 오른쪽으로 민다 (UI_UX.md 15).
 * transitionTypes 를 붙인 이동에만 움직인다: 새로고침, 브라우저의 뒤로 가기에는 가만히 있는다.
 */
export default function SlidePage({ children }: { children: ReactNode }) {
  const by = { "nav-forward": "nav-forward", "nav-back": "nav-back", default: "none" };
  return (
    <ViewTransition enter={by} exit={by} default="none">
      <div>{children}</div>
    </ViewTransition>
  );
}
