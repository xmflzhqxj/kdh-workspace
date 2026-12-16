import type { Agent } from "@/lib/learn";
import type { Reaction } from "@/lib/reaction";
import { md } from "@/lib/insight";
import type { Forecast } from "@/lib/forecast";
import type { Gauge } from "@/lib/types";
import { signed, tone } from "./shared";

const PHASES = ["A1", "A2", "A3", "B1", "B2", "B3"];
const FILL = ["bg-up/40", "bg-up/70", "bg-up", "bg-down/40", "bg-down/70", "bg-down"];
const pct = (v: number) => `${Math.round(v * 100)}%`;

function Meter({ label, text, value, up }: { label: string; text: string; value: number; up: boolean }) {
  return (
    <div className="mt-2">
      <p className="flex justify-between gap-2 text-xs">
        <span>{label}</span>
        <b className="num shrink-0">{text}</b>
      </p>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-soft" role="img" aria-label={`${label} ${text}`}>
        <div className={`h-full rounded-full ${up ? "bg-up" : "bg-down"}`} style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} />
      </div>
    </div>
  );
}

/** 지금 단계가 앞뒤 단계에 얼마나 가까운지: 단계를 정하는 숫자가 기준선까지 얼마나 왔는가 (STRATEGY.md 13장) */
export function Nearness({ g, forecast, phase }: { g: Gauge; forecast?: Forecast; phase: string }) {
  const side = g.up ? "A" : "B";
  const here = `${side}${g.stage}`;
  const other = g.up ? "B1(하락 초입)" : "A1(상승 초입)";
  const against = Math.max(0, g.up ? -g.side : g.side);
  const probs = forecast?.odds[0]?.probs;
  const top = probs?.map((p, i) => [p, i] as const).filter(([p]) => p >= 0.005).sort((a, b) => b[0] - a[0]);
  return (
    <div className="mt-2 border-t border-line pt-2">
      <h4 className="text-xs font-semibold text-muted">지금 단계에 얼마나 가까운가 (지난주까지)</h4>
      <p className="mt-1 text-sm">
        계산 단계 <b>{here}</b> ·{" "}
        {g.now < g.stage ? <>거래량만 보면 <b>이전 {side}{g.now} 모습</b></> : g.now > g.stage ? <>거래량만 보면 <b>다음 {side}{g.now} 모습</b></> : <>거래량도 {here} 모습</>}
      </p>
      {phase !== here && <p className="mt-1 text-xs leading-5 text-muted">위의 {phase}는 AI 판단이고, 아래 막대와 확률은 수학 계산({here}) 기준입니다.</p>}
      {g.stage === 1 && <Meter label={`다음 ${side}2 까지: 거래량 늘어난 주`} text={`${g.busy} / ${g.need.busy}주`} value={g.busy / g.need.busy} up={g.up} />}
      {g.stage === 2 && <Meter label={`다음 ${side}3 까지: 4주 평균 거래량`} text={`평소의 ${g.vol.toFixed(1)}배 / ${g.need.vol}배`} value={g.vol / g.need.vol} up={g.up} />}
      <Meter label={`${other}로 꺾이기까지: 20주 평균 ${g.up ? "아래" : "위"}에 있은 주`} text={`${Math.min(against, g.need.weeks)} / ${g.need.weeks}주`} value={against / g.need.weeks} up={!g.up} />
      <p className="num mt-1 text-xs text-muted">지금 주가는 20주 평균보다 {signed(g.gap, 1)}</p>
      {!!top?.length && (
        <>
          <p className="mt-2 text-xs">4주 뒤 확률 (비슷했던 과거의 비율)</p>
          <div className="mt-1 flex h-3 overflow-hidden rounded-full bg-soft" aria-hidden>
            {probs!.map((p, i) => <div key={i} className={FILL[i]} style={{ width: `${p * 100}%` }} />)}
          </div>
          <p className="num mt-1 text-xs">
            {top.slice(0, 3).map(([p, i]) => (
              <span key={i} className="mr-3 inline-flex items-center gap-1">
                <i className={`inline-block size-2 rounded-full ${FILL[i]}`} />
                <b>{PHASES[i]}</b> {pct(p)}
              </span>
            ))}
          </p>
          <p className="mt-1 text-xs leading-5 text-muted">확률일 뿐이며, “지금 그대로”라고만 말하는 것보다 아직 더 잘 맞히지는 못합니다.</p>
        </>
      )}
    </div>
  );
}

const one = (v: number) => Math.round(v * 10) / 10 + 0; // -0.0% 를 0 으로
function Cell({ v }: { v?: number | null }) {
  return <td className="py-1 pl-1">{v == null ? "-" : <span className={tone(one(v))}>{signed(one(v), 1)}</span>}</td>;
}
function Head({ names }: { names: string[] }) {
  return (
    <thead className="text-muted">
      <tr>{names.map((n, i) => <th key={n} scope="col" className={`font-medium ${i ? "" : "text-left"}`}>{n}</th>)}</tr>
    </thead>
  );
}

const EARNINGS = [["all", "모든 발표"], ["grow", "1년 전보다 증가 예상"], ["shrink", "1년 전보다 감소 예상"], ["beat", "예상보다 좋음"], ["miss", "예상보다 나쁨"]] as const;
const FED = [["cut", "미국 금리 인하"], ["hike", "미국 금리 인상"]] as const;

/** 이 종목이 실적·금리·큰 사건 때 어떻게 움직였나 */
export function Reactions({ r, agent }: { r?: Reaction; agent?: Agent }) {
  const rows = (groups: Reaction["earnings"] | undefined, names: readonly (readonly [string, string])[]) =>
    names.flatMap(([key, label]) => {
      const g = groups?.[key];
      return g?.n ? [{ label: `${label} ${g.n}번`, v: [0, 1, 3].map((i) => g.sum[i] / g.n) }] : [];
    });
  const past = [...rows(r?.earnings, EARNINGS), ...rows(r?.fed, FED)];
  const shocks = r?.shocks ?? [];
  const now = [...(agent?.events ?? [])].filter((e) => e.date).sort((a, b) => b.date!.localeCompare(a.date!)).slice(0, 8);
  if (!past.length && !shocks.length && !now.length) return null;
  return (
    <details className="mt-2 border-t border-line pt-2">
      <summary className="press cursor-pointer py-1 text-sm font-semibold">이 종목은 실적·금리·큰 사건 때 어땠나 <span aria-hidden className="text-muted">▾</span></summary>
      {!!past.length && (
        <>
          <p className="mt-2 text-xs text-muted">지난 발표·결정 뒤, 시장보다 더 움직인 평균</p>
          <table className="num mt-1 w-full text-right text-xs">
            <Head names={["언제", "당일", "5일", "20일"]} />
            <tbody>
              {past.map((x) => (
                <tr key={x.label} className="border-t border-ink/10">
                  <th className="py-1 text-left font-medium">{x.label}</th>
                  {x.v.map((v, i) => <Cell key={i} v={v} />)}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {!!shocks.length && (
        <>
          <p className="mt-3 text-xs text-muted">전쟁·정책·돌발 사건 뒤 주가 (작은 글씨는 같은 동안의 시장)</p>
          <table className="num mt-1 w-full text-right text-xs">
            <Head names={["사건", "당일", "5일", "20일"]} />
            <tbody>
              {shocks.map((s) => (
                <tr key={s.date} className="border-t border-ink/10">
                  <th className="py-1 text-left font-medium">
                    {s.label}
                    <span className="block font-normal text-muted">{s.date.slice(0, 4)}.{md(s.date)} {s.kind}</span>
                  </th>
                  {s.stock.map((v, i) => (
                    <td key={i} className="py-1 pl-1">
                      <span className={tone(one(v))}>{signed(one(v), 1)}</span>
                      <span className="block text-muted">{signed(one(s.market[i]), 1)}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {!!now.length && (
        <>
          <p className="mt-3 text-xs text-muted">지금부터 적는 기록 (시장보다). 첫 뉴스는 처음 기사가 뜬 날의 움직임</p>
          <table className="num mt-1 w-full text-right text-xs">
            <Head names={["일정", "첫 뉴스", "당일", "5일", "20일"]} />
            <tbody>
              {now.map((e) => (
                <tr key={`${e.kind}${e.date}${e.label}`} className="border-t border-ink/10">
                  <th className="py-1 text-left font-medium">
                    {md(e.date!)} {e.kind === "earnings" ? `실적 ${e.label}` : e.label}
                    {e.result && <span className="block font-normal text-muted">{e.result}</span>}
                  </th>
                  <Cell v={e.n1} />
                  <Cell v={e.day} />
                  <Cell v={e.d5} />
                  <Cell v={e.d20} />
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <p className="mt-2 text-xs leading-5 text-muted">횟수가 적어 참고만 합니다. 같은 일이 와도 똑같이 움직이지는 않습니다.</p>
    </details>
  );
}
