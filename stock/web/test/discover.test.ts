import assert from "node:assert/strict";
import { test } from "node:test";
import { asksDiscovery, candidates, chosen, mentionedIn, route, sameCompany, sectors } from "../lib/discover";
import { largest } from "../lib/themes";

test("기업 찾기 물음을 가린다", () => {
  assert.ok(asksDiscovery("방산주나 조선주에서 전세계적으로 뛰어난 기업이 뭐냐"));
  assert.ok(asksDiscovery("원전 관련주 알려줘"));
  assert.ok(asksDiscovery("국내 방산 기업 알려줘"));
  assert.deepEqual(sectors("방산주나 조선주에서 뛰어난 기업"), ["방산", "조선"]);
  for (const q of ["지금 사거나 팔 것이 있어?", "내 종목 중 좋은 거 있어?", "SK하이닉스 최근 뉴스가 주가에 반영됐어?", "다음 실적발표는 언제야?"]) assert.equal(asksDiscovery(q), false, q);
});

test("AI 답의 후보 줄을 떼고, 코드 모양이 아닌 것은 버린다", () => {
  const r = candidates("록히드마틴이 앞섭니다.\n후보: KR|012450|한화에어로스페이스; US|LMT|Lockheed Martin; US|BAE Systems|BAE; EU|RHM|Rheinmetall");
  assert.equal(r.text, "록히드마틴이 앞섭니다.");
  assert.deepEqual(r.list.map((c) => c.code), ["012450", "LMT"]);
  assert.deepEqual(candidates("후보 줄이 없는 답").list, []);
  const bare = candidates("강점 설명.\n\nKR|012450|한화에어로스페이스; US|LMT|Lockheed Martin ");
  assert.equal(bare.text, "강점 설명.");
  assert.equal(bare.list.length, 2);
});

test("답 글에 없는 국내 회사는 붙이지 않는다", () => {
  const list = [{ market: "KR" as const, code: "010130", name: "고려아연" }, { market: "KR" as const, code: "329180", name: "HD현대중공업" }];
  assert.deepEqual(mentionedIn("HD현대중공업이 앞섭니다", list).map((c) => c.code), ["329180"]);
});

test("이름이 다르면 같은 회사로 보지 않는다", () => {
  assert.ok(sameCompany("Lockheed Martin", "Lockheed Martin Corporation"));
  assert.ok(sameCompany("Huntington Ingalls Industries", "Huntington Ingalls Industries, Inc."));
  assert.ok(sameCompany("HD현대중공업", "HD현대중공업"));
  assert.equal(sameCompany("BAE Systems", "Boeing Company"), false);
  assert.equal(sameCompany("Lockheed Martin", ""), false);
});

test("AI 의 분류 답에서 분야와 목록에 있는 것만 읽는다", () => {
  const names = ["화장품", "방위산업/전쟁 및 테러", "우주항공과국방"];
  const ind = ["aerospace-defense", "leisure"];
  assert.deepEqual(route("분야: 국방\n묶음: 우주항공과 국방; 없는 묶음\n해외: aerospace-defense; 지어낸업종", names, ind), { topics: ["국방"], groups: ["우주항공과국방"], industries: ["aerospace-defense"] });
  assert.deepEqual(route("분야: 방위산업\n묶음: 방위산업\n해외: 없음", names, ind)?.groups, ["방위산업/전쟁 및 테러"]);
  assert.deepEqual(route("분야: 장난감\n묶음: 없음\n해외: leisure", names, ind), { topics: ["장난감"], groups: [], industries: ["leisure"] });
  assert.equal(route("아니오", names, ind), null);
});

test("고른 줄은 글에서 떼고 검색한 목록에 있는 것만 남긴다. 줄이 비면 글에 나온 것만", () => {
  const stocks = [{ name: "골프존홀딩스" }, { name: "오로라" }];
  const r = chosen("설명입니다.\n국내: 오로라; 지어낸회사", "국내", stocks, (s) => s.name);
  assert.deepEqual([r.text, r.list.map((s) => s.name)], ["설명입니다.", ["오로라"]]);
  assert.deepEqual(chosen("오로라가 있습니다\n국내:", "국내", stocks, (s) => s.name).list.map((s) => s.name), ["오로라"]);
  assert.deepEqual(chosen("맞는 회사가 없습니다", "국내", stocks, (s) => s.name).list, []);
  assert.equal(chosen("설명\n국내: 오로라", "국내", [], (s: { name: string }) => s.name).text, "설명");
});

test("분야의 종목은 시가총액 큰 순으로, ETF 와 우선주는 뺀다", () => {
  const s = (itemCode: string, marketValueRaw: string, stockEndType = "stock") => ({ itemCode, stockName: itemCode, marketValueRaw, stockEndType });
  assert.deepEqual(largest([s("000010", "1"), s("000020", "3"), s("000025", "9"), s("000030", "5", "etf")], 5).map((m) => m.code), ["000020", "000010"]);
});
