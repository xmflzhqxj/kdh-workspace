import assert from "node:assert/strict";
import { test } from "node:test";
import { detect } from "../lib/events";
import { listed } from "../lib/insight";
import type { MarketEvent, News } from "../lib/types";

const news = (...titles: string[]) => titles.map((title): News => ({ title, link: "https://example.com", date: new Date().toISOString(), tone: 0, major: false }));

test("미국의 공습은 맞은 나라의 사건이 되고 우리 시장 대상이 아니다", () => {
  const [e, ...rest] = detect(news("미국, 쿠바 공습 단행 - 가나일보", "트럼프 지시로 쿠바 군사시설 폭격 - 다라신문", "미군, 쿠바 공습…F-35 투입 - 마바뉴스"), 3);
  assert.equal(rest.length, 0);
  assert.deepEqual([e.type, e.country, e.place, e.strike, e.war], ["major", "OTHER", "쿠바", true, undefined]);
});

test("비판하는 나라 이름이 앞에 있어도 맞은 나라로 적는다", () => {
  const [e] = detect(news("중국·러시아, 미국의 쿠바 공습 비난", "러시아 외무부 \"미국 쿠바 공습 규탄\"", "유엔서 맞선 미국…쿠바 공격 정당"), 3);
  assert.equal(e.place, "쿠바");
});

test("공습에 증시가 내렸다는 말이나 날마다 있는 다른 나라의 공습은 사건이 아니다", () => {
  assert.deepEqual(detect(news("미국 공습에 코스피 급락", "공습 소식에 뉴욕증시 하락", "미국발 공습 충격에 환율 급등"), 3), []);
  assert.deepEqual(detect(news("러시아, 우크라이나 키이우 공습", "러, 우크라 전력시설 폭격", "우크라이나 공습 피해 속출"), 3), []);
});

test("공습은 일주일 보이고 그 밖의 돌발 사건은 이틀만 보인다", () => {
  const e = { type: "major", country: "OTHER", title: "", link: "", since: "2026-12-28T00:00:00Z", last: "" } as MarketEvent;
  assert.equal(listed(e, "2026-12-31"), false);
  assert.equal(listed({ ...e, strike: true }, "2026-12-31"), true);
  assert.equal(listed({ ...e, strike: true }, "2027-01-04"), false);
});
