"use client";

import Link, { useLinkStatus } from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { KB_UNUSED, KB_USED } from "@/lib/kbapi";
import type { Usage } from "@/lib/ai";
import type { Alert, Snapshot, Trade } from "@/lib/types";
import { ChevronLeft, Spinner } from "../icons";
import { money, monthDay, PhaseBar, registerFace, send, signed, subscribePush, tone, useTask, when, won } from "../shared";

interface Props {
  snapshot: Snapshot | null;
  alerts: Alert[];
  expiry: { date: string; days: number };
  calls: { date: string; n: number } | null;
  passkeyCount: number;
  ai: boolean;
  usage: Usage | null;
}

const NATION = { KR: "한국", US: "미국", JP: "일본", OTHER: "해외" } as const;
const TYPE = { cut: "금리 인하", hike: "금리 인상", major: "중대 변수" } as const;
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

export default function SettingsView({ snapshot, alerts, expiry, calls, passkeyCount, ai, usage }: Props) {
  const router = useRouter();
  const task = useTask();
  const { busy, run, message } = task;

  return (
    <main className="mx-auto max-w-2xl px-4 pb-16">
      <header className="sticky top-0 z-10 -mx-4 flex items-center gap-1 bg-canvas px-2 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <Link href="/" prefetch aria-label="뒤로" className="press relative flex h-11 w-11 items-center justify-center rounded-full">
          <BackIcon />
        </Link>
        <h1 className="text-lg font-bold">설정</h1>
      </header>

      <div className="space-y-3">
        {(busy || message) && (
          <p role="status" className="flex items-center gap-2 rounded-xl bg-card px-4 py-3 text-sm font-medium shadow-card">{busy && <Spinner />}{message}</p>
        )}

        <Card title="로그인과 알림" desc="알림은 평일에만, 장이 닫히기 1시간 전에 옵니다. 국내장 오후 2:30, 미국장 새벽 5:00(서머타임에는 4:00). 로그인은 1년에 한 번입니다.">
          <button className={`${wide} !bg-primary text-white`} disabled={busy} onClick={() => run(async () => { const r = await registerFace(); router.refresh(); return r; })}>
            Face ID 등록{passkeyCount ? ` (${passkeyCount}개 됨)` : ""}
          </button>
          <button className={wide} disabled={busy} onClick={() => run(subscribePush)}>이 기기에서 알림 받기</button>
          <button
            className={wide}
            disabled={busy}
            onClick={() => run(async () => {
              const r = await send("/api/push/test");
              return r.devices ? `${r.sent}대의 기기로 보냈습니다.` : "알림을 받는 기기가 없습니다. 먼저 '알림 받기'를 눌러 주세요.";
            })}
          >
            테스트 알림
          </button>
          <button
            className={wide}
            disabled={busy}
            onClick={() => run(async () => {
              const r = await send("/api/push/test?later=1");
              return r.devices ? "20초 뒤에 보냅니다. 지금 화면을 잠그고 기다려 주세요." : "알림을 받는 기기가 없습니다. 먼저 '알림 받기'를 눌러 주세요.";
            })}
          >
            잠금 화면 알림 시험 (20초 뒤)
          </button>
          <p className="text-xs leading-5 text-muted">
            화면이 잠겨 있어도 알림은 옵니다. 다만 무음이면 소리가 나지 않고, 수면·방해금지 같은 집중 모드에서는 가려집니다. 아이폰 설정 → 알림 → 주식에서 잠금 화면과 사운드를 켜고, 설정 → 집중 모드 → 수면 → 앱에 주식을 허용해 주세요.
          </p>
        </Card>

        {!!snapshot?.events?.length && (
          <Card title="타이밍에 반영 중인 사건" desc="뉴스를 잘못 읽은 것이면 무시할 수 있습니다.">
            <ul className="divide-y divide-line">
              {snapshot.events.map((ev) => (
                <li key={`${ev.type}:${ev.country}`} className="flex items-start justify-between gap-3 py-2.5">
                  <a href={ev.link} target="_blank" rel="noreferrer" className="press min-w-0 rounded text-sm leading-6">
                    <b>{NATION[ev.country]} {TYPE[ev.type]}</b>
                    <span className="block text-xs leading-5 text-muted">{ev.title}</span>
                  </a>
                  <button
                    type="button"
                    className="btn shrink-0"
                    disabled={busy}
                    onClick={() => confirm("잘못 읽은 사건이면 무시합니다. 무시할까요?") && run(async () => {
                      await send("/api/events", { type: ev.type, country: ev.country });
                      await send("/api/scan");
                      router.refresh();
                      return "무시했습니다.";
                    })}
                  >
                    무시
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}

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

        <Card title="AI 교차 판단" desc="수학 계산과 AI(무료 Gemini)가 따로 단계를 정하고, 다르면 AI를 따릅니다. 같은 방향에서는 단계 숫자가 내려가지 않습니다.">
          <p className="text-sm leading-6">
            {ai ? <b>켜져 있습니다.</b> : <><b>꺼져 있습니다.</b> Gemini API 키를 넣으면 켜집니다. 지금은 수학 계산만 씁니다.</>}
          </p>
          {usage && <p className="num text-xs leading-5 text-muted">{usage.date} 사용 {usage.n}번{usage.model ? ` · ${usage.model}` : ""}. 앱은 하루 100번에서 멈춥니다. 무료 한도는 하루 500번입니다.</p>}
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

        <Fold title="KB증권 API: 쓰는 것과 안 쓰는 것">
          <div className="space-y-4 px-4 pb-4 text-sm leading-6">
            <div>
              <h3 className="font-bold">쓰는 것 {KB_USED.length}개</h3>
              <ul className="mt-1 divide-y divide-line">
                {KB_USED.map(([tr, name]) => <li key={tr} className="py-1.5">{name} <span className="num text-xs text-muted">{tr}</span></li>)}
              </ul>
            </div>
            {KB_UNUSED.map((g) => (
              <div key={g.title}>
                <h3 className="font-bold text-muted">안 씀 · {g.title}</h3>
                <p className="text-xs leading-5 text-muted">{g.note}</p>
                <ul className="mt-1 divide-y divide-line">
                  {g.items.map(([tr, name]) => <li key={tr} className="py-1.5">{name} <span className="num text-xs text-muted">{tr}</span></li>)}
                </ul>
              </div>
            ))}
          </div>
        </Fold>

        <Fold title="비밀번호와 KB 연결">
          <div className="space-y-4 px-4 pb-4">
            <button
              className={wide}
              disabled={busy}
              onClick={() => run(async () => {
                const r = await send("/api/kb/check");
                return `KB 연결 정상. ${when(new Date(r.expiresAt).toISOString())}까지 유효.`;
              })}
            >
              KB 연결 확인
            </button>
            {calls && <p className="num text-xs leading-5 text-muted">KB 호출 {calls.date} 기준 {calls.n.toLocaleString("ko-KR")}회. KB는 한도와 사용량을 알려주지 않아 앱이 직접 센 값입니다.</p>}
            <form
              className="grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                run(async () => {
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
              <button className={wide} disabled={busy}>비밀번호 바꾸기</button>
            </form>
            <form
              className="flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const date = new FormData(e.currentTarget).get("date");
                run(async () => {
                  await send("/api/expiry", { date });
                  router.refresh();
                  return "만료일을 저장했습니다.";
                });
              }}
            >
              <label className="text-xs text-muted">KB Open API 만료일<input name="date" type="date" className="field mt-1" defaultValue={expiry.date} required /></label>
              <button className="btn" disabled={busy}>만료일 저장</button>
            </form>
          </div>
        </Fold>

        <Link href="/guide" className="press panel flex min-h-12 items-center px-4 font-bold">투자 지침 보기</Link>
        <p className="num px-1 text-xs text-muted">버전 {process.env.NEXT_PUBLIC_VERSION} · {when(process.env.NEXT_PUBLIC_BUILD!)} 배포</p>
      </div>
    </main>
  );
}
