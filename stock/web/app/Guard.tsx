"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/** 아이폰 눌림 표시(:active)를 켜고, 로그인에 성공해 들어왔으면 Face ID 실패 횟수를 지운다 */
export function Guard() {
  const path = usePathname();

  useEffect(() => {
    // iOS 는 터치 리스너가 있어야 :active 스타일이 적용된다
    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });
    return () => document.removeEventListener("touchstart", noop);
  }, []);

  useEffect(() => {
    if (path !== "/login" && path !== "/setup") localStorage.removeItem("faceFails");
  }, [path]);

  return null;
}
