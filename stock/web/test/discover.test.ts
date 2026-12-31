import assert from "node:assert/strict";
import { test } from "node:test";
import { asksDiscovery, candidates, mentionedIn, sameCompany, sectors } from "../lib/discover";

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
