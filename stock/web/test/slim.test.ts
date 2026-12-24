import assert from "node:assert/strict";
import test from "node:test";
import { slimItem } from "../lib/slim";
import type { Item } from "../lib/types";

const item = {
  symbol: "NVDA", name: "엔비디아", market: "US", qty: 1, kind: "stock", news: [{ title: "a" }], factors: [{ rule: "x" }], cautions: [],
  signal: { phase: "A1", price: 1, day: 2, weeks: [{ w: "1" }, { w: "2" }, { w: "3" }], days: [{ d: "1" }], month: { x: 1 }, holders: { y: 1 }, spark: Array.from({ length: 53 }, (_, i) => i) },
} as unknown as Item;

test("목록에 필요한 것은 남기고 큰 자료만 뺀다", () => {
  const s = slimItem(item);
  assert.equal(s.slim, true);
  assert.deepEqual(s.news, []);
  assert.equal(s.signal!.weeks.length, 1); // "분석 끝남" 표시로 쓰이므로 비우지 않는다
  assert.equal(s.signal!.spark.length, 14);
  assert.equal(s.signal!.phase, "A1");
  assert.equal(s.signal!.price, 1);
});

test("원본은 바뀌지 않는다 (알림·다른 화면이 같은 자료를 쓴다)", () => {
  slimItem(item);
  assert.equal(item.signal!.weeks.length, 3);
  assert.equal(item.news.length, 1);
  assert.equal(item.slim, undefined);
});
