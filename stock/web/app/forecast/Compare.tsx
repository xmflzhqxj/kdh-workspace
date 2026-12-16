"use client";

import { useState } from "react";
import type { Past } from "@/lib/forecast";
import { monthDay, signed, tone } from "../shared";

export interface Mine {
  symbol: string;
  name: string;
  owned: boolean;
  shown?: string; // 화면에 보이는 단계 (AI 판단 포함)
  past: Past[];
}

const NAME: Record<string, string> = { A1: "상승 초입", A2: "상승 지속", A3: "상승 폭발", B1: "하락 초입", B2: "하락 지속", B3: "하락 폭발" };
const WHEN = [4, 13, 26];

/** 그때 뭐라고 했고 지금은 뭔지 종목마다 나란히 */
export default function Compare({ stocks }: { stocks: Mine[] }) {
  const [h, setH] = useState(4);
  const rows = stocks.flatMap((s) => {
    const past = s.past.find((x) => x.h === h);
    return past ? [{ ...s, past }] : [];
  });
  const hit = rows.filter((r) => r.past.top === r.past.now).length;
  const same = rows.filter((r) => r.past.was === r.past.now).length;
  const short = stocks.length - rows.length;
  return (
    <section className="mt-3">
      <div role="group" aria-label="언제의 예측" className="grid grid-cols-3 gap-1 rounded-xl bg-card p-1">
        {WHEN.map((w) => (
          <button key={w} type="button" aria-pressed={h === w} onClick={() => setH(w)} className={`press min-h-11 rounded-lg text-sm font-semibold ${h === w ? "bg-ink text-white" : "text-muted"}`}>
            {w}주 전 예측
          </button>
        ))}
      </div>
      {!rows.length ? (
        <p className="panel mt-3 p-4 text-sm">{stocks.length ? "다음 분석이 끝나면 나타납니다." : "보유하거나 관심에 담은 개별주가 없습니다."}</p>
      ) : (
        <>
          <h2 className="mt-4 text-xl font-bold">
            {rows.length}종목 중 <span className="num">{hit}</span>종목 단계가 맞았습니다
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted">
            ‘그대로일 것’이라고만 했어도 {same}종목이 맞습니다. {h}주 전까지의 자료로 다시 계산한 값입니다.
          </p>
          {rows.some((r) => r.shown && r.shown !== r.past.now) && <p className="mt-1 text-xs leading-5 text-muted">여기 단계는 수학 계산입니다. 홈 화면은 AI 판단을 따라 다를 수 있습니다.</p>}
          <ul className="panel mt-3 divide-y divide-line px-3.5">
            {rows.map((r) => {
              const ok = r.past.top === r.past.now;
              return (
                <li key={r.symbol} className="py-3">
                  <p className="flex items-center justify-between gap-2">
                    <b className="min-w-0 truncate text-[0.9375rem]">
                      {r.name}
                      {r.owned && <span className="ml-1.5 text-xs font-medium text-muted">보유</span>}
                    </b>
                    <b className={`shrink-0 rounded-md px-2 py-0.5 text-xs ${ok ? "bg-ink text-white" : "bg-soft text-muted"}`}>{ok ? "맞음" : "틀림"}</b>
                  </p>
                  <dl className="num mt-1.5 grid grid-cols-2 gap-2">
                    <div className="rounded-lg bg-soft px-2.5 py-2">
                      <dt className="text-xs text-muted">{monthDay(r.past.from)} 주의 예측</dt>
                      <dd className="text-sm font-bold">{r.past.top} {NAME[r.past.top]}</dd>
                      <dd className="text-xs text-muted">확률 {Math.round(r.past.p * 100)}% · 당시 {r.past.was}</dd>
                    </div>
                    <div className="rounded-lg bg-soft px-2.5 py-2">
                      <dt className="text-xs text-muted">{monthDay(r.past.to)} 주 실제</dt>
                      <dd className="text-sm font-bold">{r.past.now} {NAME[r.past.now]}</dd>
                      <dd className={`text-xs ${tone(r.past.move)}`}>그 사이 주가 {signed(r.past.move, 1)}</dd>
                    </div>
                  </dl>
                  {r.shown && r.shown !== r.past.now && <p className="mt-1 text-xs text-muted">홈 화면은 {r.shown}</p>}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {!!rows.length && short > 0 && <p className="mt-2 text-xs text-muted">기록이 짧은 {short}종목은 뺐습니다.</p>}
    </section>
  );
}
