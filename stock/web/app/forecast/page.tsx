import Link from "next/link";
import type { ReactNode } from "react";
import { db } from "@/lib/db";
import { mine as myStocks } from "@/lib/mine";
import SlidePage from "../SlidePage";
import Compare from "./Compare";
import { md } from "@/lib/insight";
import { SCORE_WEEKS, type Agents, type Learned } from "@/lib/learn";
import { DAYS, merge, type Groups, type Reaction } from "@/lib/reaction";
import { ChevronLeft } from "../icons";

export const dynamic = "force-dynamic";

const pct = (v: number) => `${Math.round(v * 100)}%`;
const sign = (v: number) => `${v > 0 ? "+" : ""}${v.toFixed(1)}%`;
const tone = (v: number) => (v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted");
const iso = (w: string) => `${w.slice(0, 4)}-${w.slice(4, 6)}-${w.slice(6, 8)}`;
const day = (w: string) => `${w.slice(0, 4)}.${Number(w.slice(4, 6))}.${Number(w.slice(6, 8))}`;

/** 제목이 곧 결론이다. 설명과 표는 펼쳐야 보인다 */
function Card({ title, result, desc, children }: { title: string; result?: string; desc: string; children: ReactNode }) {
  return (
    <details className="panel mt-2 overflow-hidden">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
        <span>
          <span className="block text-xs text-muted">{title}</span>
          <span className="num block text-sm font-bold">{result ?? "아직 기록 없음"}</span>
        </span>
        <span className="shrink-0 text-xs text-muted">보기</span>
      </summary>
      <div className="px-4 pb-4">
        <p className="text-xs leading-5 text-muted">{desc}</p>
        {children}
      </div>
    </details>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <table className="num mt-3 w-full text-right text-xs">
      <thead className="text-muted">
        <tr>{head.map((h, i) => <th key={h} scope="col" className={`py-1.5 pl-1 font-medium ${i ? "" : "text-left"}`}>{h}</th>)}</tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-t border-ink/10">
            {r.map((v, j) => (j ? <td key={j} className="py-2 pl-1">{v}</td> : <th key={j} scope="row" className="py-2 text-left font-semibold">{v}</th>))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** 며칠 동안 시장보다 얼마나 움직였나. 아래 작은 숫자는 시장보다 더 오른 비율 */
function Moves({ groups, names }: { groups: Groups; names: [string, string][] }) {
  const rows = names.flatMap(([key, label]) => {
    const g = groups[key];
    if (!g?.n) return [];
    return [[
      <span key="n">{label}<span className="block font-normal text-muted">{g.n}번</span></span>,
      ...DAYS.map((d, i) => (
        <span key={d}>
          <b className={tone(g.sum[i] / g.n)}>{sign(g.sum[i] / g.n)}</b>
          <span className="block text-muted">{pct(g.up[i] / g.n)}</span>
        </span>
      )),
    ]];
  });
  return rows.length ? <Table head={["", ...DAYS.map((d) => (d === 1 ? "당일" : `${d}일`))]} rows={rows} /> : <p className="mt-3 text-sm text-muted">아직 읽는 중입니다. 분석할 때마다 몇 종목씩 채워집니다.</p>;
}

export default async function ForecastPage() {
  const [learned, react, weeks, agents] = await Promise.all([db.get<Learned>("learn"), db.get<Record<string, Reaction>>("react"), db.get<string[]>("pred_weeks"), db.get<Agents>("agents")]);
  const stocks = await myStocks(learned);
  const liked = new Set(stocks.map((x) => x.symbol));
  const mine = Object.entries(agents ?? {}).filter(([s, a]) => liked.has(s) && a.active && a.profile).sort(([, a], [, b]) => a.profile!.mid.localeCompare(b.profile!.mid));
  const outcomes = Object.values(agents ?? {}).flatMap((a) => a.log.map((o) => ({ ...o, name: a.name }))).sort((a, b) => b.actual.localeCompare(a.actual));
  const tracked = Object.values(agents ?? {}).flatMap((a) => a.events.map((e) => ({ ...e, name: a.name }))).filter((e) => e.date).sort((a, b) => b.date!.localeCompare(a.date!));
  const move = (v?: number) => (v == null ? "-" : <span className={tone(v)}>{sign(v)}</span>);
  const all = Object.values(react ?? {});
  const earnings = merge(all.map((r) => r.earnings));
  const fed = merge(all.map((r) => r.fed));
  const live = learned?.live;
  // 접힌 제목에 쓰는 값: 4주 채점 [건수, 맞은 수], 가장 가까운 예상 변화
  const graded = Object.values(learned?.score ?? {}).reduce((t, row) => [t[0] + row[0][0], t[1] + row[0][1]], [0, 0]);
  const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const soon = mine.map(([, a]) => a).find((a) => a.profile!.mid >= today);
  const first = weeks?.[0];
  // 첫 채점: 기록한 주에서 4주 뒤의 주가 끝난 다음
  const firstGrade = first ? new Date(Date.UTC(Number(first.slice(0, 4)), Number(first.slice(4, 6)) - 1, Number(first.slice(6, 8)) + 35)).toISOString().slice(0, 10) : null;

  return (
    <SlidePage>
    <main className="mx-auto max-w-2xl px-4 pb-10 pt-[max(1rem,env(safe-area-inset-top))]">
      <div className="flex items-center gap-2">
        <Link href="/settings" transitionTypes={["nav-back"]} aria-label="설정으로" className="press grid size-11 place-items-center rounded-full bg-card"><ChevronLeft /></Link>
        <h1 className="text-2xl font-extrabold">예측과 실제</h1>
      </div>
      <Compare stocks={stocks} />
      <h2 className="mt-7 text-sm font-bold text-muted">더 보기</h2>

      {!learned ? (
        <p className="panel mt-3 p-4 text-sm">아직 계산 전입니다. 다음 분석이 끝나면 나타납니다.</p>
      ) : (
        <>
          <Card title="과거 채점" result={learned.scores[0] && `4주 뒤 단계 ${pct(learned.scores[0].hit)} 맞음 · 그대로 ${pct(learned.scores[0].same)}`} desc={`${day(learned.from)}부터의 기록을 해마다, 그 전 자료만 보고 예측해 채점했습니다. '그대로'는 아무 계산 없이 "지금 단계가 이어진다"고만 말했을 때입니다. 이보다 높아야 예측에 뜻이 있습니다.`}>
            <Table
              head={["언제", "예측", "그대로", "오를지", "늘 오른다"]}
              rows={learned.scores.map((s) => [`${s.h}주 뒤`, <b key="h">{pct(s.hit)}</b>, pct(s.same), <b key="u">{pct(s.upHit)}</b>, pct(s.upBase)])}
            />
            <p className="num mt-2 text-xs leading-5 text-muted">채점 {learned.scores[0]?.n.toLocaleString("ko-KR")}건 안팎. 종목 자신의 기록을 전체 평균과 섞는 세기는 오차가 가장 작은 값({learned.weight})으로 매주 다시 고릅니다.</p>
          </Card>

          <Card title="지금부터 적는 예측" result={`${weeks?.length ?? 0}주 기록${!live?.scores[0]?.n && firstGrade ? ` · 첫 채점 ${md(firstGrade)} 무렵` : ""}`} desc="매주 그때의 단계와 4·13·26주 뒤 예측을 적어 두고 고치지 않습니다. 과거 채점이 앞으로도 맞는지는 이 기록만 알려줍니다.">
            <p className="num mt-3 text-sm">기록 {weeks?.length ?? 0}주{first && ` (${day(first)}부터)`}{firstGrade && !live?.scores[0]?.n && ` · 첫 채점 ${md(firstGrade)} 무렵`}</p>
            {!!live?.scores[0]?.n && (
              <Table
                head={["언제", "예측", "그대로", "오를지", "건수"]}
                rows={live.scores.filter((s) => s.n).map((s) => [`${s.h}주 뒤`, pct(s.hit / s.n), pct(s.same / s.n), pct(s.upHit / s.n), s.n])}
              />
            )}
            {live?.aiOdds?.map((a) => !!a.n && <p key={a.h} className="num mt-1 text-sm">AI 의 {a.h}주 뒤 단계 예측 {a.n}건 중 <b>{a.hit}건</b> 맞음</p>)}
            {!!live?.calls.n && <p className="num mt-2 text-sm">매수·매도타이밍 뒤 4주 방향이 맞은 비율 <b>{pct(live.calls.hit / live.calls.n)}</b> ({live.calls.n}건)</p>}
            {!!live?.split.n && <p className="num mt-1 text-sm">수학과 AI 가 갈린 {live.split.n}건: AI 가 맞음 {live.split.ai}, 수학이 맞음 {live.split.math}</p>}
          </Card>

          <Card title="앱이 낸 매수·매도 신호" result={graded[0] ? `4주 뒤 ${graded[0]}건 중 ${graded[1]}건 맞음` : "첫 채점은 신호를 낸 4주 뒤"} desc="지금부터 앱이 낸 매수·매도타이밍을 모두 적고 4·13·26주 뒤에 채점합니다. 매수는 전체 종목 평균보다 더 올랐으면, 매도는 덜 올랐으면 맞은 것입니다. 작은 숫자는 평균과의 차이입니다. 규칙은 스스로 바뀌지 않고, 한 종류가 30건 넘게 채점되면 그때 함께 검토합니다.">
            {Object.keys(learned.score ?? {}).length ? (
              <Table
                head={["신호", ...SCORE_WEEKS.map((h) => `${h}주 뒤`)]}
                rows={Object.entries(learned.score!)
                  .sort(([a], [b]) => a.localeCompare(b))
                  .map(([name, row]) => [
                    name,
                    ...row.map(([n, hit, sum], k) =>
                      n ? (
                        <span key={k}>
                          <b>{hit}/{n}</b>
                          <span className="block text-muted">{sign(sum / n)}</span>
                        </span>
                      ) : (
                        "-"
                      ),
                    ),
                  ])}
              />
            ) : (
              <p className="mt-3 text-sm text-muted">아직 새로 낸 신호가 없습니다. 타이밍이 바뀌면 적히고, 첫 채점은 그 4주 뒤입니다.</p>
            )}
          </Card>

          <Card title="내 종목의 다음 변화" result={soon && `가장 가까운 것: ${soon.name} ${md(iso(soon.profile!.mid))} 무렵`} desc={`종목마다 그 종목의 기록을 전체 기록과 섞어 추측합니다. 날짜는 그 주의 월요일이고, 괄호는 절반이 들어가는 범위입니다.${learned.tuning ? ` 과거 ${learned.tuning.n.toLocaleString("ko-KR")}구간 채점에서 기간 오차는 평균 ${learned.tuning.error.toFixed(1)}주(전체 기록만 쓰면 ${learned.tuning.pooled.toFixed(1)}주), 범위 안에 든 비율은 ${pct(learned.tuning.inside)}였습니다.` : ""}`}>
            <Table
              head={["종목", "지금", "다음", "바뀔 때"]}
              rows={mine.map(([, a]) => {
                const p = a.profile!;
                return [
                  a.name,
                  `${p.phase} ${p.age}주`,
                  p.next[0] ? `${p.next[0].state} ${pct(p.next[0].p)}` : "-",
                  <span key="w">{md(iso(p.mid))}<span className="block text-muted">{md(iso(p.from))}~{md(iso(p.to))}</span></span>,
                ];
              })}
            />
          </Card>

          <Card title="추측한 날의 결과" result={outcomes.length ? `${outcomes.length}건` : undefined} desc="단계가 바뀔 때마다 처음 추측한 기간과 견줍니다. 지금부터 쌓입니다.">
            {outcomes.length ? (
              <Table head={["종목", "추측", "실제", "결과"]} rows={outcomes.slice(0, 30).map((o) => [o.name, `${o.phase}→${o.next} ${md(iso(o.mid))}`, `${o.became} ${md(iso(o.actual))}`, <span key="r">{o.result}{!!o.reasons.length && <span className="block text-muted">{o.reasons[0]}</span>}</span>])} />
            ) : (
              <p className="mt-3 text-sm text-muted">아직 바뀐 단계가 없습니다. 주가 끝날 때마다 확인합니다.</p>
            )}
          </Card>

          <Card title="신호대로 했다면 (과거)" result={`연 ${sign(learned.paper.follow)} · 그냥 보유 ${sign(learned.paper.hold)}`} desc={`과거에 매수타이밍에 사서 매도타이밍에 팔았다면과, 그냥 들고 있었다면의 비교입니다(${learned.paper.stocks}종목의 가운데 값, 수학 단계, 세금·수수료 제외).`}>
            <Table
              head={["", "연평균", "가장 크게 내려간 폭"]}
              rows={[
                ["신호대로", <b key="f" className={tone(learned.paper.follow)}>{sign(learned.paper.follow)}</b>, `-${Math.round(learned.paper.followDrop)}%`],
                ["그냥 보유", <b key="h" className={tone(learned.paper.hold)}>{sign(learned.paper.hold)}</b>, `-${Math.round(learned.paper.holdDrop)}%`],
              ]}
            />
            <p className="num mt-2 text-xs text-muted">신호가 그냥 보유보다 나았던 종목: {learned.paper.stocks}개 중 {learned.paper.better}개</p>
          </Card>
        </>
      )}

      <Card title="실적발표 뒤 주가" result={earnings.all?.n ? `5일 뒤 시장보다 평균 ${sign(earnings.all.sum[2] / earnings.all.n)}` : undefined} desc={`발표 전날 종가에서, 시장 지수의 움직임을 뺀 평균입니다(${all.filter((r) => r.earnings.all).length}종목). 아래 작은 숫자는 시장보다 더 오른 비율입니다. '예상보다 좋음'은 발표 뒤에야 알 수 있고, '1년 전보다 증가 예상'은 발표 전에 알 수 있습니다.`}>
        <Moves groups={earnings} names={[["all", "모든 발표"], ["beat", "예상보다 좋음"], ["miss", "예상보다 나쁨"], ["grow", "증가 예상"], ["shrink", "감소 예상"]]} />
      </Card>

      <Card title="미국 금리 변경 뒤 주가" result={fed.cut?.n && fed.hike?.n ? `5일 뒤 시장보다 인하 ${sign(fed.cut.sum[2] / fed.cut.n)} · 인상 ${sign(fed.hike.sum[2] / fed.hike.n)}` : undefined} desc="2008년 이후 연준이 기준금리를 바꾼 날입니다. 횟수가 적고 같은 날을 여러 종목이 함께 겪어, 확실한 규칙으로 보기는 어렵습니다.">
        <Moves groups={fed} names={[["cut", "금리 인하"], ["hike", "금리 인상"]]} />
      </Card>

      <Card title="실적·금리·사건 뒤 기록" result={tracked.length ? `${tracked.length}건` : undefined} desc="지금부터 쌓습니다. 실적발표·금리 결정·전쟁·정책 뉴스가 처음 뜬 날(첫 뉴스), 그날부터 일정 전날까지(전), 그날(당일), 5·20거래일 뒤를 시장보다 얼마나 움직였는지로 적습니다.">
        {tracked.length ? (
          <Table
            head={["종목·일정", "첫 뉴스", "전", "당일", "5일", "20일"]}
            rows={tracked.slice(0, 60).map((e) => [
              <span key="n">{e.name}<span className="block font-normal text-muted">{md(e.date!)} {e.kind === "earnings" ? `실적 ${e.label}` : e.label}{e.result && ` · ${e.result}`}</span></span>,
              move(e.n1),
              move(e.before),
              move(e.day),
              move(e.d5),
              move(e.d20),
            ])}
          />
        ) : (
          <p className="mt-3 text-sm text-muted">아직 기록이 없습니다. 분석할 때마다 채워집니다.</p>
        )}
      </Card>

      <p className="mt-4 text-xs leading-5 text-muted">
        과거 값은 실제보다 좋게 나옵니다. 지금까지 살아남아 내가 고른 종목들이고, 단계 기준도 비슷한 과거로 정했기 때문입니다.
        {learned && ` 마지막 계산 ${new Date(learned.at).toLocaleDateString("ko-KR", { timeZone: "Asia/Seoul" })}`}
      </p>
    </main>
    </SlidePage>
  );
}
