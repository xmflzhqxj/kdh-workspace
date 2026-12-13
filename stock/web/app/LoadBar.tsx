"use client";

import { useEffect, useRef, useState } from "react";

/**
 * 가계부(money/moneybook)의 LoadProgress 방식.
 * 서버가 몇 % 끝났는지는 알 수 없어, 이 기기의 최근 5번 시간(중앙값)으로 예상 진행을 그린다.
 * 90%까지는 예상 시간에 맞춰 차고, 늦어지면 아주 천천히 움직인다.
 */
const key = (kind: string) => `stock_ms_${kind}`;
const history = (kind: string): number[] => {
  try {
    return JSON.parse(localStorage.getItem(key(kind)) ?? "[]");
  } catch {
    return [];
  }
};
export const recordMs = (kind: string, ms: number) => localStorage.setItem(key(kind), JSON.stringify([...history(kind), Math.round(ms)].slice(-5)));

export function expectedMs(kind: string, fallback: number) {
  const past = history(kind).sort((a, b) => a - b);
  return past[Math.floor(past.length / 2)] ?? fallback;
}

/** 90%까지는 예상 시간에 맞춰 차고, 늦어지면 아주 천천히 */
export const estimate = (elapsed: number, expected: number) =>
  elapsed < expected ? 0.9 * (1 - Math.pow(1 - elapsed / expected, 1.6)) : 0.9 + 0.08 * (1 - Math.exp(-(elapsed - expected) / 6000));

export default function LoadBar({ kind, label, fallback }: { kind: string; label: string; fallback: number }) {
  const start = useRef(0);
  const [now, setNow] = useState<{ elapsed: number; expected: number } | null>(null);

  useEffect(() => {
    start.current = performance.now();
    const expected = expectedMs(kind, fallback);
    const id = setInterval(() => setNow({ elapsed: performance.now() - start.current, expected }), 100);
    return () => clearInterval(id);
  }, [kind, fallback]);

  const value = now ? estimate(now.elapsed, now.expected) : null;
  const remain = now ? Math.ceil((now.expected - now.elapsed) / 1000) : 0;
  const slow = now && now.elapsed > now.expected + 4000;

  return (
    <div className="panel px-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <p role="status" className="truncate text-[0.8125rem] font-semibold">{slow ? "평소보다 오래 걸리고 있어요" : label}</p>
        <span className="num shrink-0 text-xs text-muted">{slow || !now ? "" : remain > 0 ? `약 ${remain}초` : "잠시만요"}</span>
      </div>
      <div role="progressbar" aria-label={`${label} (예상 진행)`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value === null ? undefined : Math.round(value * 100)} className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-soft">
        <div
          className={`h-full w-full origin-left rounded-full bg-primary ${value === null ? "animate-boot" : "transition-transform duration-200 ease-linear"}`}
          style={value === null ? undefined : { transform: `scaleX(${value})` }}
        />
      </div>
    </div>
  );
}
