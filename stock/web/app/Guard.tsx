"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

const OPEN = ["/login", "/setup"];
const IDLE_MS = 3600e3;

/**
 * 화면이 그려지기 전에 도는 잠금 검사.
 * 앱을 끝냈다가 다시 열면 sessionStorage 가 비어 있고, 1시간 넘게 뒤에 두었으면 hiddenAt 이 오래됐다.
 */
export const LOCK_SCRIPT = `(function(){var p=location.pathname;if(p==="/login"||p==="/setup")return;var s=sessionStorage,h=+s.getItem("hiddenAt");if(!s.getItem("unlocked")||(h&&Date.now()-h>=${IDLE_MS})){document.documentElement.classList.add("locked");location.replace("/login")}})()`;

/** 앱이 열려 있는 동안: 백그라운드에서 돌아올 때 검사하고, 아이폰 눌림 표시(:active)를 켠다 */
export function Guard() {
  const open = OPEN.includes(usePathname());

  useEffect(() => {
    // iOS 는 터치 리스너가 있어야 :active 스타일이 적용된다
    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });
    return () => document.removeEventListener("touchstart", noop);
  }, []);

  useEffect(() => {
    if (open) return;
    localStorage.removeItem("faceFails"); // 로그인에 성공해 들어왔다
    const onChange = () => {
      if (document.visibilityState === "hidden") return sessionStorage.setItem("hiddenAt", String(Date.now()));
      const at = Number(sessionStorage.getItem("hiddenAt"));
      if (at && Date.now() - at >= IDLE_MS) {
        document.documentElement.classList.add("locked");
        location.replace("/login");
      } else sessionStorage.removeItem("hiddenAt");
    };
    document.addEventListener("visibilitychange", onChange);
    window.addEventListener("pageshow", onChange);
    return () => {
      document.removeEventListener("visibilitychange", onChange);
      window.removeEventListener("pageshow", onChange);
    };
  }, [open]);

  return null;
}
