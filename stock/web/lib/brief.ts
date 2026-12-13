/**
 * 알림 한 줄의 형식: "🔵매도 삼성전자 · B1 8주째"
 * 무슨 타이밍인지, 짧은 이름, 지금 단계, 그 단계가 이어진 기간. 빨강=매수, 파랑=매도 (앱 화면과 같다).
 */
import { shown } from "./engine";
import type { Item, Signal } from "./types";

const BRAND = /^(KODEX|TIGER|RISE|KBSTAR|ACE|KINDEX|SOL|PLUS|ARIRANG|HANARO|KOSEF|KIWOOM|TIMEFOLIO|TIME|KoAct|WON|1Q|FOCUS|BNK|ROUNDHILL|GLOBAL X)\s+/i;

/** ETF 는 운용사 이름과 군더더기를 뺀 핵심만. "KODEX 미국나스닥100" → "나스닥" */
export function shortName(i: Pick<Item, "name" | "kind">) {
  const plain = i.name.replace(/\s*\([^)]*\)/g, "").trim() || i.name;
  if (i.kind !== "etf") return plain;
  const core = plain
    .replace(BRAND, "")
    .replace(/^미국\s*(?=.{2})/, "")
    .replace(/^200$/, "코스피200")
    .replace(/(나스닥)100$|(코스닥)150$|(다우존스)30$/, "$1$2$3");
  return core || plain;
}

/** 줄인 이름이 겹치는 종목은 운용사를 남겨 구분한다 */
function nameAmong(item: Item, all: Item[]) {
  const short = shortName(item);
  return all.some((o) => o.symbol !== item.symbol && shortName(o) === short) ? item.name : short;
}

/** 지금 단계가 이어진 기간. AI 판단이 수학 계산과 다른 주는 수학 쪽 주 수를 쓸 수 없다 */
export const stayed = (s: Signal) => (!s.math || s.phase === s.math ? `${s.weeksIn}주째` : s.ai?.before === s.phase ? "2주 이상" : "이번 주 AI 판단");

export const actionOf = (i: Item) => (i.signal && i.call ? shown(i.call.action, i.qty > 0) : null);
const MARK = { 매수: "🔴매수", 매도: "🔵매도", 보유: "⚪보유", 기다림: "⚪기다림" } as const;

export function headline(item: Item, all: Item[]) {
  const s = item.signal!;
  // 단계보다 앞서는 상황(3-1장)이면 단계만 보고 헷갈리지 않게 표시한다
  const first = item.call?.rule.startsWith("X-") ? " · 뉴스·금리 우선" : "";
  return `${MARK[actionOf(item) ?? "기다림"]} ${nameAmong(item, all)} · ${s.phase} ${stayed(s)}${first}`;
}
