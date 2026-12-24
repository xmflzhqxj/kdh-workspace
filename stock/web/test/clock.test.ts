// npm test (tsx 로 .ts 를 바로 실행한다)
import assert from "node:assert/strict";
import test from "node:test";
import { due, isOpen, openNow } from "../lib/clock";

const at = (iso: string) => Date.parse(iso);

test("국내장 알림: 10:00~10:30 개장 뒤, 14:30~15:00 마감 전 (한국시간)", () => {
  assert.deepEqual(due(at("2026-12-16T01:00:00Z")), { market: "KR", slot: "open", date: "20261216" }); // 수 10:00 KST
  assert.deepEqual(due(at("2026-12-16T01:29:00Z"))?.slot, "open");
  assert.equal(due(at("2026-12-16T01:30:00Z")), null);
  assert.deepEqual(due(at("2026-12-16T05:30:00Z")), { market: "KR", slot: "close", date: "20261216" }); // 14:30 KST
  assert.equal(due(at("2026-12-16T04:59:00Z")), null);
});

test("미국장 알림은 서머타임에 따라 한국 시각이 한 시간 움직인다", () => {
  // 겨울(EST): 10:30 ET = 15:30 UTC, 15:00 ET = 20:00 UTC
  assert.deepEqual(due(at("2026-12-16T15:30:00Z")), { market: "US", slot: "open", date: "20261216" });
  assert.deepEqual(due(at("2026-12-16T20:00:00Z")), { market: "US", slot: "close", date: "20261216" });
  assert.equal(due(at("2026-12-16T14:30:00Z")), null); // 겨울에 14:30 UTC 는 아직 9:30 ET
  // 여름(EDT): 10:30 ET = 14:30 UTC, 15:00 ET = 19:00 UTC
  assert.deepEqual(due(at("2026-07-15T14:30:00Z")), { market: "US", slot: "open", date: "20260715" });
  assert.deepEqual(due(at("2026-07-15T19:00:00Z")), { market: "US", slot: "close", date: "20260715" });
});

test("서머타임이 시작하는 주(2026-03-08)에도 뉴욕 시각으로 맞는다", () => {
  assert.equal(due(at("2026-03-06T15:30:00Z"))?.market, "US"); // 금, 아직 EST
  assert.equal(due(at("2026-03-09T14:30:00Z"))?.market, "US"); // 월, 이미 EDT
  assert.equal(due(at("2026-03-09T15:30:00Z")), null); // EDT 에서 15:30 UTC 는 11:30 ET
});

test("주말에는 알림이 없다", () => {
  assert.equal(due(at("2026-12-19T01:00:00Z")), null); // 토 10:00 KST
  assert.equal(due(at("2026-12-20T15:30:00Z")), null); // 일 10:30 ET
});

test("정규장 시간과 닫힌 뒤 여유", () => {
  assert.equal(isOpen("KR", at("2026-12-16T00:00:00Z")), true); // 09:00 KST
  assert.equal(isOpen("KR", at("2026-12-15T23:59:00Z")), false); // 08:59 KST
  assert.equal(isOpen("KR", at("2026-12-16T06:31:00Z")), false); // 15:31 KST
  assert.equal(isOpen("KR", at("2026-12-16T06:31:00Z"), 20), true); // 여유 20분
  assert.equal(isOpen("US", at("2026-12-16T14:30:00Z")), true); // 9:30 ET
  assert.equal(isOpen("US", at("2026-12-16T14:29:00Z")), false);
  assert.equal(isOpen("KR", at("2026-12-19T01:00:00Z")), false); // 토
});

test("일본·해외 종목은 국내장 시각을 따르고, 미국 종목만 미국장을 따른다", () => {
  const winterKrMorning = at("2026-12-16T01:00:00Z");
  assert.equal(openNow("JP", winterKrMorning), true);
  assert.equal(openNow("US", winterKrMorning), false);
});
