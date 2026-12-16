/**
 * 알림 한 줄의 형식: "🔵매도 삼성전자 · B1 85% · 4주뒤 B1 60%"
 * 무슨 타이밍인지, 짧은 이름, 지금 단계일 확률, 4주 뒤에도 그 단계일 확률. 빨강=매수, 파랑=매도 (앱 화면과 같다).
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

const PHASES = ["A1", "A2", "A3", "B1", "B2", "B3"];

/** 지금 단계일 확률과 4·13주 뒤에도 그 단계일 확률. AI 답이 없으면 과거 통계(지금 확률은 없음) */
export function chance(item: Item) {
  const s = item.signal!;
  const k = PHASES.indexOf(s.phase);
  if (s.ai?.now) return { ai: true, now: s.ai.now[k], w4: s.ai.w4?.[k], w13: s.ai.w13?.[k] };
  const at = (h: number) => (item.forecast?.phase === s.phase ? item.forecast.odds.find((o) => o.h === h)?.probs[k] : undefined);
  return { ai: false, now: undefined, w4: at(4), w13: at(13) };
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

/** 알림 본문의 확률 줄 */
export function chanceLine(item: Item) {
  const s = item.signal!;
  const p = chance(item);
  return [p.now != null && `지금 ${s.phase} ${pct(p.now)}`, p.w4 != null && `4주 뒤에도 ${pct(p.w4)}`, p.w13 != null && `13주 뒤에도 ${pct(p.w13)}`].filter(Boolean).join(" · ") + (p.ai ? " (AI 판단)" : p.w4 != null ? " (과거 통계)" : "");
}

/** 알림 한 줄: "🔵매도 삼성전자 · B1 70% · 4주뒤 B1 60%" */
export function headline(item: Item, all: Item[]) {
  const s = item.signal!;
  // 단계보다 앞서는 상황(3-1장)이면 단계만 보고 헷갈리지 않게 표시한다
  const first = item.call?.rule.startsWith("X-") ? " · 뉴스·금리 우선" : "";
  const p = chance(item);
  const now = p.now != null ? `${s.phase} ${pct(p.now)}` : `${s.phase} ${stayed(s)}`;
  const later = p.w4 != null ? ` · 4주뒤 ${s.phase} ${pct(p.w4)}` : "";
  return `${MARK[actionOf(item) ?? "기다림"]} ${nameAmong(item, all)} · ${now}${later}${first}`;
}
