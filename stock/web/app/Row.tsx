"use client";

import { useState } from "react";
import { stayed } from "@/lib/brief";
import { shown } from "@/lib/engine";
import type { Item, Month, News, Position, Holders, Signal } from "@/lib/types";
import { Live, money, monthDay, Outlook, PhaseBar, send, signed, Timing, tone, when, won, Bones } from "./shared";
import History from "./History";
import WeekCompare from "./WeekCompare";
import { daysUntil, md } from "@/lib/insight";
import type { Factor } from "@/lib/types";
import type { Agent } from "@/lib/learn";
import type { Detail } from "@/lib/slim";
import { PHASES, type Forecast } from "@/lib/forecast";
import { DAYS, type Reaction } from "@/lib/reaction";
import { Nearness, Reactions } from "./Insight";

/** 화면의 한 줄: 방금 읽은 잔고 + 마지막 분석 결과 */
export type View = Position &
  Partial<Pick<Item, "signal" | "call" | "trend" | "news" | "newsAt" | "newsFailed" | "cautions" | "error" | "schedule" | "factors" | "forecast" | "reaction" | "agent" | "slim">> & { kind: Item["kind"]; rank?: number; group?: string };

export const action = (v: View) => (v.signal ? shown(v.call?.action ?? v.signal.action, v.qty > 0) : null);
/** 팔 것, 살 것, 나머지 순 */
export const order = (v: View) => ({ 매도: 0, 매수: 1, 보유: 2, 기다림: 3 })[action(v) ?? "기다림"];

const points = (values: number[], w: number, h: number, pad: number) => {
  const lo = Math.min(...values);
  const span = Math.max(...values) - lo || 1;
  return values.map((v, i) => `${((i / (values.length - 1)) * w).toFixed(1)},${(h - pad - ((v - lo) / span) * (h - pad * 2)).toFixed(1)}`).join(" ");
};

/** 목록의 작은 꺾은선: 최근 3개월. 오르면 빨강, 내리면 파랑. */
function Spark({ values }: { values?: number[] }) {
  if (!values || values.length < 2) return <span className="h-8 w-14 shrink-0" />;
  const recent = values.slice(-13);
  return (
    <svg viewBox="0 0 56 32" className={`h-8 w-14 shrink-0 ${tone(recent[recent.length - 1] - recent[0])}`} aria-hidden="true">
      <polyline points={points(recent, 56, 32, 3)} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function Chart({ values, market }: { values: number[]; market: string }) {
  if (values.length < 2) return null;
  const change = (values[values.length - 1] / values[0] - 1) * 100;
  const line = points(values, 300, 90, 4);
  return (
    <figure>
      <svg viewBox="0 0 300 90" preserveAspectRatio="none" role="img" aria-label={`최근 1년 주간 가격, ${signed(change, 1)}`} className={`h-28 w-full ${tone(change)}`}>
        <polygon points={`0,90 ${line} 300,90`} fill="currentColor" opacity="0.08" />
        <polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="num flex justify-between gap-3 text-xs text-muted">
        <span>{values.length > 50 ? "1년" : `${values.length - 1}주`} <b className={tone(change)}>{signed(change, 1)}</b></span>
        <span>저 {money(Math.min(...values), market)} · 고 {money(Math.max(...values), market)}</span>
      </figcaption>
    </figure>
  );
}

/** 최근 한 달과 전 달. 이유 문장의 숫자를 나란히 보여준다. */
function MonthTable({ month: m }: { month: Month }) {
  return (
    <table className="num mt-2 w-full text-right text-sm">
      <thead className="text-xs text-muted">
        <tr>
          <th className="text-left font-medium">한 달 비교</th>
          <th className="font-medium">전 달 {monthDay(m.prevFrom)}~{monthDay(m.prevTo)}</th>
          <th className="font-medium">최근 {monthDay(m.from)}~{monthDay(m.to)}</th>
        </tr>
      </thead>
      <tbody>
        <tr className="border-t border-ink/10">
          <th className="py-1.5 text-left font-medium">주가</th>
          <td className={tone(m.prevChange)}>{signed(m.prevChange, 1)}</td>
          <td className={`font-bold ${tone(m.change)}`}>{signed(m.change, 1)}</td>
        </tr>
        <tr className="border-t border-ink/10">
          <th className="py-1.5 text-left font-medium">거래량</th>
          <td className="text-muted">기준</td>
          <td className="font-bold">{m.vol.toFixed(2)}배</td>
        </tr>
      </tbody>
    </table>
  );
}

export function NewsList({ news, growth }: { news: News[]; growth?: number | null }) {
  if (!news.length) return <p className="py-2 text-sm text-muted">최근 3일 안에 찾은 뉴스가 없습니다.</p>;
  return (
    <ul className="divide-y divide-line">
      {news.map((n) => (
        <li key={n.link}>
          <a href={n.link} target="_blank" rel="noreferrer" className="press block py-2.5 text-sm leading-6">
            {n.tone !== 0 && <b className={n.tone > 0 ? "text-up" : "text-down"}>{n.tone > 0 ? "호재 " : "악재 "}</b>}
            {n.title} <span className="num text-xs text-muted">{when(n.date)}</span>
            {n.schedule && (
              <span className="num ml-1.5 whitespace-nowrap text-xs font-semibold">
                실적발표 {md(n.schedule)} <Outlook growth={growth} side={n.tone} />
              </span>
            )}
          </a>
        </li>
      ))}
    </ul>
  );
}

/** 최근 4주 누가 사고팔았나. 타이밍에는 반영하지 않는다 (10년 비교에서 일관된 차이가 없었다) */
function HolderTable({ h }: { h: Holders }) {
  const trend = Math.abs(h.person) < 1 ? null : h.person > 0 ? "늘어남" : "줄어듦";
  return (
    <div className="mt-3 border-t border-line pt-2">
      <p className="text-xs text-muted">최근 4주 순매수 (거래량 대비, KB)</p>
      <dl className="num mt-1 grid grid-cols-3 gap-2 text-sm">
        {([["개인", h.person], ["외국인", h.foreign], ["기관", h.organ]] as const).map(([name, v]) => (
          <div key={name}>
            <dt className="text-xs text-muted">{name}</dt>
            <dd className={`font-semibold ${tone(v)}`}>{signed(v, 1)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 text-xs leading-5 text-muted">
        {trend ? `개인이 ${h.person > 0 ? "사서" : "팔아서"} 소유자가 ${trend === "늘어남" ? "늘어난" : "줄어든"} 것으로 봅니다(추정).` : "개인 매매가 작아 소유자 변화는 뚜렷하지 않습니다."}
 타이밍에는 반영하지 않습니다.
      </p>
    </div>
  );
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** 이 종목의 기록으로 본 다음 변화와, 지난 추측의 결과 */
function AgentLines({ agent }: { agent: Agent }) {
  const p = agent.profile!;
  const last = agent.log[agent.log.length - 1];
  const open = agent.open;
  const next = agent.events.find((e) => e.kind === "earnings" && !e.done);
  return (
    <>
      <p>
        <b>{p.phase}</b> {p.age}주째(계산 단계). 다음은 {p.next.slice(0, 2).map((n) => `${n.state} ${pct(n.p)}`).join(" · ")}
      </p>
      <p>
        바뀔 때: <b>{md(iso(p.mid))} 주 무렵</b> <span className="text-muted">({md(iso(p.from))}~{md(iso(p.to))})</span>
      </p>
      {p.signal && <p className="text-muted">다음 {p.signal.last === "매수" ? "매도" : "매수"} 신호는 {md(iso(p.signal.mid))} 주 무렵({md(iso(p.signal.from))}~{md(iso(p.signal.to))})</p>}
      <p className="text-xs leading-5 text-muted">
        이 종목의 {p.phase} 기록 {p.runs}번{p.excused ? ` (실적·금리와 겹쳐 끝난 ${p.excused}번은 따로 셈)` : ""}.
        {!!open?.revisions.length && ` 예상 기간이 지나 ${open.revisions.length}번 다시 잡았습니다.`}
        {!!open?.reasons.length && ` 그 사이 특별한 일: ${open.reasons.join(", ")}`}
        {last && ` 지난 추측: ${last.phase} → ${last.became}, ${last.result}`}
        {next?.before != null && ` · 실적 뉴스 뒤 지금까지 시장보다 ${signed(next.before, 1)}`}
      </p>
    </>
  );
}
const iso = (w: string) => `${w.slice(0, 4)}-${w.slice(4, 6)}-${w.slice(6, 8)}`;

/** 과거 기록으로 본 앞날 (STRATEGY.md 13장). 타이밍을 바꾸지 않는다 */
function Ahead({ forecast, reaction, agent }: { forecast?: Forecast; reaction?: Reaction; agent?: Agent }) {
  const earn = reaction?.earnings.all;
  if (!forecast && !earn) return null;
  return (
    <div className="mt-2 border-t border-line pt-2 text-sm leading-6">
      <h4 className="text-xs font-semibold text-muted">앞으로 (과거 기록으로 본 값)</h4>
      {forecast && (
        <>
          {agent?.profile ? (
            <AgentLines agent={agent} />
          ) : (
            <p>
              계산 단계 <b>{forecast.phase}</b> {forecast.age}주째.
              {forecast.left && ` 비슷한 때는 여기서 ${forecast.left.q1}~${forecast.left.q3}주 더 갔습니다(가운데 ${forecast.left.mid}주).`}
            </p>
          )}
          <table className="num mt-1 w-full text-right text-xs">
            <thead className="text-muted">
              <tr><th className="text-left font-medium">언제</th><th className="font-medium">많았던 단계</th><th className="font-medium">그다음</th><th className="font-medium">올랐던 비율</th></tr>
            </thead>
            <tbody>
              {forecast.odds.map((o) => {
                const [a, b] = o.probs.map((p, i) => [p, PHASES[i]] as const).sort((x, y) => y[0] - x[0]);
                return (
                  <tr key={o.h} className="border-t border-ink/10">
                    <th className="py-1 text-left font-medium">{o.h}주 뒤</th>
                    <td className="font-bold">{a[1]} {pct(a[0])}</td>
                    <td className="text-muted">{b[1]} {pct(b[0])}</td>
                    <td>{pct(o.up)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </>
      )}
      {earn && (
        <p className="num mt-1 text-xs leading-5">
          이 종목의 지난 실적발표 {earn.n}번, 시장보다 평균 {DAYS.map((d, i) => `${d === 1 ? "당일" : `${d}일`} ${signed(Math.round((earn.sum[i] / earn.n) * 10) / 10 + 0, 1)}`).join(" · ")}
        </p>
      )}
    </div>
  );
}

/** 타이밍 옆에 함께 보는 근거 (STRATEGY.md 11·12장). 단계를 바꾸지 않고, 같은 쪽인지 반대쪽인지 글자로 적는다 */
function Factors({ list, act, growth }: { list: Factor[]; act: string; growth?: number | null }) {
  const grounds = list.filter((f) => f.side !== "check");
  const checks = list.filter((f) => f.side === "check");
  const timing = act === "매수" || act === "매도";
  const label = (side: Factor["side"]) => {
    if (side === "note") return ["주의", "text-ink"];
    const word = side === "buy" ? "매수" : "매도";
    const color = side === "buy" ? "text-up" : "text-down";
    return timing ? [word === act ? "같은 방향" : "반대 방향", color] : [`${word} 쪽`, color];
  };
  return (
    <>
      {grounds.length > 0 && (
        <div className="mt-2 border-t border-line pt-2">
          <h4 className="text-xs font-semibold text-muted">함께 보는 근거</h4>
          <ul className="mt-1 space-y-1.5">
            {grounds.map((f) => {
              const [text, color] = label(f.side);
              return (
                <li key={f.rule} className="text-sm leading-6">
                  <b className={`mr-1.5 text-xs ${color}`}>{text}</b>
                  {f.text}
                  {/^E-(UP|DOWN|PRICED)$/.test(f.rule) && <span className="ml-1.5"><Outlook growth={growth} /></span>}
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {checks.length > 0 && (
        <div className="mt-2 border-t border-line pt-2">
          <h4 className="text-xs font-semibold text-muted">{act === "매수" ? "사기" : "팔기"} 전에 확인</h4>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-6">{checks.map((f) => <li key={f.rule}>{f.text}</li>)}</ul>
        </div>
      )}
    </>
  );
}

const STAGE: Record<string, string> = { A1: "상승 초입", A2: "상승 지속", A3: "상승 거래량 폭발", B1: "하락 초입", B2: "하락 지속", B3: "하락 거래량 폭발" };
const SPECIAL: Record<string, string> = {
  "X-MAJOR": "나라의 중대한 변수",
  "X-SEVERE": "회사의 중대한 뉴스",
  "X-SPILL": "다른 나라의 중대한 변수가 번짐",
  "X-RATE-CUT": "중앙은행 금리 인하",
  "X-SPIKE": "한 주 거래량 폭발과 급등",
  "X-GOOD-FLAT": "호재에도 주가 하락",
  "X-BAD-HOLD": "악재에도 주가가 버팀",
};

/** 지금 그 단계일 확률과 4주·13주 뒤에도 그 단계일 확률. AI 답이 없으면 과거 통계 */
function Chance({ signal, forecast }: { signal: Signal; forecast?: Forecast }) {
  const k = PHASES.indexOf(signal.phase);
  const ai = signal.ai?.now ? signal.ai : null;
  const past = forecast?.odds[0];
  const here = forecast?.phase;
  const history = past && here ? `과거 통계: 4주 뒤 ${here} ${pct(past.probs[PHASES.indexOf(here)])}` : null;
  if (!ai) return history && <p className="num mt-1.5 text-sm leading-6">{history}</p>;
  const top = ai.w4!.indexOf(Math.max(...ai.w4!));
  return (
    <div className="num mt-1.5 leading-6">
      <p className="text-sm">
        지금 {signal.phase}일 확률 <b className="text-lg">{pct(ai.now![k])}</b>
      </p>
      <p className="text-sm">
        4주 뒤에도 <b>{pct(ai.w4![k])}</b> · 13주 뒤에도 <b>{pct(ai.w13![k])}</b>
        {top !== k && <span className="text-muted"> · 4주 뒤 가장 유력 {PHASES[top]} {pct(ai.w4![top])}</span>}
      </p>
      <p className="text-xs text-muted">AI 판단{history && ` · ${history}`}</p>
    </div>
  );
}

/** 결론에 걸린 사건만 한 줄씩. "반영"은 타이밍을 바꾼 것, "참고"는 함께 볼 것 */
function Happened({ view, heavy, left }: { view: View; heavy?: string; left: number | null }) {
  const special = view.call && SPECIAL[view.call.rule];
  const rows: { key: string; used?: boolean; text: React.ReactNode }[] = [];
  if (special) rows.push({ key: "special", used: true, text: `${special}: 단계보다 앞서 적용` });
  for (const [n, text] of (view.signal?.ai?.events ?? []).entries()) rows.push({ key: `ai${n}`, used: true, text });
  if (heavy && !special) rows.push({ key: "heavy", text: <span className="line-clamp-2">{heavy}</span> });
  if (view.schedule && left != null && left >= 0 && left <= 14)
    rows.push({ key: "earn", text: <>실적발표 {md(view.schedule.date)} ({left === 0 ? "오늘" : `${left}일 뒤`}) <Outlook growth={view.schedule.growth} /></> });
  for (const f of view.factors ?? []) {
    if (f.rule === "M-RATE-DOWN" && view.call?.rule !== "X-RATE-CUT") rows.push({ key: f.rule, text: "중앙은행 금리 인하" });
    if (f.rule === "E-RATE") rows.push({ key: f.rule, text: "금리 인상 (이것만으로 팔지는 않음)" });
  }
  if (!rows.length) return <p className="mt-3 border-t border-ink/10 pt-2.5 text-sm text-muted">걸려 있는 사건 없음 · 단계만으로 판단</p>;
  return (
    <ul className="mt-3 space-y-1.5 border-t border-ink/10 pt-2.5 text-sm leading-6">
      {rows.map((x) => (
        <li key={x.key} className="flex gap-2">
          <b className={`shrink-0 text-xs leading-6 ${x.used ? "text-ink" : "text-muted"}`}>{x.used ? "반영" : "참고"}</b>
          <div className="min-w-0">{x.text}</div>
        </li>
      ))}
    </ul>
  );
}

function Row({ view: base, onRemove }: { view: View; onRemove?: () => void }) {
  // 홈에서 받은 자료는 큰 것을 뺀 것이다(lib/slim.ts). 펼치면 이 종목의 나머지를 받아 합친다. 현재가·전일 대비는 화면의 실시간 값을 그대로 둔다
  const [detail, setDetail] = useState<{ state: "idle" | "loading" | "error"; data?: Detail }>({ state: "idle" });
  const waiting = !!base.slim && !detail.data;
  const view: View = detail.data
    ? { ...base, slim: false, news: detail.data.news, factors: detail.data.factors, forecast: detail.data.forecast, reaction: detail.data.reaction, agent: detail.data.agent, signal: base.signal && detail.data.signal ? { ...detail.data.signal, price: base.signal.price, day: base.signal.day } : base.signal }
    : base;
  const s = view.signal;
  const t = view.trend;
  const owned = view.qty > 0;
  const act = action(view);
  const price = view.price ?? s?.price ?? null;
  const pnl = owned && view.costKrw > 0 ? (view.valueKrw / view.costKrw - 1) * 100 : null;
  const gain = view.valueKrw - view.costKrw;
  const qty = view.qty.toLocaleString("ko-KR", { maximumFractionDigits: 6 });
  const [lazy, setLazy] = useState<{ news?: News[]; error?: string } | null>(null);
  const news = view.newsAt ? (view.news ?? []) : lazy?.news;
  const week = s?.weeks[s.weeks.length - 1];
  const heavy = view.cautions?.some((c) => c.startsWith("중대한"));
  const left = view.schedule ? daysUntil(view.schedule.date) : null;
  // [R-LOSS] 잃은 돈 되찾기는 KB 값이 있는 화면에서만 따진다
  const factors: Factor[] = [
    ...(view.factors ?? []),
    ...(pnl != null && pnl <= -15 ? [{ rule: "R-LOSS", side: "note" as const, text: `산 값보다 ${Math.abs(pnl).toFixed(0)}% 낮습니다. 되찾으려고 더 사지 말고, 지금이라도 새로 살지 따져 보세요 (금기 3, 권고 7)` }] : []),
  ];

  return (
    <details
      id={`row-${view.symbol}`}
      className="border-t border-line first:border-t-0"
      onToggle={(e) => {
        if (e.currentTarget.open && base.slim && detail.state !== "loading" && !detail.data) {
          setDetail({ state: "loading" });
          send(`/api/detail?symbol=${encodeURIComponent(base.symbol)}`, undefined, "GET").then(
            (data: Detail) => setDetail({ state: "idle", data }),
            () => setDetail({ state: "error" }),
          );
        }
        if (!e.currentTarget.open || view.newsAt || lazy) return;
        setLazy({});
        send(`/api/news?q=${encodeURIComponent(view.name)}`, undefined, "GET").then(setLazy, (err: Error) => setLazy({ error: err.message }));
      }}
    >
      <summary className="flex min-h-[4.25rem] flex-wrap items-center gap-x-2.5 gap-y-2 px-3.5 py-2.5">
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[0.9375rem] font-semibold leading-5">
            {view.rank != null && <span className="num mr-1.5 text-muted">{view.rank}</span>}
            {view.name}
          </span>
          {!owned && (
            <span className="num block truncate text-xs text-muted">
              {price == null ? (view.error ? "시세 조회 실패" : "분석 전") : <Live>{money(price, view.market)}</Live>}
              {s && <span className={`ml-1.5 ${tone(s.day)}`}><Live>{signed(s.day)}</Live></span>}
            </span>
          )}
          {left != null && left >= 0 && left <= 45 && (
            <span className="num block text-xs font-semibold text-muted">
              실적발표 {md(view.schedule!.date)}{left <= 14 && ` · ${left === 0 ? "오늘" : `${left}일 뒤`}`} <Outlook growth={view.schedule!.growth} />
            </span>
          )}
          {(t || heavy) && (
            <span className={`block text-xs font-semibold ${heavy ? "text-ink" : t!.dir === "down" ? "text-down" : "text-up"}`}>
              {heavy ? "⚠ 중대한 뉴스 확인" : `${t!.dir === "down" ? "하락장" : "상승장"} · ${t!.verdict}`}
            </span>
          )}
        </span>
        <Spark values={s?.spark} />
        <span className="flex w-[5.25rem] shrink-0 flex-col items-end gap-1">
          {s && act ? (
            <>
              <Timing action={act} />
              <PhaseBar phase={s.phase} />
            </>
          ) : (
            <span className="text-xs text-muted">분석 대기</span>
          )}
        </span>
        {owned && (
          <span className="num flex basis-full flex-wrap items-start justify-between gap-x-3 gap-y-1 rounded-xl bg-soft px-3 py-2">
            <span>
              <span className="block text-xs text-muted">1주 현재가</span>
              <span className="block text-[1.0625rem] font-semibold leading-6">{price == null ? "-" : <Live>{money(price, view.market)}</Live>}</span>
              {s && <span className={`block text-xs ${tone(s.day)}`}>전일 <Live>{signed(s.day)}</Live></span>}
            </span>
            <span className="ml-auto text-right">
              <span className="block text-xs text-muted">내 주식 {qty}주 평가</span>
              <span className="block text-[1.0625rem] font-bold leading-6"><Live>{won(view.valueKrw)}</Live></span>
              {pnl != null && <span className={`block text-xs font-semibold ${tone(gain)}`}><Live>{`${gain > 0 ? "+" : ""}${won(gain)} (${signed(pnl, 1)})`}</Live></span>}
            </span>
          </span>
        )}
      </summary>

      <div className="space-y-4 px-3.5 pb-5 pt-1">
        {waiting && detail.state === "error" && <p role="alert" className="text-sm text-up">자세한 내용을 못 불러왔습니다. 접었다가 다시 펼쳐 주세요.</p>}
        {waiting && detail.state !== "error" && <Bones label="자세한 내용을 불러오는 중" widths={["w-1/2", "w-full", "w-5/6", "w-2/3"]} />}
        {!waiting && s && act && (
          <div className="rounded-xl bg-soft px-3.5 py-3.5">
            <h3 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xl font-bold">
              {s.phase} {STAGE[s.phase]}
              <Timing action={act} />
            </h3>
            <Chance signal={s} forecast={view.forecast} />
            {view.call && (
              <p className="mt-2 text-sm leading-6">
                {view.call.short ?? view.call.why}
                {!owned && (view.call.action === "매도" || view.call.action === "보유") && " 갖고 있지 않으니 사지 않고 기다립니다."}
              </p>
            )}
            <Happened view={view} heavy={view.cautions?.find((c) => c.startsWith("중대한"))} left={left} />
          </div>
        )}
        {view.error && <p role="alert" className="text-sm text-up">{view.error}. 잠시 뒤 새로고침해 주세요.</p>}
        {!waiting && <details className="group/more">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between rounded-xl border border-line px-3.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            상세 설명 · 가격 · 차트
            <svg viewBox="0 0 16 16" className="size-4 text-muted group-open/more:rotate-180" aria-hidden="true">
              <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </summary>
          <div className="space-y-4 pt-3">
        {s && act && (
          <div>
            {view.call && <p className="text-sm leading-6">{view.call.why}</p>}
            <Factors list={factors} act={act} growth={view.schedule?.growth} />
            {s.gauge && <Nearness g={s.gauge} forecast={view.forecast} phase={s.phase} />}
            <Reactions r={view.reaction} agent={view.agent} />
            <Ahead forecast={view.forecast} reaction={view.reaction} agent={view.agent} />
            {s.month && <MonthTable month={s.month} />}
            {s.holders && <HolderTable h={s.holders} />}
            {s.ai && s.math && (
              <p className="mt-2 text-xs text-muted">
                수학 계산 <b className="num">{s.math}</b> · AI 판단 <b className="num">{s.ai.phase}</b> · {s.ai.phase === s.math ? "일치" : s.phase === s.math ? "다름, 지침에 따라 수학 판단을 따름" : "다름, AI를 따름"}
              </p>
            )}
          </div>
        )}
        {price != null && (
          <p className="num text-2xl font-bold">
            <Live>{money(price, view.market)}</Live>
            {s && <span className={`ml-2 text-sm ${tone(s.day)}`}>전일 대비 <Live>{signed(s.day)}</Live></span>}
          </p>
        )}
        {s && week && (
          <>
            {s.days && <WeekCompare days={s.days} />}
            <Chart values={s.spark} market={view.market} />
            <div>
              <p className="text-sm leading-6">
                <b>최근 1주({monthDay(week.w)} 주) 거래량은 평소의 <span className="num">{week.vol.toFixed(1)}</span>배</b>
                <span className="block text-xs text-muted">평소 = 최근 1년 주간 거래량의 중앙값. 지금 {s.phase} 단계 · {stayed(s)}.</span>
              </p>
              <table className="num mt-2 w-full text-right text-sm">
                <thead className="text-xs text-muted">
                  <tr><th className="text-left font-medium">주</th><th className="font-medium">등락</th><th className="font-medium">거래량</th><th className="font-medium">오른/내린 날</th></tr>
                </thead>
                <tbody>
                  {s.weeks.map((w) => (
                    <tr key={w.w} className="border-t border-line">
                      <td className="py-1.5 text-left">{monthDay(w.w)}</td>
                      <td className={tone(w.change)}>{signed(w.change, 1)}</td>
                      <td>{w.vol.toFixed(1)}배</td>
                      <td>{w.up} / {w.down}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-sm text-muted">최근 10일: {s.urgent}</p>
            </div>
          </>
        )}
        <History symbol={view.symbol} />
        {t && <p className="text-sm leading-6"><b>{t.since}부터 {t.dir === "down" ? "하락장" : "상승장"}: {t.verdict}</b></p>}
        {!!view.cautions?.length && (
          <div>
            <h3 className="text-sm font-bold">함께 확인</h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-6">{view.cautions.map((c) => <li key={c}>{c}</li>)}</ul>
          </div>
        )}
        {owned && (
          <dl className="num grid grid-cols-3 gap-x-3 text-sm">
            <div><dt className="text-xs text-muted">수량</dt><dd className="font-semibold">{qty}</dd></div>
            <div><dt className="text-xs text-muted">매입 평균가</dt><dd className="font-semibold">{view.avgPrice ? money(view.avgPrice, view.market) : "-"}</dd></div>
            <div><dt className="text-xs text-muted">평가금액</dt><dd className="font-semibold">{won(view.valueKrw)}</dd></div>
          </dl>
        )}
          </div>
        </details>}
        {!waiting && <div>
          <h3 className="text-sm font-bold">최근 뉴스</h3>
          {view.newsFailed && <p className="text-xs text-up">이번에는 뉴스를 못 불러와 직전 내용을 보여줍니다.</p>}
          {news ? <NewsList news={news.slice(0, 3)} growth={view.schedule?.growth} /> : lazy?.error ? <p role="status" className="py-2 text-sm text-muted">{lazy.error}</p> : <Bones label="뉴스를 불러오는 중" />}
        </div>}
        {onRemove && <button type="button" className="btn text-down" onClick={onRemove}>관심 종목에서 빼기</button>}
      </div>
    </details>
  );
}

export function List({ views, empty, onRemove }: { views: View[]; empty: string; onRemove?: (v: View) => void }) {
  return (
    <div className="panel overflow-hidden">
      {views.length === 0 && <p className="px-4 py-5 text-sm leading-6 text-muted">{empty}</p>}
      {views.map((v) => <Row key={v.symbol} view={v} onRemove={onRemove && v.qty <= 0 ? () => onRemove(v) : undefined} />)}
    </div>
  );
}
