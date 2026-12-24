import assert from "node:assert/strict";
import test from "node:test";
import { loadStrategy } from "../lib/strategy";
import { urgentOf } from "../lib/urgent";
import type { Item } from "../lib/types";

const c = loadStrategy().config;
const open = Date.parse("2026-12-16T02:00:00Z"); // 수 11:00 KST, 국내장 열림
const item = (over: Partial<Item>): Item =>
  ({ symbol: "005930", name: "삼성전자", market: "KR", qty: 3, avgPrice: null, price: 1, valueKrw: 1, costKrw: 1, kind: "stock", signal: { day: -1 }, news: [], cautions: [], ...over }) as unknown as Item;

test("보유 종목이 장중 7% 넘게 떨어지면 급한 알림", () => {
  const list = urgentOf([item({ signal: { day: -7.5 } as Item["signal"] })], c, open);
  assert.equal(list.length, 1);
  assert.equal(list[0].kind, "drop");
});

test("조금 떨어졌거나 보유하지 않았으면 조용하다", () => {
  assert.equal(urgentOf([item({ signal: { day: -3 } as Item["signal"] })], c, open).length, 0);
  assert.equal(urgentOf([item({ qty: 0, signal: { day: -9 } as Item["signal"] })], c, open).length, 0);
});

test("장이 닫혀 있으면 급락도 알리지 않는다 (다음 정해진 시각에 포함)", () => {
  const night = Date.parse("2026-12-16T12:00:00Z"); // 21:00 KST
  assert.equal(urgentOf([item({ signal: { day: -9 } as Item["signal"] })], c, night).length, 0);
});

test("중대한 뉴스가 둘 이상 있으면 급한 알림", () => {
  const news = [{ title: "삼성전자 횡령 혐의 압수수색" }, { title: "삼성전자 임원 배임 의혹" }] as Item["news"];
  const list = urgentOf([item({ news })], c, open);
  assert.equal(list[0]?.kind, "severe");
});
