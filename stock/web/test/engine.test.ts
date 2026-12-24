import assert from "node:assert/strict";
import test from "node:test";
import { loadStrategy } from "../lib/strategy";
import { classify } from "../lib/engine";

const config = loadStrategy().config;

/** 주간 종가·거래량이 정해진 모양으로 이어지는 가짜 차트 */
function weeks(n: number, price: (i: number) => number, vol: (i: number) => number) {
  const monday = new Date(Date.UTC(2024, 0, 1));
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(monday.getTime() + i * 7 * 86400e3);
    const w = d.toISOString().slice(0, 10).replace(/-/g, "");
    return { w, c: price(i), v: vol(i), u: 3, d: 2 };
  });
}

test("꾸준히 오르는 차트는 상승 단계(A)", () => {
  const r = classify(weeks(80, (i) => 100 * 1.01 ** i, () => 1000), config);
  assert.ok(r);
  assert.equal(r!.phase[0], "A");
});

test("꾸준히 내리는 차트는 하락 단계(B)", () => {
  const r = classify(weeks(80, (i) => 200 * 0.99 ** i, () => 1000), config);
  assert.ok(r);
  assert.equal(r!.phase[0], "B");
});

test("12주보다 짧은 차트는 단계를 정하지 않는다", () => {
  assert.equal(classify(weeks(8, () => 100, () => 1000), config), null);
});
