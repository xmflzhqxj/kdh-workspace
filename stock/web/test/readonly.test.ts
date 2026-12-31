import assert from "node:assert/strict";
import test from "node:test";
import { buildReadonlySummary } from "../lib/readonly";

// 값은 모두 만든 것이다
const signal = { phase: "A1", action: "매수", price: 100, day: 1, weeks: [{}], weeksIn: 1 };
const item = (symbol: string, action: string) => ({ symbol, name: symbol, market: "US", kind: "stock", qty: 0, signal, call: { action, rule: "R", why: "w", week: "w1" }, news: [1, 2, 3, 4].map((n) => ({ title: `n${n}` })), factors: [] });
const pos = (symbol: string, market: string, valueKrw: number, costKrw: number) => ({ symbol, name: symbol, market, qty: 2, avgPrice: 1, price: null, valueKrw, costKrw });
const build = (detail: boolean) =>
  buildReadonlySummary(
    {
      snapshot: { scannedAt: "s", items: [item("AAA", "매수"), item("BBB", "매도"), item("CCC", "매도")], markets: [], fx: 1, rate: null, oil: null } as never,
      positions: [pos("BBB", "US", 150, 100), pos("FFF", "FUND", 999, 999)] as never,
    },
    [],
    { date: "2030-01-01", days: 1 },
    detail,
  );

test("합계는 펀드를 빼고, 보유한 것과 매도가 먼저", () => {
  const s = build(false);
  assert.equal(s.account.totalValueKrw, 150);
  assert.equal(s.account.profitKrw, 50);
  assert.equal(s.account.positions.length, 1);
  assert.equal(s.account.positions[0].price, 100);
  // 안 가진 종목의 "매도"는 "기다림"이 된다
  assert.deepEqual(s.calls.map((c) => [c.symbol, c.action]), [["BBB", "매도"], ["AAA", "매수"], ["CCC", "기다림"]]);
  assert.ok(!("news" in s.calls[0]));
});

test("detail=1 이면 뉴스 3개와 확률을 더한다", () => {
  const c = build(true).calls[0] as { news?: unknown[]; chance?: object };
  assert.equal(c.news?.length, 3);
  assert.ok(c.chance);
});
