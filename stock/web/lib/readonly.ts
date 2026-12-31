/** GET /api/readonly/summary 의 내용. 저장해 둔 값만 읽어 만든다 (KB·AI 를 부르지 않는다) */
import { actionOf, chance } from "./brief";
import { kindOf } from "./universe";
import type { Learned } from "./learn";
import type { PushLog } from "./notify";
import type { Alert, Item, Position, Snapshot } from "./types";

export interface Stored {
  snapshot?: Snapshot | null;
  live?: { positions: Position[]; at: string } | null;
  positions?: Position[] | null;
  learn?: Learned | null;
  push_log?: PushLog[] | null;
}

const ORDER = { 매도: 0, 매수: 1, 보유: 2, 기다림: 3 } as const;

export function buildReadonlySummary(kv: Stored, alerts: Alert[], expiry: { date: string; days: number }, detail: boolean) {
  const snapshot = kv.snapshot ?? null;
  const bySymbol = new Map((snapshot?.items ?? []).map((i) => [i.symbol, i]));

  // 합계는 홈 화면(app/Dashboard.tsx)과 같다: 펀드를 뺀 보유 종목의 평가금액·원금 합
  const held = (kv.live?.positions ?? kv.positions ?? []).filter((p) => p.market !== "FUND");
  const value = held.reduce((s, p) => s + p.valueKrw, 0);
  const cost = held.reduce((s, p) => s + p.costKrw, 0);
  const qtyOf = new Map(held.map((p) => [p.symbol, p.qty]));

  const calls = (snapshot?.items ?? [])
    .filter((i) => i.signal?.weeks)
    // 보유 수량은 지금 잔고를 따른다 (분석한 뒤에 사고팔았을 수 있다)
    .map((i): Item => ({ ...i, qty: qtyOf.get(i.symbol) ?? 0, forecast: kv.learn?.now[i.symbol] }))
    .flatMap((item) => {
      const action = actionOf(item);
      return action ? [{ item, action }] : [];
    })
    .sort((a, b) => Number(b.item.qty > 0) - Number(a.item.qty > 0) || ORDER[a.action] - ORDER[b.action])
    .map(({ item, action }, rank) => {
      const s = item.signal!;
      const call = item.call!;
      const row = { symbol: item.symbol, name: item.name, market: item.market, kind: item.kind, qty: item.qty, action, phase: s.phase, rule: call.rule, short: call.short ?? null, why: call.why, week: call.week, price: s.price, day: s.day };
      if (!detail || rank >= 15) return row;
      const p = chance(item);
      return { ...row, news: (item.news ?? []).slice(0, 3), factors: item.factors ?? [], chance: { now: p.now ?? null, w4: p.w4 ?? null, w13: p.w13 ?? null } };
    });

  return {
    asOf: snapshot?.scannedAt ?? null,
    account: {
      liveAt: kv.live?.at ?? null,
      totalValueKrw: value,
      totalCostKrw: cost,
      profitKrw: value - cost,
      profitPct: cost > 0 ? (value / cost - 1) * 100 : null,
      positions: held.map((p) => ({ symbol: p.symbol, name: p.name, market: p.market, kind: kindOf(p.name), qty: p.qty, avgPrice: p.avgPrice, price: p.price ?? bySymbol.get(p.symbol)?.signal?.price ?? null, valueKrw: p.valueKrw, costKrw: p.costKrw })),
    },
    calls,
    markets: (snapshot?.markets ?? []).map((m) => ({ symbol: m.symbol, name: m.name, action: m.signal.action, phase: m.signal.phase })),
    macro: { fx: snapshot?.fx ?? null, rate: snapshot?.rate ?? null, oil: snapshot?.oil ?? null },
    alerts: [...alerts].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 10).map((a) => ({ id: a.id, title: a.title, body: a.body, created_at: a.created_at })),
    pushLog: (kv.push_log ?? []).slice(0, 5).map((l) => ({ id: l.id, at: l.at, title: l.title, sent: l.sent, devices: l.devices })),
    expiry,
  };
}
