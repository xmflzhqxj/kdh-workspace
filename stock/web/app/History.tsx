"use client";

import { useState } from "react";
import type { Era, Story } from "@/lib/story";
import { Bones, send, signed, tone } from "./shared";

const ym = (w: string) => `${w.slice(2, 4)}.${w.slice(4, 6)}`;
const span = (weeks: number) => (weeks >= 104 ? `${(weeks / 52).toFixed(1)}년` : weeks >= 13 ? `${Math.round(weeks / 4.35)}개월` : `${weeks}주`);
const times = (v: number) => (v >= 10 ? `${Math.round(v).toLocaleString("ko-KR")}배` : `${v.toFixed(1)}배`);

/** 상장 이후 주가 (로그 눈금: 같은 비율의 등락이 같은 높이). 하락장은 파란 바탕 */
function LongChart({ data }: { data: Story }) {
  const at = (w: string) => Date.parse(`${w.slice(0, 4)}-${w.slice(4, 6)}-${w.slice(6, 8)}`);
  const from = at(data.since);
  const width = at(data.until) - from || 1;
  const x = (w: string) => ((at(w) - from) / width) * 300;
  const logs = data.line.map((p) => Math.log(p.c));
  const lo = Math.min(...logs);
  const height = Math.max(...logs) - lo || 1;
  const points = data.line.map((p, i) => `${x(p.w).toFixed(1)},${(86 - ((logs[i] - lo) / height) * 82).toFixed(1)}`).join(" ");
  return (
    <figure>
      <svg viewBox="0 0 300 90" preserveAspectRatio="none" role="img" aria-label={`${data.since.slice(0, 4)}년부터의 주가. 처음의 ${times(data.times)}`} className="h-32 w-full">
        {data.eras.filter((e) => !e.up).map((e) => (
          <rect key={e.from} x={x(e.from)} y="0" width={Math.max(x(e.to) - x(e.from), 0.5)} height="90" className="fill-down-soft" />
        ))}
        <polyline points={points} fill="none" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" className="stroke-ink" />
      </svg>
      <figcaption className="num flex justify-between gap-3 text-xs text-muted">
        <span>{data.since.slice(0, 4)}년</span>
        <span>파란 바탕 = 하락장</span>
        <span>{data.until.slice(0, 4)}년</span>
      </figcaption>
    </figure>
  );
}

function EraRow({ era: e, last }: { era: Era; last: boolean }) {
  return (
    <tr className="border-t border-line align-top">
      <th className="py-1.5 text-left font-medium">
        <span className={e.up ? "text-up" : "text-down"}>{e.up ? "상승장" : "하락장"}</span>
        <span className="block text-xs text-muted">{ym(e.from)}~{last ? "지금" : ym(e.to)}</span>
      </th>
      <td className={`py-1.5 font-semibold ${tone(e.change)}`}>{signed(e.change, 0)}</td>
      <td className="py-1.5">{span(e.weeks)}</td>
      <td className="py-1.5">{e.volume ? `${e.volume.toFixed(1)}배` : "-"}</td>
    </tr>
  );
}

function Body({ data }: { data: Story }) {
  const [all, setAll] = useState(false);
  const downs = data.eras.filter((e) => !e.up);
  const bottoms = data.eras.filter((e) => e.up);
  const loud = bottoms.filter((e) => e.volume >= 2).length;
  const mid = (list: Era[], key: "weeks" | "change") => [...list].sort((a, b) => a[key] - b[key])[Math.floor(list.length / 2)]?.[key];
  const past = downs.filter((e) => e !== data.eras[data.eras.length - 1]);
  const eras = [...data.eras].reverse();
  return (
    <div className="space-y-3">
      <LongChart data={data} />
      <ul className="list-disc space-y-1 pl-5 text-sm leading-6">
        <li>
          {data.since.slice(0, 4)}년부터 주가는 <b className="num">{times(data.times)}</b>가 됐고, 가장 크게 빠진 때는 <b className="num text-down">{data.worst.toFixed(0)}%</b>였습니다.
        </li>
        {past.length > 0 && (
          <li>
            끝난 하락장 {past.length}번은 보통 <b className="num">{span(mid(past, "weeks")!)}</b> 동안 <b className="num">{Math.abs(mid(past, "change")!).toFixed(0)}%</b> 내렸습니다.
          </li>
        )}
        {data.counter.down != null && (
          <li>
            하락장 속 반등은 10번 중 9번이 <b className="num">{data.counter.down}주</b> 안에 끝났습니다. 그보다 짧은 반등만 보고 상승으로 바꾸기는 이릅니다.
          </li>
        )}
        {data.counter.up != null && (
          <li>
            상승장 속 하락은 10번 중 9번이 <b className="num">{data.counter.up}주</b> 안에 끝났습니다.
          </li>
        )}
        {bottoms.length > 0 && (
          <li>
            {loud
              ? `바닥 ${bottoms.length}번 중 ${loud}번은 그 무렵 4주 평균 거래량이 평소의 2배를 넘었습니다.`
              : `바닥 ${bottoms.length}번 모두 그 무렵 4주 평균 거래량이 평소의 2배를 넘지 않았습니다.`}
          </li>
        )}
      </ul>
      {eras.length > 0 && (
        <table className="num w-full text-right text-sm">
          <thead className="text-xs text-muted">
            <tr>
              <th className="text-left font-medium">큰 흐름</th>
              <th className="font-medium">주가</th>
              <th className="font-medium">기간</th>
              <th className="font-medium">시작 때 거래량</th>
            </tr>
          </thead>
          <tbody>
            {eras.slice(0, all ? eras.length : 6).map((e, i) => <EraRow key={e.from} era={e} last={i === 0} />)}
          </tbody>
        </table>
      )}
      {eras.length > 6 && <button type="button" className="btn w-full" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "최근 것만 보기" : `전체 ${eras.length}번 보기`}</button>}
      <p className="text-xs leading-5 text-muted">지난 뒤에 고점·저점을 알고 나눈 것입니다(30% 넘게 꺾인 곳). 지금의 타이밍 판단과는 다릅니다.</p>
    </div>
  );
}

/** 펼칠 때 한 번 읽는다 */
export default function History({ symbol }: { symbol: string }) {
  const [state, setState] = useState<{ data?: Story; error?: string } | null>(null);
  return (
    <details
      className="rounded-xl border border-line"
      onToggle={(e) => {
        e.stopPropagation(); // 바깥 종목 줄의 펼침 처리와 섞이지 않게
        if (!e.currentTarget.open || state?.data) return;
        setState({});
        send(`/api/story?symbol=${encodeURIComponent(symbol)}`, undefined, "GET").then(
          (data: Story) => setState({ data }),
          (err: Error) => setState({ error: err.message }),
        );
      }}
    >
      <summary className="min-h-11 rounded-xl px-3.5 py-3 text-sm font-semibold">+ 상장 이후 변천사</summary>
      <div className="px-3.5 pb-3.5">
        {state?.data ? (
          <Body data={state.data} />
        ) : state?.error ? (
          <p role="status" className="text-sm text-muted">{state.error}</p>
        ) : (
          <>
            <div aria-hidden="true" className="h-32 rounded-lg bg-line motion-safe:animate-pulse" />
            <Bones label="과거 주가를 읽는 중" />
          </>
        )}
      </div>
    </details>
  );
}
