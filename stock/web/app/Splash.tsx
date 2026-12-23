"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { estimate, expectedMs, recordMs } from "./LoadBar";

/**
 * 앱을 켤 때의 대기 화면. 네이티브 앱의 부트스플래시 방식(expo-splash-screen 의 preventAutoHide → hide):
 * 첫 HTML 부터 덮고 있다가 "준비됐다"는 신호(appReady)를 받으면 진행률을 100%로 채우고 걷힌다.
 * 홈이 KB 증권에서 잔고를 새로 읽어 와야 준비된 것이다. 저장해 둔 묵은 값을 신뢰하고 열지 않는다.
 * 너무 오래 걸리면 "저장된 값으로 바로 보기"로 건너뛸 수 있고, 그때 홈은 묵은 값임을 밝힌다.
 * layout 에 있어 화면이 바뀌어도 다시 뜨지 않고, 첫 화면(/)으로 앱을 켤 때만 보인다.
 */
const CAP = 70000; // 앱 코드가 신호를 못 보내도 화면을 가리지 않는다
const PAPER = "#ffffff";
const CANDLES = [
  // [심지 위, 몸통 위, 몸통 높이, 심지 아래, 상승]
  [70, 82, 26, 118, false],
  [58, 68, 34, 110, true],
  [62, 72, 20, 100, false],
  [36, 48, 38, 94, true],
  [28, 36, 30, 76, true],
  [6, 16, 44, 70, true],
] as const;

/**
 * 앱이 완전히 종료되지 않고 백그라운드에 있었다면 대기 화면 없이 홈을 바로 보인다.
 * sessionStorage 는 앱이 종료되면(스와이프, 메모리 정리) 사라지므로 "종료됐는가"를 알려 준다.
 */
const QUIET = 12 * 3600e3;
export const markSeen = () => {
  try {
    sessionStorage.setItem("stock_alive", String(Date.now()));
  } catch {
    /* 저장을 못 쓰는 환경 */
  }
};
const quiet = () => {
  try {
    return Date.now() - Number(sessionStorage.getItem("stock_alive") ?? 0) < QUIET;
  } catch {
    return false;
  }
};

let ready = false;
const listeners = new Set<() => void>();
/** 홈 화면에 보여줄 값이 준비되면 부른다 (여러 번 불러도 된다) */
export function appReady() {
  ready = true;
  listeners.forEach((f) => f());
}

/**
 * 첫 그림 전에 도는 조각. launch.html 에서 이어받거나(같은 출발 시각·진행률), 없으면 지금부터 0%로 센다.
 * React 가 붙기 전의 막대도 여기서 채운다.
 */
const RESUME = `(function(){try{if(Date.now()-Number(sessionStorage.getItem("stock_alive")||0)<${QUIET}){document.currentScript.parentNode.style.display="none";return}
var n=Date.now(),s=JSON.parse(sessionStorage.getItem("launch")||"null");
if(!s||n-s.start>90000)s={start:n,value:0};sessionStorage.setItem("launch",JSON.stringify(s));
var b=document.getElementById("splash-bar"),p=document.getElementById("splash-percent");
if(b&&p){b.style.transform="scaleX("+s.value+")";p.textContent=Math.round(s.value*100)+"%"}}catch(e){}})()`;

const resume = (): { start: number; value: number } => {
  try {
    const s = JSON.parse(sessionStorage.getItem("launch") ?? "null");
    if (s) return s;
  } catch {
    /* 저장을 못 쓰는 환경 */
  }
  return { start: Date.now(), value: 0 };
};

export default function Splash() {
  const path = usePathname();
  const [state, setState] = useState<"loading" | "done" | "gone">(() => (path === "/" ? "loading" : "gone"));
  const [now, setNow] = useState<{ value: number; elapsed: number; expected: number } | null>(null);
  const finish = useRef(() => {});

  useEffect(() => {
    if (path !== "/") return;
    // 대기 화면이 붙인 "?live" 를 지운다. 다시 불러올 때도 대기 화면부터 보이게
    if (location.search === "?live") history.replaceState(history.state, "", "/");
    // 종료되지 않은 앱이면 대기 화면 없이 홈을 보이고, 잔고·현재가는 뒤에서 읽어 숫자만 바뀐다
    if (quiet()) {
      setState("gone");
      return;
    }
    const from = resume();
    const since = () => Date.now() - from.start; // 첫 화면이 그려진 때부터
    const meta = document.querySelector('meta[name="theme-color"]');
    const color = meta?.getAttribute("content");
    meta?.setAttribute("content", PAPER);
    const expected = expectedMs("live", 3000);
    let over = false;
    let hide: ReturnType<typeof setTimeout>;
    finish.current = () => {
      if (over) return;
      over = true;
      clearInterval(timer);
      listeners.delete(finish.current);
      if (ready) recordMs("live", since());
      sessionStorage.removeItem("launch");
      setState((s) => (s === "gone" ? s : "done"));
      // 100%를 잠깐 보이고 걷는다
      hide = setTimeout(() => {
        if (color) meta?.setAttribute("content", color);
        setState("gone");
      }, 250);
    };
    const tick = () => {
      const elapsed = since();
      if (elapsed >= CAP) return finish.current();
      setNow((p) => ({ value: Math.max(p?.value ?? from.value, estimate(elapsed, expected)), elapsed, expected }));
    };
    const timer = setInterval(tick, 100);
    listeners.add(finish.current);
    if (ready) finish.current();
    else tick();
    return () => {
      clearInterval(timer);
      clearTimeout(hide);
      listeners.delete(finish.current);
    };
  }, []); // 앱을 켤 때 한 번만

  // 대기 화면을 보는 중에 다른 화면으로 가면 바로 치운다
  if (state === "gone" || path !== "/") return null;
  const done = state === "done";
  const percent = done ? 100 : Math.round((now?.value ?? 0) * 100);
  const slow = !done && !!now && now.elapsed > now.expected + 3000;
  const status = done ? "다 됐습니다" : slow ? "평소보다 오래 걸리고 있어요" : "KB증권에서 내 잔고를 가져오는 중";

  return (
    <div
      data-splash
      suppressHydrationWarning
      className={`splash fixed inset-0 z-50 flex touch-none flex-col items-center px-8 pb-[max(2.5rem,env(safe-area-inset-bottom))] pt-[max(3rem,env(safe-area-inset-top))] text-center text-ink transition-opacity delay-100 duration-150 ease-out ${done ? "pointer-events-none opacity-0" : "opacity-100"}`}
      style={{ background: PAPER }}
    >
      <p className="mt-[8dvh] text-[2rem] font-extrabold leading-[1.3] tracking-[-0.03em]">
        사고팔 타이밍,
        <br />
        <span className="text-up">주식 알리미</span>가
        <br />
        먼저 살펴봅니다
      </p>

      <svg viewBox="0 0 216 124" className="my-auto h-auto w-full max-w-64" aria-hidden="true">
        {CANDLES.map(([top, body, height, bottom, up], i) => (
          <g key={i} fill={up ? "#ff3b30" : "#007aff"}>
            <rect x={i * 36 + 16} y={top} width="3" height={bottom - top} rx="1.5" />
            <rect x={i * 36 + 7} y={body} width="21" height={height} rx="4" />
          </g>
        ))}
      </svg>

      <div className="w-full max-w-sm">
        <div className="flex min-h-11 items-center justify-center">
          {slow ? (
            <button type="button" className="btn !bg-card" onClick={() => finish.current()}>저장된 값으로 바로 보기</button>
          ) : (
            <p className="text-sm text-muted">알림은 평일 개장 1시간 뒤와 마감 1시간 전에 옵니다.</p>
          )}
        </div>
        <div className="mt-4 flex items-baseline justify-between gap-3 text-sm">
          <p role="status" className="truncate font-semibold">{status}</p>
          <span id="splash-percent" suppressHydrationWarning className="num shrink-0 font-bold">{`${percent}%`}</span>
        </div>
        <div role="progressbar" aria-label="앱 여는 중 (예상 진행)" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="mt-2 h-2 overflow-hidden rounded-full bg-line">
          <div
            id="splash-bar"
            suppressHydrationWarning
            className="h-full w-full origin-left rounded-full bg-ink transition-transform duration-200 ease-out"
            style={{ transform: `scaleX(${percent / 100})` }}
          />
        </div>
      </div>

      <p className="mt-8 flex items-center gap-2 text-base font-bold">
        <img src="/icon-2-192.png" alt="" width={28} height={28} className="rounded-lg ring-1 ring-black/10" />
        주식 알리미
      </p>
      <script dangerouslySetInnerHTML={{ __html: RESUME }} />
    </div>
  );
}
