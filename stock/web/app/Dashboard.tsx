"use client";

import { startRegistration } from "@simplewebauthn/browser";
import { RotateCw, Settings as Gear } from "./icons";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { shown } from "@/lib/engine";
import type { Alert, Item, News, Position, Snapshot, Trade, Watch } from "@/lib/types";
import { kindOf } from "@/lib/universe";
import { PhaseBar, Timing } from "./PhaseBar";
import WeekCompare from "./WeekCompare";

interface Props {
  account: { positions: Position[]; live: string | null; error?: string };
  snapshot: Snapshot | null;
  watch: Watch[];
  top: Watch[];
  alerts: Alert[];
  expiry: { date: string; days: number };
  calls: { date: string; n: number } | null;
  passkeyCount: number;
}

/** 화면의 한 줄: 방금 읽은 잔고 + 마지막 분석 결과 */
type View = Position &
  Partial<Pick<Item, "signal" | "call" | "trend" | "news" | "newsAt" | "newsFailed" | "cautions" | "error">> & { kind: Item["kind"]; rank?: number; group?: string };

const TABS = ["개별주", "ETF", "Top 10", "관심", "더보기"] as const;
/** 같은 회사의 다른 주식은 Top 10 에 있으면 관심에서 숨긴다 */
const TWINS: Record<string, string> = { GOOG: "GOOGL", GOOGL: "GOOG" };

const won = (v: number) => `${Math.round(v).toLocaleString("ko-KR")}원`;
const money = (v: number, market: string) =>
  market === "US" ? `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}` : market === "JP" ? `¥${Math.round(v).toLocaleString("ja-JP")}` : won(v);
const signed = (v: number, digits = 2) => `${v > 0 ? "+" : ""}${v.toFixed(digits)}%`;
const tone = (v: number) => (v > 0 ? "text-up" : v < 0 ? "text-down" : "text-muted");
const when = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const monthDay = (w: string) => `${Number(w.slice(4, 6))}/${Number(w.slice(6, 8))}`;
const action = (v: View) => (v.signal ? shown(v.call?.action ?? v.signal.action, v.qty > 0) : null);
/** 팔 것, 살 것, 나머지 순 */
const order = (v: View) => ({ 매도: 0, 매수: 1, 보유: 2, 기다림: 3 })[action(v) ?? "기다림"];

async function send(url: string, body?: unknown, method = "POST") {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401) location.href = "/login";
  if (!res.ok) throw new Error(json.error || `요청 실패 (${res.status})`);
  return json;
}

/** 버튼 하나를 누른 동안의 상태와 결과 문구 */
function useTask() {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function run(task: () => Promise<string | void>) {
    setBusy(true);
    setMessage("처리 중");
    try {
      setMessage((await task()) || "");
    } catch (e) {
      setMessage((e as Error).message);
    }
    setBusy(false);
  }
  return { message, busy, run };
}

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

function NewsList({ news }: { news: News[] }) {
  if (!news.length) return <p className="py-2 text-sm text-muted">최근 3일 안에 찾은 뉴스가 없습니다.</p>;
  return (
    <ul className="divide-y divide-line">
      {news.map((n) => (
        <li key={n.link}>
          <a href={n.link} target="_blank" rel="noreferrer" className="block py-2.5 text-sm leading-6 hover:underline">
            {n.tone !== 0 && <b className={n.tone > 0 ? "text-up" : "text-down"}>{n.tone > 0 ? "호재 " : "악재 "}</b>}
            {n.title} <span className="num text-xs text-muted">{when(n.date)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

function Row({ view, onRemove }: { view: View; onRemove?: () => void }) {
  const s = view.signal;
  const t = view.trend;
  const owned = view.qty > 0;
  const act = action(view);
  const price = view.price ?? s?.price ?? null;
  const pnl = owned && view.costKrw > 0 ? (view.valueKrw / view.costKrw - 1) * 100 : null;
  const [lazy, setLazy] = useState<{ news?: News[]; error?: string } | null>(null);
  const news = view.newsAt ? (view.news ?? []) : lazy?.news;
  const week = s?.weeks[s.weeks.length - 1];
  const heavy = view.cautions?.some((c) => c.startsWith("중대한"));

  return (
    <details
      id={`row-${view.symbol}`}
      className="scroll-mt-16 border-t border-line first:border-t-0"
      onToggle={(e) => {
        if (!e.currentTarget.open || view.newsAt || lazy) return;
        setLazy({});
        send(`/api/news?q=${encodeURIComponent(view.name)}`, undefined, "GET").then(setLazy, (err: Error) => setLazy({ error: err.message }));
      }}
    >
      <summary className="flex min-h-[4.25rem] items-center gap-2.5 px-3.5 py-2.5 hover:bg-soft active:bg-line">
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 text-[0.9375rem] font-semibold leading-5">
            {view.rank != null && <span className="num mr-1.5 text-muted">{view.rank}</span>}
            {view.name}
          </span>
          <span className="num block truncate text-xs text-muted">
            {price == null ? (view.error ? "시세 조회 실패" : "분석 전") : money(price, view.market)}
            {pnl != null ? <b className={`ml-1.5 ${tone(pnl)}`}>수익 {signed(pnl, 1)}</b> : s ? <span className={`ml-1.5 ${tone(s.day)}`}>{signed(s.day)}</span> : null}
          </span>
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
      </summary>

      <div className="space-y-4 px-3.5 pb-5 pt-1">
        {s && act && (
          <div className="rounded-xl bg-soft px-3.5 py-3">
            <p className="flex flex-wrap items-center gap-2 text-sm font-bold">
              현재 단계: {s.phase}
              <Timing action={act} />
            </p>
            {view.call && (
              <p className="mt-1 text-sm leading-6">
                <b>이유:</b> {view.call.why}
                {!owned && (view.call.action === "매도" || view.call.action === "보유") && " 갖고 있지 않으니 사지 않고 기다립니다."}
              </p>
            )}
          </div>
        )}
        {view.error && <p role="alert" className="text-sm text-up">{view.error}. 잠시 뒤 다시 분석해 주세요.</p>}
        {price != null && (
          <p className="num text-2xl font-bold">
            {money(price, view.market)}
            {s && <span className={`ml-2 text-sm ${tone(s.day)}`}>전일 대비 {signed(s.day)}</span>}
          </p>
        )}
        {s && week && (
          <>
            {s.days && <WeekCompare days={s.days} />}
            <Chart values={s.spark} market={view.market} />
            <div>
              <p className="text-sm leading-6">
                <b>최근 1주({monthDay(week.w)} 주) 거래량은 평소의 <span className="num">{week.vol.toFixed(1)}</span>배</b>
                <span className="block text-xs text-muted">평소 = 최근 1년 주간 거래량의 중앙값. {s.phase} 단계가 {s.weeksIn}주째입니다.</span>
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
        {t && <p className="text-sm leading-6"><b>{t.since}부터 {t.dir === "down" ? "하락장" : "상승장"}: {t.verdict}</b></p>}
        {!!view.cautions?.length && (
          <div>
            <h3 className="text-sm font-bold">함께 확인 <span className="font-normal text-muted">(타이밍은 바꾸지 않습니다)</span></h3>
            <ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-6">{view.cautions.map((c) => <li key={c}>{c}</li>)}</ul>
          </div>
        )}
        {owned && (
          <dl className="num grid grid-cols-3 gap-x-3 text-sm">
            <div><dt className="text-xs text-muted">수량</dt><dd className="font-semibold">{view.qty.toLocaleString("ko-KR", { maximumFractionDigits: 6 })}</dd></div>
            <div><dt className="text-xs text-muted">매입 평균가</dt><dd className="font-semibold">{view.avgPrice ? money(view.avgPrice, view.market) : "-"}</dd></div>
            <div><dt className="text-xs text-muted">평가금액</dt><dd className="font-semibold">{won(view.valueKrw)}</dd></div>
          </dl>
        )}
        <div>
          <h3 className="text-sm font-bold">최근 뉴스</h3>
          {view.newsFailed && <p className="text-xs text-up">이번에는 뉴스를 못 불러와 직전 내용을 보여줍니다.</p>}
          {news ? <NewsList news={news.slice(0, 3)} /> : <p role="status" className="py-2 text-sm text-muted">{lazy?.error ?? "뉴스를 불러오는 중"}</p>}
        </div>
        {onRemove && <button type="button" className="btn text-down" onClick={onRemove}>관심 종목에서 빼기</button>}
      </div>
    </details>
  );
}

function List({ views, empty, onRemove }: { views: View[]; empty: string; onRemove?: (v: View) => void }) {
  return (
    <div className="panel overflow-hidden">
      {views.length === 0 && <p className="px-4 py-5 text-sm leading-6 text-muted">{empty}</p>}
      {views.map((v) => <Row key={v.symbol} view={v} onRemove={onRemove && v.qty <= 0 ? () => onRemove(v) : undefined} />)}
    </div>
  );
}

async function subscribePush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) throw new Error("이 화면에서는 알림을 켤 수 없습니다. 아이폰은 Safari 공유 버튼 → '홈 화면에 추가' 후, 그 아이콘으로 열어 눌러 주세요.");
  if ((await Notification.requestPermission()) !== "granted") throw new Error("알림이 차단되어 있습니다. 휴대폰 설정 → 알림에서 허용해 주세요.");
  await navigator.serviceWorker.register("/sw.js");
  const reg = await navigator.serviceWorker.ready;
  const { key } = await send("/api/push/key", undefined, "GET");
  const raw = atob(key.replace(/-/g, "+").replace(/_/g, "/"));
  const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, (c) => c.charCodeAt(0)) });
  await send("/api/push/subscribe", sub.toJSON());
  const r = await send("/api/push/test");
  return r.sent ? "알림을 켰습니다. 확인용 알림을 보냈습니다." : "알림을 켰습니다.";
}

async function registerFace() {
  if (!window.PublicKeyCredential) throw new Error("이 브라우저에서는 Face ID를 쓸 수 없습니다.");
  const optionsJSON = await send("/api/passkey/register", undefined, "GET");
  try {
    await send("/api/passkey/register", await startRegistration({ optionsJSON }));
  } catch (e) {
    const name = (e as Error).name;
    if (name === "InvalidStateError") return "이 기기는 이미 등록되어 있습니다.";
    if (name === "NotAllowedError") return "등록이 취소되었습니다.";
    throw e;
  }
  return "Face ID를 등록했습니다. 다음부터 로그인 화면에서 'Face ID로 들어가기'를 누르세요.";
}

/** 아직 Face ID 를 하나도 등록하지 않았으면 첫 화면에서 바로 켤 수 있게 한다 */
function FaceCard({ onDone }: { onDone: () => void }) {
  const { message, busy, run } = useTask();
  const [able, setAble] = useState(false);
  useEffect(() => setAble(!!window.PublicKeyCredential), []);
  if (!able) return null;
  return (
    <section className="panel mt-3 p-4" aria-label="Face ID 켜기">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm leading-5"><b>Face ID로 들어가기</b><span className="block text-xs text-muted">한 번 등록하면 비밀번호를 안 쳐도 됩니다.</span></p>
        <button className="btn shrink-0 !bg-primary text-white" disabled={busy} onClick={() => run(async () => { const r = await registerFace(); onDone(); return r; })}>Face ID 켜기</button>
      </div>
      {message && <p role="status" className="mt-2 text-sm text-muted">{message}</p>}
    </section>
  );
}

/** 새로 배포된 버전이 있으면 알려준다 */
function UpdateBanner() {
  const [stale, setStale] = useState(false);
  useEffect(() => {
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const json = await fetch("/api/version", { cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
      if (json?.build && json.build !== process.env.NEXT_PUBLIC_BUILD) setStale(true);
    };
    check();
    const timer = setInterval(check, 60000);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  if (!stale) return null;
  return (
    <div role="status" className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-primary px-4 py-3 text-white shadow-card">
      <p className="text-sm font-semibold">새 버전이 있습니다</p>
      <button type="button" className="btn shrink-0 !bg-card text-ink" onClick={() => location.reload()}>새로고침</button>
    </div>
  );
}

/** 이 기기가 알림을 안 받고 있을 때만 첫 화면에 보인다 */
function PushCard() {
  const [needed, setNeeded] = useState(false);
  const { message, busy, run } = useTask();
  useEffect(() => {
    (async () => {
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
      const sub = await reg?.pushManager?.getSubscription();
      setNeeded(!sub);
    })().catch(() => setNeeded(true));
  }, []);
  if (!needed) return null;
  return (
    <section className="panel mt-4 p-4" aria-label="알림 켜기">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm leading-5"><b>알림이 꺼져 있습니다</b><span className="block text-xs text-muted">매수·매도 타이밍을 휴대폰으로 받으세요.</span></p>
        <button className="btn shrink-0 !bg-primary text-white" disabled={busy} onClick={() => run(subscribePush)}>알림 받기</button>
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
          return "추가했습니다. ‘지금 분석’을 누르면 타이밍이 나옵니다.";
        });
      }}
    >
      <label className="text-xs text-muted">종목 코드<input name="symbol" className="field mt-1" placeholder="005930, NVDA, 6506" autoCapitalize="characters" required /></label>
      <label className="text-xs text-muted">이름 (해외는 적어 주세요)<input name="name" className="field mt-1" /></label>
      <button className="btn col-span-2 !bg-primary text-white" disabled={busy}>{busy ? "확인 중" : "관심 종목 추가"}</button>
      <p role="status" className="col-span-2 text-sm text-muted">{message}</p>
    </form>
  );
}

function Trades({ trades }: { trades: Trade[] }) {
  if (!trades.length) return <p className="px-4 pb-4 text-sm text-muted">분석을 한 번 하면 KB의 최근 1년 매매 내역이 들어옵니다.</p>;
  return (
    <ul className="max-h-96 divide-y divide-line overflow-y-auto px-4 pb-3">
      {trades.map((t, i) => (
        <li key={i} className="flex justify-between gap-3 py-2.5 text-sm">
          <span className="min-w-0">
            <b className={t.side === "매수" ? "text-up" : "text-down"}>{t.side}</b> {t.name}
            <span className="num block text-xs text-muted">{t.date.slice(0, 4)}.{t.date.slice(4, 6)}.{t.date.slice(6, 8)}</span>
          </span>
          <span className="num shrink-0 text-right">
            {t.qty.toLocaleString("ko-KR", { maximumFractionDigits: 6 })}주
            {t.price != null && <span className="block text-xs text-muted">{money(t.price, t.currency === "USD" ? "US" : "KR")}</span>}
            {t.profit ? <span className={`block text-xs ${tone(t.profit)}`}>실현 {t.profit > 0 ? "+" : ""}{won(t.profit)}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

function Settings({ expiry, calls, passkeyCount, onDone }: Pick<Props, "expiry" | "calls" | "passkeyCount"> & { onDone: () => void }) {
  const { message, busy, run } = useTask();
  const addFace = () => run(async () => { const r = await registerFace(); onDone(); return r; });
  return (
    <div className="space-y-4 px-4 pb-4">
      <div className="flex flex-wrap gap-2">
        <button className="btn !bg-primary text-white" disabled={busy} onClick={addFace}>Face ID 등록{passkeyCount ? ` (${passkeyCount}개 됨)` : ""}</button>
        <button className="btn" disabled={busy} onClick={() => run(subscribePush)}>이 기기에서 알림 받기</button>
        <button
          className="btn"
          disabled={busy}
          onClick={() => run(async () => {
            const r = await send("/api/push/test");
            return r.devices ? `${r.sent}대의 기기로 보냈습니다.` : "알림을 받는 기기가 없습니다. 먼저 '알림 받기'를 눌러 주세요.";
          })}
        >
          테스트 알림
        </button>
        <button
          className="btn"
          disabled={busy}
          onClick={() => run(async () => {
            const r = await send("/api/kb/check");
            return `KB 연결 정상. ${when(new Date(r.expiresAt).toISOString())}까지 유효.`;
          })}
        >
          KB 연결 확인
        </button>
      </div>
      <p role="status" className="min-h-6 text-sm text-muted">{message}</p>
      <p className="num text-xs text-muted">버전 {process.env.NEXT_PUBLIC_VERSION} · {when(process.env.NEXT_PUBLIC_BUILD!)} 배포</p>
      {calls && (
        <p className="num text-xs leading-5 text-muted">
          KB 호출 {calls.date} 기준 {calls.n.toLocaleString("ko-KR")}회. KB는 한도와 사용량을 알려주지 않아 앱이 직접 센 값입니다.
        </p>
      )}
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          run(async () => {
            await send("/api/password", Object.fromEntries(new FormData(form)));
            form.reset();
            onDone();
            return "비밀번호를 바꿨습니다. Face ID는 다시 등록해 주세요.";
          });
        }}
      >
        <input type="text" name="username" autoComplete="username" value="주식 알리미" readOnly hidden />
        <label className="text-xs text-muted">지금 비밀번호<input name="current" type="password" autoComplete="current-password" className="field mt-1" required /></label>
        <label className="text-xs text-muted">새 비밀번호 (6자 이상)<input name="next" type="password" autoComplete="new-password" minLength={6} className="field mt-1" required /></label>
        <button className="btn" disabled={busy}>비밀번호 바꾸기</button>
      </form>
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const date = new FormData(e.currentTarget).get("date");
          run(async () => {
            await send("/api/expiry", { date });
            onDone();
            return "만료일을 저장했습니다.";
          });
        }}
      >
        <label className="text-xs text-muted">KB Open API 만료일<input name="date" type="date" className="field mt-1" defaultValue={expiry.date} required /></label>
        <button className="btn" disabled={busy}>만료일 저장</button>
      </form>
    </div>
  );
}

function Fold({ id, title, children }: { id?: string; title: React.ReactNode; children: React.ReactNode }) {
  return (
    <details id={id} className="panel scroll-mt-16 overflow-hidden">
      <summary className="min-h-12 px-4 py-3.5 font-bold hover:bg-soft">{title}</summary>
      {children}
    </details>
  );
}

export default function Dashboard({ account, snapshot, watch, top, alerts, expiry, calls, passkeyCount }: Props) {
  const router = useRouter();
  const scan = useTask();
  const [tab, setTab] = useState(0);
  const [group, setGroup] = useState("");
  const touch = useRef<{ x: number; y: number } | null>(null);
  const pullFrom = useRef<{ x: number; y: number } | null>(null);
  const [pull, setPull] = useState(0);
  const refresh = () => router.refresh();

  // 화면을 보고 있는 동안 1분마다 KB 잔고를 다시 읽는다
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === "visible" && router.refresh(), 60000);
    return () => clearInterval(timer);
  }, [router]);

  const bySymbol = new Map(snapshot?.items?.map((i) => [i.symbol, i]));
  const merge = (p: Position, extra: { rank?: number; group?: string } = {}): View => {
    const i = bySymbol.get(p.symbol);
    const signal = i?.signal?.weeks ? i.signal : null;
    return {
      ...p,
      ...extra,
      kind: kindOf(p.name),
      price: p.price ?? signal?.price ?? null,
      signal,
      call: signal ? i?.call : null,
      trend: p.qty > 0 ? i?.trend : undefined,
      news: i?.news,
      newsAt: i?.newsAt,
      newsFailed: i?.newsFailed,
      cautions: i?.cautions,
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
  const rest = watch.filter((w) => !mine.has(w.symbol) && !topSymbols.has(w.symbol) && !topSymbols.has(TWINS[w.symbol])).map((w) => unowned(w, { group: w.group }));
  const watched = rest.filter((v) => v.kind === "stock").sort((a, b) => order(a) - order(b));
  const groups = [...new Set(watch.map((w) => w.group ?? "기타"))].filter((g) => watched.some((v) => (v.group ?? "기타") === g));
  const current = groups.includes(group) ? group : groups[0];
  const lists = [
    owned.filter((v) => v.kind === "stock"),
    [...owned.filter((v) => v.kind === "etf"), ...rest.filter((v) => v.kind === "etf").sort((a, b) => order(a) - order(b))],
    topList,
    watched,
  ];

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
      row.scrollIntoView({ block: "start" });
    }, 50);
  };

  const value = owned.reduce((s, v) => s + v.valueKrw, 0);
  const cost = owned.reduce((s, v) => s + v.costKrw, 0);
  const remove = (v: View) => {
    if (confirm(`${v.name}을(를) 관심 종목에서 뺄까요?`)) scan.run(async () => {
      await send(`/api/watch?symbol=${encodeURIComponent(v.symbol)}`, undefined, "DELETE");
      refresh();
    });
  };
  const openSettings = () => {
    setTab(TABS.length - 1);
    setTimeout(() => {
      const box = document.getElementById("settings") as HTMLDetailsElement | null;
      if (!box) return;
      box.open = true;
      box.scrollIntoView({ block: "start" });
    }, 50);
  };
  const select = (i: number) => setTab(Math.min(TABS.length - 1, Math.max(0, i)));

  return (
    <main
      className="mx-auto max-w-2xl px-4 pb-16 pt-[max(1rem,env(safe-area-inset-top))]"
      // 맨 위에서 아래로 당기면 앱 코드까지 다시 불러온다
      onTouchStart={(e) => (pullFrom.current = window.scrollY <= 0 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null)}
      onTouchMove={(e) => {
        if (!pullFrom.current) return;
        const dy = e.touches[0].clientY - pullFrom.current.y;
        setPull(dy > 0 && dy > Math.abs(e.touches[0].clientX - pullFrom.current.x) * 1.5 ? dy : 0);
      }}
      onTouchEnd={() => {
        if (pull > 110 && window.scrollY <= 0) location.reload();
        pullFrom.current = null;
        setPull(0);
      }}
    >
      {pull > 40 && <p role="status" className="pb-2 text-center text-xs font-semibold text-muted">{pull > 110 ? "놓으면 새로고침" : "더 당기면 새로고침"}</p>}
      <UpdateBanner />
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-bold">주식 알리미</h1>
          <p className="num text-xs text-muted">{snapshot ? `${when(snapshot.scannedAt)} 분석` : "아직 분석한 적이 없습니다"}</p>
        </div>
        <div className="flex shrink-0 items-center">
          <button type="button" aria-label="설정" onClick={openSettings} className="flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-soft active:scale-95">
            <Gear />
          </button>
          <button type="button" aria-label="새로고침" onClick={() => location.reload()} className="mr-1 flex h-11 w-11 items-center justify-center rounded-full text-muted hover:bg-soft active:scale-95">
            <RotateCw />
          </button>
          <button className="btn !bg-primary text-white" disabled={scan.busy} onClick={() => scan.run(async () => { await send("/api/scan"); refresh(); })}>
            {scan.busy ? "분석 중" : "지금 분석"}
          </button>
        </div>
      </header>
      {scan.message && !scan.busy && <p role="alert" className="mt-3 rounded-xl bg-up-soft px-4 py-3 text-sm text-up">{scan.message}</p>}
      {(account.error || snapshot?.kbError) && (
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
      {passkeyCount === 0 && <FaceCard onDone={refresh} />}

      <section className="mt-4" aria-label="총 평가금액">
        <p className="num text-xs text-muted">주식·ETF 평가금액{account.live ? ` · KB ${when(account.live)}` : ""}</p>
        <p className="num text-3xl font-bold">
          {owned.length ? won(value) : "-"}
          {cost > 0 && <span className={`ml-2 text-sm ${tone(value - cost)}`}>{value >= cost ? "+" : ""}{won(value - cost)} ({signed((value / cost - 1) * 100, 1)})</span>}
        </p>
      </section>

      {todo.length > 0 && (
        <section className="mt-3" aria-label="지금 볼 것">
          <ul className="-mx-4 no-bar flex gap-2 overflow-x-auto px-4 pb-1">
            {todo.map((v) => (
              <li key={v.symbol} className="shrink-0">
                <button type="button" className="btn flex items-center gap-2 !bg-card !px-3 shadow-card" onClick={() => jump(v)}>
                  <Timing action={action(v)!} />
                  <span className="max-w-32 truncate">{v.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div role="tablist" aria-label="종목 구분" className="sticky top-0 z-10 -mx-4 mt-3 grid grid-cols-5 gap-1 bg-canvas px-4 py-2">
        {TABS.map((name, i) => (
          <button
            key={name}
            role="tab"
            id={`tab-${i}`}
            aria-selected={tab === i}
            aria-controls={`panel-${i}`}
            tabIndex={tab === i ? 0 : -1}
            onClick={() => select(i)}
            onKeyDown={(e) => {
              const next = tab + (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0);
              if (next === tab || !TABS[next]) return;
              select(next);
              document.getElementById(`tab-${next}`)?.focus();
            }}
            className={`min-h-11 whitespace-nowrap rounded-xl text-sm font-semibold ${tab === i ? "bg-primary text-white" : "text-muted hover:bg-soft"}`}
          >
            {name}
          </button>
        ))}
      </div>

      <div
        className="min-h-[50dvh]"
        onTouchStart={(e) => {
          // 가로로 넘기는 칩 위에서는 탭을 바꾸지 않는다
          touch.current = (e.target as HTMLElement).closest("[data-noswipe]") ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }}
        onTouchEnd={(e) => {
          if (!touch.current) return;
          const dx = e.changedTouches[0].clientX - touch.current.x;
          const dy = e.changedTouches[0].clientY - touch.current.y;
          if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) select(tab + (dx < 0 ? 1 : -1));
        }}
      >
        <section role="tabpanel" id="panel-0" aria-labelledby="tab-0" hidden={tab !== 0}>
          <List views={lists[0]} empty="보유한 개별 주식이 없습니다." />
        </section>
        <section role="tabpanel" id="panel-1" aria-labelledby="tab-1" hidden={tab !== 1}>
          <List views={lists[1]} empty="보유하거나 지켜보는 ETF가 없습니다." onRemove={remove} />
        </section>
        <section role="tabpanel" id="panel-2" aria-labelledby="tab-2" hidden={tab !== 2}>
          <p className="mb-2 text-xs text-muted">미국 기업 시가총액 순 (KB 순위, 하루 한 번 갱신, ADR 제외)</p>
          <List views={lists[2]} empty="분석을 한 번 하면 KB 순위에서 Top 10을 가져옵니다." />
        </section>
        <section role="tabpanel" id="panel-3" aria-labelledby="tab-3" hidden={tab !== 3}>
          <div data-noswipe className="-mx-4 mb-2 no-bar flex gap-2 overflow-x-auto px-4">
            {groups.map((g) => {
              const buys = watched.filter((v) => (v.group ?? "기타") === g && action(v) === "매수").length;
              return (
                <button key={g} type="button" aria-pressed={current === g} onClick={() => setGroup(g)} className={`btn shrink-0 ${current === g ? "!bg-ink text-white" : ""}`}>
                  {g}
                  {buys > 0 && <span className={`num ml-1.5 text-xs ${current === g ? "" : "text-up"}`}>매수 {buys}</span>}
                </button>
              );
            })}
          </div>
          <List views={watched.filter((v) => (v.group ?? "기타") === current)} empty="살까 지켜보는 종목을 추가해 두면 매수타이밍을 알려드립니다." onRemove={remove} />
          <details className="panel mt-3">
            <summary className="min-h-12 px-4 py-3.5 text-sm font-semibold">+ 종목 추가하기</summary>
            <div className="px-4 pb-3"><AddWatch onDone={refresh} /></div>
          </details>
        </section>
        <section role="tabpanel" id="panel-4" aria-labelledby="tab-4" hidden={tab !== 4} className="space-y-3">
          {snapshot?.opinion && <p className="panel whitespace-pre-line p-4 text-sm leading-6"><b>AI 의견</b> {snapshot.opinion}</p>}
          {!!snapshot?.events?.length && (
            <div className="panel p-4">
              <h2 className="font-bold">타이밍에 반영 중인 사건</h2>
              <ul className="mt-1 divide-y divide-line">
                {snapshot.events.map((ev) => (
                  <li key={`${ev.type}:${ev.country}`} className="flex items-start justify-between gap-3 py-2.5">
                    <a href={ev.link} target="_blank" rel="noreferrer" className="min-w-0 text-sm leading-6 hover:underline">
                      <b>{{ KR: "한국", US: "미국", JP: "일본", OTHER: "해외" }[ev.country]} {{ cut: "금리 인하", hike: "금리 인상", major: "중대 변수" }[ev.type]}</b>
                      <span className="block text-xs leading-5 text-muted">{ev.title}</span>
                    </a>
                    <button
                      type="button"
                      className="btn shrink-0"
                      disabled={scan.busy}
                      onClick={() => confirm("잘못 읽은 사건이면 무시합니다. 무시할까요?") && scan.run(async () => { await send("/api/events", { type: ev.type, country: ev.country }); await send("/api/scan"); refresh(); })}
                    >
                      무시
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {snapshot && (
            <div className="panel p-4">
              <h2 className="font-bold">시장과 세계</h2>
              <dl className="num mt-2 space-y-2 text-sm">
                {snapshot.markets.filter((m) => m.signal.weeks).map((m) => (
                  <div key={m.symbol} className="flex items-center justify-between gap-2">
                    <dt>{m.name} <span className={`text-xs ${tone(m.signal.day)}`}>{signed(m.signal.day)}</span></dt>
                    <dd><PhaseBar phase={m.signal.phase} /></dd>
                  </div>
                ))}
                {snapshot.rate && (
                  <div className="flex justify-between gap-2">
                    <dt>미국 10년물 금리 (3개월)</dt>
                    <dd className="font-semibold">{snapshot.rate.value.toFixed(2)}% <span className={tone(snapshot.rate.change)}>{snapshot.rate.change >= 0 ? "+" : ""}{snapshot.rate.change.toFixed(2)}%p</span></dd>
                  </div>
                )}
                {snapshot.oil && (
                  <div className="flex justify-between gap-2">
                    <dt>국제 유가 WTI (4주)</dt>
                    <dd className="font-semibold">${snapshot.oil.value.toFixed(1)} <span className={tone(snapshot.oil.change)}>{signed(snapshot.oil.change, 1)}</span></dd>
                  </div>
                )}
                {snapshot.fx > 0 && <div className="flex justify-between gap-2"><dt>원/달러</dt><dd className="font-semibold">{won(snapshot.fx)}</dd></div>}
              </dl>
              <h3 className="mt-4 text-sm font-bold">세계·정책 뉴스</h3>
              <NewsList news={(snapshot.macroNews ?? []).slice(0, 5)} />
            </div>
          )}
          <Fold title={<>알림 기록 <span className="num text-sm font-medium text-muted">{alerts.length}</span></>}>
            <ul className="max-h-96 divide-y divide-line overflow-y-auto px-4 pb-3">
              {alerts.length === 0 && <li className="py-2 text-sm text-muted">아직 보낸 알림이 없습니다.</li>}
              {alerts.map((a) => (
                <li key={a.id} className="py-3">
                  <p className="text-sm font-semibold">{a.title} <span className="num text-xs font-normal text-muted">{when(a.created_at)}</span></p>
                  <p className="whitespace-pre-line text-xs leading-5 text-muted">{a.body}</p>
                </li>
              ))}
            </ul>
          </Fold>
          <Fold title="매매 내역"><Trades trades={snapshot?.trades ?? []} /></Fold>
          <Fold id="settings" title="Face ID · 알림 · 비밀번호"><Settings expiry={expiry} calls={calls} passkeyCount={passkeyCount} onDone={refresh} /></Fold>
          <Link href="/guide" className="panel flex min-h-12 items-center px-4 font-bold hover:bg-soft">투자 지침 보기</Link>
        </section>
      </div>
      <p className="mt-4 text-xs leading-5 text-muted">참고용 신호입니다. 매매는 KB증권에서 직접 확인하고 해 주세요.</p>
    </main>
  );
}
