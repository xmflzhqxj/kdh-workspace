"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { MarketEvent, Position, Snapshot, Turnaround, Watch } from "@/lib/types";
import type { Pending, Quote } from "@/lib/kb";
import { eventKey } from "@/lib/events";
import { openNow } from "@/lib/clock";
import { kindOf } from "@/lib/universe";
import { daysUntil, listed, md, outlook } from "@/lib/insight";
import Chat from "./Chat";
import { RotateCw, Settings as Gear, Spinner } from "./icons";
import LoadBar, { recordMs } from "./LoadBar";
import { action, List, order, type View } from "./Row";
import { Live, money, Outlook, registerFace, send, signed, subscribePush, Timing, tone, usePush, useTask, when } from "./shared";
import { appReady, markSeen } from "./Splash";
import Tabs from "./Tabs";
import { SECTIONS } from "@/lib/sections";

interface Props {
  account: { positions: Position[]; live: string | null; error?: string };
  snapshot: Snapshot | null;
  watch: Watch[];
  top: Watch[];
  expiry: { date: string; days: number };
  passkeyCount: number;
}

/** 잔고·현재가를 다시 읽는 간격. KB 는 호출 한도를 알려주지 않아 너무 잦지 않게 둔다 */
const LIVE_MS = 15000;
const IDLE_MS = 60000; // 보유 종목의 장이 모두 닫혀 있을 때

/** 같은 회사의 다른 주식은 Top 10 에 있으면 관심에서 숨긴다 */
const TWINS: Record<string, string> = { GOOG: "GOOGL", GOOGL: "GOOG" };
const NATION = { KR: "한국", US: "미국", JP: "일본", OTHER: "해외" } as const;
const day = (iso: string) => {
  const d = new Date(Date.parse(iso) + 9 * 3600e3);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
};

/** 핵심 일정: 보유·관심 종목의 실적발표 (45일 안) */
function Schedules({ views, onPick }: { views: View[]; onPick: (v: View) => void }) {
  const list = views
    .map((v) => ({ v, left: v.schedule ? daysUntil(v.schedule.date) : -1 }))
    .filter((x) => x.left >= 0 && x.left <= 120)
    .sort((a, b) => a.left - b.left || Number(b.v.qty > 0) - Number(a.v.qty > 0));
  if (!list.length) return null;
  const count = (side: number) => list.filter((x) => outlook(x.v.schedule!.growth).side === side).length;
  return (
    <details className="panel mt-3 overflow-hidden">
      <summary className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 text-sm">
        <b className="shrink-0">다가오는 실적발표 <span className="num text-muted">{list.length}</span></b>
        <span className="num min-w-0 truncate text-xs font-semibold">
          <span className="text-up">긍정 {count(1)}</span>
          <span className="ml-2 text-down">부정 {count(-1)}</span>
        </span>
      </summary>
      <ul className="divide-y divide-line px-4 pb-2">
        {list.map(({ v, left }) => (
          <li key={v.symbol}>
            <button type="button" className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg text-left text-sm" onClick={() => onPick(v)}>
              <span className="min-w-0 py-1.5">
                <span className="block truncate">{v.name}{v.qty > 0 && <span className="ml-1.5 text-xs text-muted">보유</span>}</span>
                <Outlook growth={v.schedule!.growth} detail />
              </span>
              <span className="num shrink-0 text-right text-xs text-muted"><b className="text-ink">{md(v.schedule!.date)}</b> {left === 0 ? "오늘" : `${left}일 뒤`}{v.schedule!.estimate ? " · 예정" : ""}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** [E-TURN] 앞으로 뜰 분야의 적자 회사 중 매출이 늘거나 영업 현금이 들어오는 곳 */
function Turnarounds({ list }: { list: Turnaround[] }) {
  if (!list.length) return null;
  const sectors = [...new Set(list.map((t) => t.sector))];
  const pct = (v: number) => `${v > 0 ? "+" : ""}${Math.round(v * 100)}%`;
  return (
    <details className="panel mt-3 overflow-hidden">
      <summary className="min-h-12 px-4 py-3.5 text-sm font-semibold">턴어라운드 후보 <span className="num text-muted">{list.length}</span></summary>
      <div className="space-y-3 px-4 pb-4">
        <p className="text-xs leading-5 text-muted">지금 적자지만 매출이 늘거나 영업에서 현금이 들어오는 회사입니다. 파산 위험이 있으니 조금만 넣습니다. 추천이 아니라 살펴볼 목록입니다.</p>
        {sectors.map((s) => (
          <div key={s}>
            <h3 className="text-sm font-bold">{s}</h3>
            <ul className="divide-y divide-line">
              {list.filter((t) => t.sector === s).map((t) => (
                <li key={t.symbol} className="py-2 text-sm">
                  <b>{t.name}</b> <span className="num text-xs text-muted">{t.symbol}</span>
                  <span className="num block text-xs leading-5 text-muted">
                    순이익률 {pct(t.margin)}
                    {t.revenue != null && ` · 매출 ${pct(t.revenue)}`}
                    {t.cashflow != null && ` · 영업현금 ${t.cashflow > 0 ? "들어옴" : "나감"}`}
                    {t.debt != null && ` · 부채비율 ${Math.round(t.debt)}%${t.debt > 200 ? " (높음)" : ""}`}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}

/** 접수는 됐지만 아직 체결되지 않은 주문. 소수점 주문은 미국장이 열려야 체결돼서 그 전에는 잔고에 없다 */
function PendingOrders({ list }: { list: Pending[] }) {
  if (!list.length) return null;
  const time = (t: string) => (t.length >= 4 ? `${t.slice(0, 2)}:${t.slice(2, 4)}` : "");
  return (
    <section className="panel mt-3 px-4 py-3" aria-labelledby="pending">
      <h2 id="pending" className="text-sm font-bold">체결 대기 주문 <span className="num text-muted">{list.length}</span></h2>
      <ul className="mt-1 divide-y divide-line">
        {list.map((o, i) => (
          <li key={`${o.symbol}-${o.at}-${i}`} className="flex items-baseline justify-between gap-3 py-2 text-sm">
            <span className="min-w-0 truncate"><b>{o.name}</b> <span className={o.side === "매수" ? "text-up" : "text-down"}>{o.side}</span></span>
            <span className="num shrink-0 text-xs text-muted">{o.qty.toLocaleString("ko-KR", { maximumFractionDigits: 6 })}주{o.price ? ` · ${money(o.price, "US")}` : ""}{time(o.at) && ` · ${time(o.at)} 접수`}</span>
          </li>
        ))}
      </ul>
      <p className="mt-1 text-xs leading-5 text-muted">체결되면 내 주식에 나타납니다. 미국 주식은 미국장이 열려야 체결됩니다.</p>
    </section>
  );
}

/** 아직 Face ID 를 하나도 등록하지 않았으면 여기서 바로 켤 수 있게 한다 */
function FaceCard({ onDone }: { onDone: () => void }) {
  const { message, busy, run } = useTask();
  const [able, setAble] = useState(false);
  useEffect(() => setAble(!!window.PublicKeyCredential), []);
  if (!able) return null;
  return (
    <section className="panel mt-3 px-4 py-2.5" aria-label="Face ID 켜기">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">Face ID로 들어가기</p>
        <button className="btn flex shrink-0 items-center gap-2 !bg-primary text-white" disabled={busy} onClick={() => run(async () => { const r = await registerFace(); onDone(); return r; })}>{busy && <Spinner />}Face ID 켜기</button>
      </div>
      {message && <p role="status" className="mt-2 text-sm text-muted">{message}</p>}
    </section>
  );
}

/** 이 기기가 알림을 안 받고 있을 때만 보인다 */
function PushCard() {
  const on = usePush();
  const { message, busy, run } = useTask();
  if (on !== false) return null;
  return (
    <section className="panel mt-3 px-4 py-2.5" aria-label="알림 켜기">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-semibold">알림이 꺼져 있습니다</p>
        <button className="btn flex shrink-0 items-center gap-2 !bg-primary text-white" disabled={busy} onClick={() => run(subscribePush)}>{busy && <Spinner />}알림 받기</button>
      </div>
      {message && <p role="status" className="mt-2 text-sm text-muted">{message}</p>}
    </section>
  );
}

function AddWatch({ onDone }: { onDone: () => void }) {
  const { message, busy, run } = useTask();
  return (
    <form
      className="grid grid-cols-2 gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        run(async () => {
          await send("/api/watch", Object.fromEntries(new FormData(form)));
          form.reset();
          onDone();
          return "추가했습니다. 위의 새로고침을 누르면 타이밍이 나옵니다.";
        });
      }}
    >
      <label className="text-xs text-muted">종목 코드<input name="symbol" className="field mt-1" placeholder="005930, NVDA, 6506" autoCapitalize="characters" required /></label>
      <label className="text-xs text-muted">이름 (해외는 적어 주세요)<input name="name" className="field mt-1" /></label>
      <button className="btn col-span-2 flex items-center justify-center gap-2 !bg-primary text-white" disabled={busy}>{busy && <Spinner />}{busy ? "확인 중" : "관심 종목 추가"}</button>
      <p role="status" className="col-span-2 text-sm text-muted">{message}</p>
    </form>
  );
}

/** 화면을 옮기는 동안에만 도는 아이콘 */
function GearIcon() {
  return useLinkStatus().pending ? <Spinner /> : <Gear />;
}

/** 세계 이슈를 사실만 한 문장씩 */
function WorldIssues({ events, onRemove }: { events: MarketEvent[]; onRemove: (key: string, text: string) => void }) {
  const lines: { key: string; text: string; link?: string; removable?: boolean }[] = events.filter((e) => listed(e)).map((e) => {
    const abroad = e.country === "OTHER";
    const nation = abroad ? (e.place ?? "해외") : NATION[e.country];
    const sell = abroad ? "" : `. ${nation} 주식은 매도타이밍입니다`;
    const text =
      e.type === "major"
        ? e.war
          ? `${nation} 전쟁이 이어지고 있습니다${sell}`
          : e.strike
            ? `미국이 ${nation} 지역을 군사 공격했습니다`
            : `${nation}에 중대한 변수가 생겼습니다${sell}`
        : e.type === "cut"
          ? `${nation}이 금리를 내려 ${e.country === "US" ? "미국·한국" : nation} 주식은 매수타이밍입니다`
          : `${nation}이 금리를 올려 주식에는 부담입니다`;
    return { key: eventKey(e), text: `${text} · ${day(e.since)}부터`, link: e.link, removable: true };
  });
  return (
    <details className="panel mt-3 overflow-hidden">
      <summary className="flex min-h-12 items-center justify-between gap-3 px-4 py-3 text-sm">
        <b>세계 이슈 <span className="num text-muted">{lines.length}</span></b>
        <span className="min-w-0 truncate text-xs text-muted">{lines.length === 0 ? "지금은 없습니다" : "금리·전쟁·정책"}</span>
      </summary>
      {lines.length === 0 ? (
        <p className="px-4 pb-3 text-sm leading-6 text-muted">지금은 알려드릴 세계 이슈가 없습니다.</p>
      ) : (
        <ul className="list-disc space-y-1 pb-3 pl-9 pr-4 text-sm leading-6">
          {lines.map((l) => (
            <li key={l.key}>
              {l.link ? <a href={l.link} target="_blank" rel="noreferrer" className="press rounded">{l.text}</a> : l.text}
              {l.removable && <button type="button" className="ml-1 min-h-11 rounded-lg px-2 text-xs font-semibold text-muted underline" onClick={() => onRemove(l.key, l.text)}>지우기</button>}
            </li>
          ))}
        </ul>
      )}
    </details>
  );
}

/** 한 묶음(탭)의 요약 줄: 보유한 것은 평가금액·비중·손익, 보유하지 않은 것은 오늘 평균 등락 */
interface Part { name: string; tab: number; count: number; buy: number; sell: number; held: boolean; value: number; cost: number; avgDay: number | null }

/** 내 주식 평가금액과 묶음별 가치. 막대는 보유 묶음의 비중이고, 줄을 누르면 그 탭으로 간다 */
function Portfolio({ parts, value, cost, today, hasOwned, onPick }: { parts: Part[]; value: number; cost: number; today: number; hasOwned: boolean; onPick: (tab: number) => void }) {
  const held = parts.filter((p) => p.held);
  const shade = ["bg-ink", "bg-past"];
  const num = (v: number) => Math.round(v).toLocaleString("ko-KR");
  const gain = value - cost;
  return (
    <section className="panel mt-4 p-4" aria-label="내 주식 평가금액">
      <p className="text-xs text-muted">내 주식 평가금액</p>
      <p className="num mt-1 text-[2rem] font-bold leading-tight tracking-tight">
        {hasOwned ? <Live>{num(value)}</Live> : "-"}
        {hasOwned && <span className="ml-1 text-base font-semibold text-muted">원</span>}
      </p>
      <p className="num mt-1 flex min-h-5 flex-wrap gap-x-3 text-sm font-semibold">
        {hasOwned && cost > 0 && <span className={tone(gain)}>평가손익 <Live>{`${gain > 0 ? "+" : ""}${num(gain)}원 (${signed((value / cost - 1) * 100, 1)})`}</Live></span>}
        {hasOwned && <span className={tone(today)}>오늘 <Live>{`${today > 0 ? "+" : ""}${num(today)}원`}</Live></span>}
      </p>
      {value > 0 && (
        <div role="img" aria-label={`보유 비중: ${held.map((p) => `${p.name} ${Math.round((p.value / value) * 100)}%`).join(", ")}`} className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full">
          {held.filter((p) => p.value > 0).map((p) => <span key={p.name} className={shade[p.tab] ?? "bg-past"} style={{ flexGrow: p.value }} />)}
        </div>
      )}
      <ul className="mt-2 divide-y divide-line">
        {parts.map((p) => (
          <li key={p.name}>
            <button type="button" onClick={() => onPick(p.tab)} className="flex min-h-14 w-full items-center gap-3 rounded-lg text-left">
              <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${p.held ? shade[p.tab] : "ring-1 ring-inset ring-past"}`} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[0.9375rem] font-semibold">{p.name}</span>
                <span className="num block truncate text-xs text-muted">
                  {p.count}종목
                  {p.held && value > 0 && p.value > 0 && ` · 비중 ${Math.round((p.value / value) * 100)}%`}
                  {p.sell > 0 && <span className="ml-1.5 font-semibold text-down">매도 {p.sell}</span>}
                  {p.buy > 0 && <span className="ml-1.5 font-semibold text-up">매수 {p.buy}</span>}
                </span>
              </span>
              <span className="num shrink-0 text-right">
                {p.held ? (
                  <>
                    <span className="block text-[0.9375rem] font-semibold">{p.count ? <Live>{`${num(p.value)}원`}</Live> : "-"}</span>
                    {p.cost > 0 && <span className={`block text-xs font-semibold ${tone(p.value - p.cost)}`}><Live>{signed((p.value / p.cost - 1) * 100, 1)}</Live></span>}
                  </>
                ) : (
                  <>
                    <span className="block text-xs text-muted">오늘 평균</span>
                    <span className={`block text-[0.9375rem] font-semibold ${p.avgDay == null ? "text-muted" : tone(p.avgDay)}`}>{p.avgDay == null ? "-" : <Live>{signed(p.avgDay, 1)}</Live>}</span>
                  </>
                )}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function Dashboard({ account: saved, snapshot, watch, top, expiry, passkeyCount }: Props) {
  const router = useRouter();
  const task = useTask();
  const [tab, setTab] = useState(0);
  // 지운 것은 서버 답을 기다리지 않고 바로 감춘다. 실패하면 다시 보인다 (UI_UX.md 16)
  const [gone, setGone] = useState<string[]>([]);
  const hideWhile = async (key: string, work: () => Promise<unknown>) => {
    setGone((g) => [...g, key]);
    try {
      await work();
    } catch (e) {
      setGone((g) => g.filter((x) => x !== key));
      throw e;
    }
  };
  // 서버 목록에서 빠진 관심 종목은 표시를 지운다. 다시 담았을 때 숨어 있으면 안 된다
  useEffect(() => {
    setGone((g) => g.filter((k) => !k.startsWith("watch:") || watch.some((w) => `watch:${w.symbol}` === k)));
  }, [watch]);
  const [group, setGroup] = useState("");
  const reload = useCallback(() => router.refresh(), [router]);

  // 대기 화면은 KB 잔고를 새로 읽을 때까지 기다린다. 저장해 둔 값은 읽는 동안 못 기다리는 경우의 대비일 뿐이다
  const [account, setAccount] = useState<Props["account"]>(saved);
  const [kbFresh, setKbFresh] = useState(false); // 이 화면에서 KB 잔고를 새로 읽었는가
  const [quotes, setQuotes] = useState<Record<string, Quote>>({}); // 화면에 있는 종목의 현재가 (KB 실시간)
  const [pending, setPending] = useState<Pending[]>([]); // 접수됐지만 체결 전인 주문
  // 서버에 알려 줄 종목: 지금 보유로 보이는 것(다 팔렸는지 알아보려고)과 현재가를 읽을 것. 아래에서 매번 채운다
  const sent = useRef<{ held: unknown[]; track: unknown[] }>({ held: [], track: [] });
  const want = useRef<string | null>(null); // 알림에서 열었을 때 펼칠 종목
  const loading = useRef(false);
  /** KB 에서 잔고·체결 전 주문·현재가를 한꺼번에 읽는다 (서버가 동시에 보내 1초 안에 끝난다) */
  const loadPositions = useCallback(async () => {
    if (loading.current) return undefined; // 이미 읽는 중 (실패가 아니다)
    loading.current = true;
    try {
      const r = await send("/api/live", sent.current, "POST", 8000);
      setAccount({ positions: r.positions, live: r.live });
      setQuotes(Object.fromEntries((r.quotes as Quote[]).map((q) => [q.symbol, q])));
      setPending(r.pending);
      setKbFresh(true);
      markSeen();
      if (r.moved) router.refresh(); // 다 판 종목이 관심으로 옮겨졌다
      return r.positions as Position[];
    } catch (e) {
      setAccount((a) => ({ ...a, error: (e as Error).message }));
      return null;
    } finally {
      loading.current = false;
      appReady(); // 읽었든 못 읽었든 결과(또는 못 읽었다는 안내)가 정해졌으니 대기 화면을 걷는다
    }
  }, [router]);

  // 분석 시각이나 빌드가 달라졌는지만 가볍게 묻는다
  const [stale, setStale] = useState("");
  const seen = useRef(snapshot?.scannedAt);
  seen.current = snapshot?.scannedAt;
  const analyzed = useRef(new Set<string>()); // 분석이 끝난 종목
  analyzed.current = new Set(snapshot?.items?.filter((i) => i.signal?.weeks).map((i) => i.symbol));
  const check = useCallback(async () => {
    const json = await fetch("/api/version", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    // 빌드 시각(ISO)이라 글자 비교로 앞뒤를 알 수 있다
    const newer = !!json?.build && json.build > process.env.NEXT_PUBLIC_BUILD!;
    if (newer) setStale(json.build);
    if (json?.scannedAt && seen.current && json.scannedAt > seen.current) router.refresh();
    return newer;
  }, [router]);

  // 새로고침: 새 버전이면 앱을 다시 불러온다. 아니면 잔고를 먼저 바꾸고, 분석은 화면을 쓰는 동안 뒤에서 한다.
  // 이미 기다리고 있는 일(앱을 켜며 읽는 중)이 있거나 분석이 방금 끝났으면 같은 일을 또 하며 막대를 다시 보이지 않는다
  const [refreshing, setRefreshing] = useState(false);
  const [scanning, setScanning] = useState(false); // 분석 막대는 실제로 분석을 돌릴 때만
  const busy = useRef(false);
  const startup = useRef<Promise<unknown> | null>(null); // 앱을 켤 때 하는 읽기·분석
  const lastScan = useRef(0);
  const [scanError, setScanError] = useState("");
  const run = useCallback(async (force: boolean, silent = false) => {
    if (!force && startup.current) {
      setRefreshing(true); // 켜면서 읽는 중이면 새로 시작하지 않고 그 결과를 같이 기다린다
      await startup.current;
      setRefreshing(false);
      return;
    }
    if (busy.current) return;
    busy.current = true;
    setRefreshing(true);
    setScanError("");
    if (await check()) {
      sessionStorage.setItem("scanAfter", "1");
      return location.reload();
    }
    try {
      const age = Date.now() - Math.max(lastScan.current, Date.parse(seen.current ?? "") || 0);
      if (!force && age < 5 * 60e3) {
        await loadPositions(); // 분석이 5분 안에 있었으면 잔고만 새로 읽는다
        router.refresh();
      } else {
        const from = performance.now();
        const positions = loadPositions();
        setScanning(!silent); // 몰래 하는 분석은 막대 없이
        try {
          await send("/api/scan");
          lastScan.current = Date.now();
          recordMs("scan", performance.now() - from);
          router.refresh();
        } catch (e) {
          setScanError((e as Error).message);
        }
        await positions;
      }
    } finally {
      setScanning(false);
      setRefreshing(false);
      busy.current = false;
    }
  }, [check, loadPositions, router]);
  const refresh = useCallback(() => run(false), [run]);

  // 대기 화면은 KB 잔고를 새로 읽은 뒤에 걷는다 (loadPositions 가 걷는다). 새로 산 종목처럼 분석에 없는 것이 있으면 이어서 분석한다
  const [syncing, setSyncing] = useState(true);
  useEffect(() => {
    let first: Promise<unknown>;
    if (sessionStorage.getItem("scanAfter")) {
      sessionStorage.removeItem("scanAfter");
      first = run(true);
    } else first = loadPositions().then((list) => (list?.some((p) => !analyzed.current.has(p.symbol)) ? run(true, !!sessionStorage.getItem("stock_alive")) : undefined));
    startup.current = first.finally(() => {
      startup.current = null;
      setSyncing(false);
    });
  }, [loadPositions, run]);

  // 아래로 끌어서 새로고침 (위의 새로고침 버튼과 같다)
  const [pull, setPull] = useState(0);
  const [released, setReleased] = useState(false); // 당겼다 놓은 직후: 아이콘이 잠깐 머물며 돈 뒤 아래의 진행 막대에 넘긴다
  useEffect(() => {
    let start: { x: number; y: number } | null = null;
    let dist = 0;
    const onStart = (e: TouchEvent) => {
      // 대기 화면 위에서 당긴 것은 무시한다
      start = !(e.target as Element).closest("[data-splash], [data-chat]") && window.scrollY <= 0 && e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
      dist = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const dy = e.touches[0].clientY - start.y;
      // 옆으로 미는 중이면 탭 넘기기에 맡긴다
      dist = dy > 0 && dy > Math.abs(e.touches[0].clientX - start.x) * 1.5 ? Math.min(dy * 0.5, 80) : 0;
      setPull(dist);
    };
    const onEnd = () => {
      if (start && dist >= 56) {
        setReleased(true);
        setTimeout(() => setReleased(false), 700);
        refresh();
      }
      start = null;
      setPull(0);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    window.addEventListener("touchcancel", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
      window.removeEventListener("touchcancel", onEnd);
    };
  }, [refresh]);

  // 화면을 보고 있는 동안 잔고·현재가를 읽고, 새 버전은 1분마다, 그리고 다시 돌아왔을 때 바로.
  // 보유 종목의 장이 열려 있으면 15초, 모두 닫혀 있으면 60초. 읽기가 연달아 실패하면 간격을 두 배씩(최대 2분) 늘린다
  useEffect(() => {
    let last = 0;
    let fails = 0;
    let timer: ReturnType<typeof setTimeout>;
    const read = async () => {
      const r = await loadPositions();
      if (r === null) fails++;
      else if (r) fails = 0;
    };
    const delay = () => {
      const held = sent.current.held as { market: string }[];
      const open = held.some((h) => openNow(h.market, Date.now(), 20));
      return Math.min((open ? LIVE_MS : IDLE_MS) * 2 ** Math.min(fails, 3), 120000);
    };
    const tick = async () => {
      if (document.visibilityState === "visible") {
        await read();
        if (Date.now() - last >= 60000) {
          last = Date.now();
          check();
        }
      }
      timer = setTimeout(tick, delay());
    };
    // 돌아왔을 때는 기다리지 않고 바로 읽고, 다음 읽기 시각도 그때부터 다시 센다
    const back0 = () => {
      if (document.visibilityState !== "visible") return;
      clearTimeout(timer);
      void tick();
    };
    check();
    last = Date.now();
    timer = setTimeout(tick, delay());
    const away = () => document.visibilityState === "hidden" && markSeen();
    // 돌아왔을 때 새로 산 종목이 분석에 없으면 막대 없이 뒤에서 분석한다 (5분에 한 번까지)
    let auto = 0;
    const back = () => {
      if (document.visibilityState !== "visible" || Date.now() - auto < 5 * 60e3) return;
      setTimeout(() => {
        // tick 이 잔고를 읽은 뒤에 본다. 읽은 잔고는 sent 에 있다
        if ((sent.current.held as { symbol: string }[]).some((h) => !analyzed.current.has(h.symbol))) {
          auto = Date.now();
          run(true, true);
        }
      }, 3000);
    };
    document.addEventListener("visibilitychange", back);
    document.addEventListener("visibilitychange", back0);
    document.addEventListener("visibilitychange", away);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back0);
      document.removeEventListener("visibilitychange", away);
      document.removeEventListener("visibilitychange", back);
    };
  }, [check, loadPositions, run]);

  const bySymbol = new Map(snapshot?.items?.map((i) => [i.symbol, i]));
  const merge = (p: Position, extra: { rank?: number; group?: string } = {}): View => {
    const i = bySymbol.get(p.symbol);
    const q = quotes[p.symbol];
    // 분석에 든 현재가·전일 대비는 분석한 때의 값이다. KB 에서 방금 읽은 값이 있으면 그것으로 바꾼다
    const signal = i?.signal?.weeks ? (q ? { ...i.signal, price: q.price, day: q.day } : i.signal) : null;
    return {
      ...p,
      ...extra,
      kind: kindOf(p.name),
      price: p.price ?? q?.price ?? signal?.price ?? null,
      signal,
      call: signal ? i?.call : null,
      trend: p.qty > 0 ? i?.trend : undefined,
      slim: i?.slim,
      news: i?.news,
      newsAt: i?.newsAt,
      newsFailed: i?.newsFailed,
      cautions: i?.cautions,
      schedule: i?.schedule,
      forecast: i?.forecast,
      reaction: i?.reaction,
      agent: i?.agent,
      factors: i?.factors,
      error: i?.error,
    };
  };
  const unowned = (w: Watch, extra: { rank?: number; group?: string } = {}) =>
    merge({ symbol: w.symbol, name: w.name, market: w.market, exch: w.exch, qty: 0, avgPrice: null, price: null, valueKrw: 0, costKrw: 0 }, extra);

  const owned = account.positions.map((p) => merge(p)).sort((a, b) => order(a) - order(b) || b.valueKrw - a.valueKrw);
  const mine = new Set(owned.map((v) => v.symbol));
  const topSymbols = new Set(top.map((w) => w.symbol));
  const topList = top.map((w, i) => {
    const held = owned.find((o) => o.symbol === w.symbol);
    return held ? { ...held, rank: i + 1 } : unowned(w, { rank: i + 1 });
  });
  const rest = watch.filter((w) => !gone.includes(`watch:${w.symbol}`) && !mine.has(w.symbol) && !topSymbols.has(w.symbol) && !topSymbols.has(TWINS[w.symbol])).map((w) => unowned(w, { group: w.group }));
  const watched = [...rest].sort((a, b) => order(a) - order(b));
  const groups = [...new Set(watch.map((w) => w.group ?? "기타"))].filter((g) => watched.some((v) => (v.group ?? "기타") === g));
  const current = groups.includes(group) ? group : groups[0];
  const lists = [
    owned.filter((v) => v.kind === "stock"),
    owned.filter((v) => v.kind === "etf"),
    topList,
    watched,
  ];
  // 현재가는 보유 종목과 지금 보고 있는 탭의 종목만 읽는다 (탭을 옮기면 바로 한 번 읽는다)
  const visible = tab === 3 ? lists[3].filter((v) => (v.group ?? "기타") === current) : lists[tab] ?? [];
  sent.current = {
    held: owned.map((v) => ({ symbol: v.symbol, name: v.name, market: v.market, exch: v.exch })),
    track: [...new Map([...owned, ...visible].map((x) => [x.symbol, { symbol: x.symbol, market: x.market, exch: x.exch }])).values()],
  };
  const count = (list: View[], a: "매수" | "매도") => list.filter((v) => action(v) === a).length;

  const todo = [...owned, ...topList.filter((v) => !mine.has(v.symbol)), ...rest]
    .filter((v) => action(v) === "매도" || action(v) === "매수")
    .sort((a, b) => order(a) - order(b) || Number(mine.has(b.symbol)) - Number(mine.has(a.symbol)));

  // 위의 알림 칩을 누르면 그 종목이 있는 탭으로 가서 펼친다
  const jump = (v: View) => {
    const to = lists.findIndex((l) => l.some((x) => x.symbol === v.symbol));
    setTab(to);
    if (v.group) setGroup(v.group);
    setTimeout(() => {
      const row = document.querySelector<HTMLDetailsElement>(`#panel-${to} [id="row-${v.symbol}"]`);
      if (!row) return;
      row.open = true;
      // scrollIntoView 는 옆으로 밀리는 탭까지 움직여서 세로 위치만 옮긴다
      window.scrollTo({ top: row.getBoundingClientRect().top + window.scrollY - 76, behavior: "smooth" });
    }, 60);
  };

  const value = owned.reduce((s, v) => s + v.valueKrw, 0);
  const cost = owned.reduce((s, v) => s + v.costKrw, 0);
  // 오늘 변동: 지금 평가금액에서 어제 종가 기준 금액을 뺀 것 (전일 대비 %는 종목 통화 기준이라 환율 변동은 빠진다)
  const dayWon = (v: View) => (v.signal ? v.valueKrw - v.valueKrw / (1 + v.signal.day / 100) : 0);
  const today = owned.reduce((s, v) => s + dayWon(v), 0);
  const avgDay = (list: View[]) => {
    const days = list.filter((v) => v.signal).map((v) => v.signal!.day);
    return days.length ? days.reduce((a, b) => a + b, 0) / days.length : null;
  };
  const parts: Part[] = lists.map((list, i) => ({
    name: SECTIONS[i].name,
    tab: i,
    count: list.length,
    buy: count(list, "매수"),
    sell: count(list, "매도"),
    held: SECTIONS[i].held,
    value: list.reduce((s, v) => s + v.valueKrw, 0),
    cost: list.reduce((s, v) => s + v.costKrw, 0),
    avgDay: avgDay(list),
  }));
  const openTab = (i: number) => {
    setTab(i);
    setTimeout(() => {
      const panel = document.getElementById(`panel-${i}`);
      if (panel) window.scrollTo({ top: panel.getBoundingClientRect().top + window.scrollY - 76, behavior: "smooth" });
    }, 60);
  };
  // 알림에서 "/?s=종목" 으로 열렸으면 그 종목이 있는 탭으로 가서 펼친다
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const s = q.get("s");
    if (!s) return;
    want.current = s;
    q.delete("s");
    history.replaceState(null, "", location.pathname + (q.size ? `?${q}` : ""));
  }, []);
  useEffect(() => {
    if (!want.current) return;
    const v = [...owned, ...topList, ...watched].find((x) => x.symbol === want.current);
    if (!v) return;
    want.current = null;
    jump(v);
  });
  const remove = (v: View) => {
    if (confirm(`${v.name}을(를) 관심 종목에서 뺄까요?`)) task.run(async () => {
      await hideWhile(`watch:${v.symbol}`, () => send(`/api/watch?symbol=${encodeURIComponent(v.symbol)}`, undefined, "DELETE"));
      reload();
    });
  };
  // 장이 열려 있는데 마지막 분석이 45분 넘게 지났으면 알린다 (신호가 낡았을 수 있다). 시계는 화면이 뜬 뒤에만 읽는다
  const [lagging, setLagging] = useState(false);
  const scannedAt = snapshot?.scannedAt;
  useEffect(() => {
    const look = () => setLagging(!!scannedAt && Date.now() - Date.parse(scannedAt) > 45 * 60e3 && (openNow("KR") || openNow("US")));
    look();
    const timer = setInterval(look, 60e3);
    return () => clearInterval(timer);
  }, [scannedAt]);
  const iconButton = "relative flex h-11 w-11 items-center justify-center rounded-full bg-card text-ink";

  return (
    <main className="mx-auto max-w-2xl px-4 pb-[calc(8rem+env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] z-30 flex justify-center"
        style={{ transform: `translateY(${released ? 24 : Math.max(pull - 24, -40)}px)`, opacity: released ? 1 : Math.min(pull / 56, 1), transition: pull === 0 ? "transform 0.25s cubic-bezier(0.32,0.72,0,1), opacity 0.2s" : "none" }}
      >
        {/* 56px 를 넘으면 색과 크기가 바뀐다: 지금 놓으면 새로고침 */}
        <span className={`flex h-9 w-9 items-center justify-center rounded-full shadow-float transition-[transform,background-color,color] duration-150 ${pull >= 56 || released ? "scale-110 bg-ink text-white" : "bg-card text-ink"}`}>
          <span className={released ? "animate-spin" : ""} style={released ? undefined : { transform: `rotate(${pull * 4}deg)` }}><RotateCw /></span>
        </span>
      </div>

      <header className="flex items-center justify-between gap-3">
        {/* 새 버전 알림은 가계부와 같게: 제목 아래 파란 글자 + 새로고침 아이콘의 빨간 점 */}
        <div className="min-w-0">
          <h1 className="text-[2rem] font-bold leading-tight tracking-tight">주식 알리미</h1>
          {stale && !refreshing && (
            <button type="button" onClick={refresh} className="press -mb-3.5 -ml-1.5 -mt-3 block rounded-lg px-1.5 py-3.5 text-xs font-medium text-down">
              새 버전으로 업데이트
            </button>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link href="/settings" prefetch transitionTypes={["nav-forward"]} aria-label="설정" className={`press ${iconButton}`}>
            <GearIcon />
          </Link>
          <button type="button" aria-label="새로고침" onClick={refresh} disabled={refreshing} className={iconButton}>
            <span className={refreshing ? "animate-spin" : ""}><RotateCw /></span>
            {stale && !refreshing && <span aria-hidden="true" className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full border-2 border-canvas bg-up" />}
          </button>
        </div>
      </header>
      <p className="num mt-0.5 flex items-center gap-1 text-xs text-muted">{(syncing || !kbFresh) && !account.error && <Spinner />}{account.error ? "KB 잔고 못 읽음" : !kbFresh ? (account.live ? `KB 확인 중 · 마지막 ${when(account.live)}` : "KB 확인 중") : `KB ${when(account.live!)}`}{snapshot ? ` · 분석 ${when(snapshot.scannedAt)}` : ""}{lagging && <span className="ml-1 font-semibold text-ink">· 분석이 늦어지고 있습니다</span>}</p>

      {scanning && <div className="mt-2"><LoadBar kind="scan" label="차트·뉴스를 새로 분석하는 중" fallback={15000} /></div>}
      {(scanError || task.message) && !task.busy && <p role="alert" className="mt-3 rounded-xl bg-up-soft px-4 py-3 text-sm text-up">{scanError || task.message}</p>}
      {(account.error || (snapshot?.kbError && !(account.live && account.live > snapshot.scannedAt))) && (
        <p role="alert" className="mt-3 rounded-xl bg-up-soft px-4 py-3 text-sm text-up">
          {account.error ? `KB 잔고를 못 읽어 마지막 값을 보여줍니다. ${account.error}` : `지난 분석에서 KB 연결 실패: ${snapshot?.kbError}`}
        </p>
      )}
      {expiry.days <= 7 && (
        <p role="alert" className="mt-3 rounded-xl bg-up-soft px-4 py-3 text-sm text-up">
          KB Open API가 {expiry.days < 0 ? "만료되었습니다" : `${expiry.days}일 뒤 만료됩니다`} ({expiry.date}). KB증권에서 갱신해 주세요.
        </p>
      )}

      <PushCard />
      {passkeyCount === 0 && <FaceCard onDone={reload} />}

      <Portfolio parts={parts} value={value} cost={cost} today={today} hasOwned={owned.length > 0} onPick={openTab} />

      <PendingOrders list={pending} />

      {todo.length > 0 && (
        <section className="mt-5" aria-label="오늘 할 일">
          <h2 className="mb-2 flex items-baseline gap-2 text-sm font-bold">
            오늘 할 일
            <span className="num text-xs font-semibold">
              {todo.some((v) => action(v) === "매도") && <span className="text-down">매도 {todo.filter((v) => action(v) === "매도").length}</span>}
              {todo.some((v) => action(v) === "매수") && <span className="ml-2 text-up">매수 {todo.filter((v) => action(v) === "매수").length}</span>}
            </span>
          </h2>
          <ul className="-mx-4 no-bar flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1">
            {todo.map((v) => (
              <li key={v.symbol} className="shrink-0 snap-start">
                <button type="button" className="btn flex items-center gap-2 !bg-card !px-3 shadow-card" onClick={() => jump(v)}>
                  <Timing action={action(v)!} />
                  <span className="max-w-32 truncate">{v.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <WorldIssues
        events={(snapshot?.events ?? []).filter((e) => !gone.includes(eventKey(e)))}
        onRemove={(key, text) => {
          if (confirm(`잘못 읽었거나 이미 끝난 일이면 지웁니다.\n${text}`)) task.run(async () => {
            await hideWhile(key, () => send("/api/events", { key }));
            run(true); // 타이밍에서도 빼도록 다시 분석한다
          });
        }}
      />

      <Schedules views={[...owned, ...[...topList, ...watched].filter((v) => !mine.has(v.symbol) && watch.some((w) => w.symbol === v.symbol))]} onPick={jump} />

      <Tabs
        tab={tab}
        onTab={setTab}
        tabs={[
          { name: SECTIONS[0].name, sell: count(lists[0], "매도"), buy: count(lists[0], "매수"), content: <List views={lists[0]} empty="보유한 개별 주식이 없습니다." /> },
          { name: SECTIONS[1].name, sell: count(lists[1], "매도"), buy: count(lists[1], "매수"), content: <List views={lists[1]} empty="보유한 ETF가 없습니다." /> },
          {
            name: SECTIONS[2].name,
            sell: count(lists[2], "매도"),
            buy: count(lists[2], "매수"),
            content: (
              <>
                <p className="mb-2 text-xs text-muted">미국 기업 시가총액 순 (KB 순위, 하루 한 번 갱신, ADR 제외)</p>
                <List views={lists[2]} empty="새로고침하면 KB 순위에서 Top 10을 가져옵니다." />
              </>
            ),
          },
          {
            name: SECTIONS[3].name,
            sell: count(lists[3], "매도"),
            buy: count(lists[3], "매수"),
            content: (
              <>
                <div data-noswipe className="-mx-4 mb-2 no-bar flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4">
                  {groups.map((g) => {
                    const buys = count(watched.filter((v) => (v.group ?? "기타") === g), "매수");
                    return (
                      <button key={g} type="button" aria-pressed={current === g} onClick={() => setGroup(g)} className={`btn shrink-0 snap-start ${current === g ? "!bg-ink text-white" : "!bg-card"}`}>
                        {g}
                        {buys > 0 && <span className={`num ml-1.5 text-xs ${current === g ? "" : "text-up"}`}>매수 {buys}</span>}
                      </button>
                    );
                  })}
                </div>
                <List views={watched.filter((v) => (v.group ?? "기타") === current)} empty="살까 지켜보는 종목을 추가해 두면 매수타이밍을 알려드립니다." onRemove={remove} />
                <Turnarounds list={snapshot?.turnaround ?? []} />
                <details className="panel mt-3 overflow-hidden">
                  <summary className="min-h-12 px-4 py-3.5 text-sm font-semibold">+ 종목 추가하기</summary>
                  <div className="px-4 pb-3"><AddWatch onDone={reload} /></div>
                </details>
              </>
            ),
          },
        ]}
      />

      <p className="mt-4 text-xs leading-5 text-muted">참고용 신호입니다. 매매는 KB증권에서 직접 확인하고 해 주세요.</p>
      <Chat example={owned.find((v) => v.kind === "stock")?.name} />
    </main>
  );
}
