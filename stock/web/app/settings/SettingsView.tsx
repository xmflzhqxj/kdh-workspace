"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import type { Usage } from "@/lib/ai";
import type { Alert, Snapshot, Trade } from "@/lib/types";
import { ChevronLeft, Spinner } from "../icons";
import type { PushLog } from "@/lib/notify";
import { money, monthDay, PhaseBar, registerFace, send, signed, subscribePush, tone, usePush, useTask, when, won } from "../shared";

interface Props {
  pushes: { market: "KR" | "US"; last: PushLog | null; got: string | null }[];
  snapshot: Snapshot | null;
  alerts: Alert[];
  expiry: { date: string; days: number };
  passkeyCount: number;
  ai: boolean;
  usage: Usage | null;
  chat: { date: string; n: number } | null;
  record: string; // 예측과 실제의 결론 한 줄
}

const wide = "btn flex min-h-12 w-full items-center justify-center gap-2";

function BackIcon() {
  return useLinkStatus().pending ? <Spinner /> : <ChevronLeft />;
}

function Card({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <section className="panel p-4">
      <h2 className="font-bold">{title}</h2>
      {desc && <p className="mt-1 text-xs leading-5 text-muted">{desc}</p>}
      <div className="mt-3 space-y-2">{children}</div>
    </section>
  );
}

function Fold({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <details className="panel overflow-hidden">
      <summary className="flex min-h-12 items-center justify-between px-4 py-3.5 font-bold">{title}</summary>
      {children}
    </details>
  );
}

function Trades({ trades }: { trades: Trade[] }) {
  if (!trades.length) return <p className="px-4 pb-4 text-sm text-muted">새로고침하면 KB의 최근 1년 매매 내역이 들어옵니다.</p>;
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

export default function SettingsView({ pushes, snapshot, alerts, expiry, passkeyCount, ai, usage, chat, record }: Props) {
  const router = useRouter();
  const task = useTask();
  const push = usePush();
  const { busy, run, message } = task;
  // 누른 버튼 안에서 바로 돌게 한다 (UI_UX.md 2·16). 위의 안내는 화면 밖일 수 있다
  const [pressed, setPressed] = useState("");
  const act = (id: string, job: () => Promise<string | void>) => {
    setPressed(id);
    run(job);
  };
  const spin = (id: string) => busy && pressed === id && <Spinner />;

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16">
      <header className="sticky top-0 z-10 -mx-4 flex items-center gap-1 bg-canvas px-2 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link href="/" prefetch transitionTypes={["nav-back"]} aria-label="뒤로" className="press relative flex h-11 w-11 items-center justify-center rounded-full">
          <BackIcon />
        </Link>
        <h1 className="text-xl font-bold">설정</h1>
      </header>

      <div className="space-y-3">
        {(busy || message) && (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-card px-4 py-3 text-sm font-medium shadow-card">{busy && <Spinner />}{message}</p>
        )}

        <Link href="/forecast" transitionTypes={["nav-forward"]} className="panel press flex min-h-16 items-center justify-between gap-3 px-4 py-3">
          <span>
            <b className="block">예측과 실제</b>
            <span className="num block text-sm text-muted">{record}</span>
          </span>
          <span className="shrink-0 text-xs text-muted">종목별 보기</span>
        </Link>

        <Card title="로그인과 알림" desc="알림은 평일에만, 장이 닫히기 1시간 전에 옵니다. 국내장 오후 2:30, 미국장 새벽 5:00(서머타임에는 4:00). 로그인은 1년에 한 번입니다.">
          <button className={`${wide} !bg-primary text-white`} disabled={busy} onClick={() => act("face", async () => { const r = await registerFace(); router.refresh(); return r; })}>
            {spin("face")}Face ID 등록{passkeyCount ? ` (${passkeyCount}개 됨)` : ""}
          </button>
          {push ? (
            <p role="status" className="text-sm font-semibold">이 기기의 알림이 켜져 있습니다</p>
          ) : (
            <button className={wide} disabled={busy || push === null} onClick={() => act("push", subscribePush)}>{spin("push")}이 기기에서 알림 받기</button>
          )}
          <button
            className={wide}
            disabled={busy}
            onClick={() => act("test", async () => {
              const r = await send("/api/push/test");
              return r.devices ? `${r.sent}대의 기기로 보냈습니다.` : "알림을 받는 기기가 없습니다. 먼저 '알림 받기'를 눌러 주세요.";
            })}
          >
            {spin("test")}테스트 알림
          </button>
          <dl className="num space-y-2 pt-1 text-sm">
            {pushes.map((p) => (
              <div key={p.market} className="flex items-start justify-between gap-3">
                <dt className="shrink-0 font-semibold">{p.market === "KR" ? "국내장" : "미국장"} 알림</dt>
                <dd className="min-w-0 text-right text-xs leading-5 text-muted">
                  {p.last ? (
                    <>
                      {when(p.last.at)} · {p.last.devices}대 중 {p.last.sent}대 보냄
                      {p.got && <span className="block font-semibold text-ink">휴대폰이 받았습니다</span>}
                    </>
                  ) : (
                    "다음 알림부터 기록합니다"
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </Card>

        {snapshot && (
          <Card title="지금 시장">
            <dl className="num space-y-2 text-sm">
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
              {snapshot.funds && (
                <>
                  <div className="flex justify-between gap-2">
                    <dt>고객예탁금 ({monthDay(snapshot.funds.date)})</dt>
                    <dd className="font-semibold">{(snapshot.funds.deposit / 1000).toFixed(1)}조 <span className={tone(snapshot.funds.depositDiff)}>{signed(snapshot.funds.depositDiff / 1000, 1).replace("%", "조")}</span></dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt>신용잔고</dt>
                    <dd className="font-semibold">{(snapshot.funds.credit / 1000).toFixed(1)}조 <span className={tone(snapshot.funds.creditDiff)}>{signed(snapshot.funds.creditDiff / 1000, 1).replace("%", "조")}</span></dd>
                  </div>
                </>
              )}
              {snapshot.fx > 0 && <div className="flex justify-between gap-2"><dt>원/달러</dt><dd className="font-semibold">{won(snapshot.fx)}</dd></div>}
            </dl>
          </Card>
        )}

        <Card title="AI 판단">
          <p className="num text-sm leading-6">
            <b>{ai ? "켜져 있습니다" : "꺼져 있습니다"}</b>
            {(usage || chat) && <span className="text-muted">{usage ? ` · 분석 ${usage.n}번` : ""}{chat ? ` · 상담 ${chat.n}번` : ""}</span>}
          </p>
          {snapshot?.opinion && <p className="whitespace-pre-line text-sm leading-6"><b>AI 의견</b> {snapshot.opinion}</p>}
        </Card>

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

        <Fold title="비밀번호 변경">
          <form
            className="grid gap-2 px-4 pb-4"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              act("password", async () => {
                await send("/api/password", Object.fromEntries(new FormData(form)));
                form.reset();
                router.refresh();
                return "비밀번호를 바꿨습니다. Face ID는 다시 등록해 주세요.";
              });
            }}
          >
            <input type="text" name="username" autoComplete="username" value="주식 알리미" readOnly hidden />
            <label className="text-xs text-muted">지금 비밀번호<input name="current" type="password" autoComplete="current-password" className="field mt-1" required /></label>
            <label className="text-xs text-muted">새 비밀번호 (6자 이상)<input name="next" type="password" autoComplete="new-password" minLength={6} className="field mt-1" required /></label>
            <button className={wide} disabled={busy}>{spin("password")}비밀번호 바꾸기</button>
          </form>
        </Fold>

        {/* 만료 7일 전부터만 보인다. 갱신한 날짜를 적어야 경고와 알림이 멈춘다 */}
        {expiry.days <= 7 && (
          <Card title="KB Open API 만료일" desc="KB증권에서 갱신한 뒤 새 만료일을 적어 주세요.">
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const date = new FormData(e.currentTarget).get("date");
                act("expiry", async () => {
                  await send("/api/expiry", { date });
                  router.refresh();
                  return "만료일을 저장했습니다.";
                });
              }}
            >
              <label className="text-xs text-muted">새 만료일<input name="date" type="date" className="field mt-1" defaultValue={expiry.date} required /></label>
              <button className="btn flex items-center gap-2" disabled={busy}>{spin("expiry")}만료일 저장</button>
            </form>
          </Card>
        )}

        <p className="num px-1 text-xs text-muted">버전 {process.env.NEXT_PUBLIC_VERSION} · {when(process.env.NEXT_PUBLIC_BUILD!)} 배포</p>
      </div>
    </main>
  );
}
