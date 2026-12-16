/**
 * AI 교차 판단 (무료 Gemini). 수학 계산(engine.classify)과 따로, 같은 차트에서 뽑은 지표와 지침 표를 AI 에게 주고 단계를 묻는다.
 * 같으면 그대로, 다르면 AI 판단을 쓴다. 키(GEMINI_API_KEY)가 없거나 실패하면 수학 계산만 쓴다.
 * 보내는 것: 종목 이름, Yahoo 주간 시세에서 계산한 비율. KB 에서 받은 값(잔고·시세)은 보내지 않는다.
 */
import { generate } from "./ai";
import { db } from "./db";
import { actionFor, completeWeeks } from "./engine";
import type { Config } from "./strategy";
import type { Phase, Signal, WeekBar } from "./types";

const BASIS = 2; // AI 에게 묻는 기준을 바꾸면 올린다. 예전 기준의 답은 버리고 다시 묻는다

export interface AiCall {
  basis?: number;
  week: string; // 판단에 쓴 마지막 완료 주. 주가 바뀔 때만 다시 묻는다
  phase: Phase;
  reason: string;
  before?: Phase; // 그 전 주의 AI 판단 (A1 확인용)
}

export interface Target {
  symbol: string;
  name: string;
  market: string;
  signal: Signal;
}

const PHASES = ["A1", "A2", "A3", "B1", "B2", "B3"];
const BATCH = 12; // 한 번 물을 때 종목 수. 45종목이면 주에 4번

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 1;

/** 지침 문서에서 단계 표와 단계별 설명만. 수학 계산 방법은 빼야 AI 가 따로 판단한다. */
export function guideFor(strategy: string) {
  const from = strategy.indexOf("## 3.");
  const to = strategy.indexOf("단계는 종목마다", from);
  const rules = strategy.split(/\r?\n/).filter((l) => /^- \[(C-|V-|LAW)/.test(l));
  return `${strategy.slice(from, to)}\n${rules.join("\n")}`;
}

const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
const day = (w: string) => Date.parse(`${w.slice(0, 4)}-${w.slice(4, 6)}-${w.slice(6, 8)}`);
const weeksBetween = (a: string, b: string) => Math.round((day(b) - day(a)) / (7 * 86400e3));
const r2 = (x: number) => Math.round(x * 100) / 100;

/** AI 에게 줄 지표: 4주씩 세 구간의 가격·거래량과 긴 흐름. 원자료를 그대로 주면 답이 흔들린다 */
export function facts(weeks: WeekBar[]) {
  const n = weeks.length;
  const usual = median(weeks.slice(-52).map((w) => w.v).filter((v) => v > 0)) || 1;
  const part = (end: number) => {
    const s = weeks.slice(end - 4, end);
    return {
      가격변화pct: r2((s[3].c / weeks[end - 5].c - 1) * 100),
      거래량_평소대비: r2(avg(s.map((w) => w.v)) / usual),
      가장많은주_평소대비: r2(Math.max(...s.map((w) => w.v)) / usual),
    };
  };
  const [now, before, earlier] = [part(n), part(n - 4), part(n - 8)];
  // 주말 종가가 20주 평균 위(+)·아래(-)에 몇 주 연속 있는지, 그리고 그 전에 확인된 방향
  let run = 0;
  let confirmed = "";
  for (let k = 8; k < n; k++) {
    const side = Math.sign(weeks[k].c - avg(weeks.slice(Math.max(0, k - 19), k + 1).map((w) => w.c)));
    run = side && Math.sign(run) === side ? run + side : side;
    if (Math.abs(run) >= 4) confirmed = run > 0 ? "A" : "B";
  }
  return {
    "20주평균_위아래_연속주": run,
    직전_방향: confirmed,
    최근4주_평소의1_2배_넘은_주수: weeks.slice(-4).filter((w) => w.v >= 1.2 * usual).length,
    최근4주: now,
    그전4주: before,
    그앞4주: earlier,
    최근4주_거래량_그전대비: r2(now.거래량_평소대비 / (before.거래량_평소대비 || 1)),
    가격_26주변화pct: r2((weeks[n - 1].c / weeks[Math.max(0, n - 27)].c - 1) * 100),
    가격_52주최고대비pct: r2((weeks[n - 1].c / Math.max(...weeks.slice(-52).map((w) => w.c)) - 1) * 100),
  };
}

export async function ask(guide: string, list: object[]) {
  if (!list.length) return [];
  const prompt = `너는 아래 투자 지침의 단계 표로 주식의 단계를 판정한다. 주어진 지표만 쓰고 뉴스·기억·추측을 보태지 마라.
판정 순서: 1) 방향: 20주평균_위아래_연속주가 +4 이상이면 A, -4 이하면 B. 그 사이면 직전_방향을 따른다.
2) 거래량: 최근 4주 평균이 평소의 2배 이상(최근4주.거래량_평소대비 >= 2)이면 3단계, 평소의 1.2배 이상인 주가 최근 4주 중 3주 이상이면 2단계, 아니면 1단계.
reason 은 지표의 수치를 넣은 한국어 한 문장이다. 소유자 수처럼 지표에 없는 것은 말하지 마라.
답은 JSON 배열 [{"symbol":"","phase":"","reason":""}] 만 출력한다.

[지침]
${guide}

[지표]
${JSON.stringify(list)}`;
  const text = await generate(prompt, { responseMimeType: "application/json" });
  try {
    const out = JSON.parse(text ?? "[]") as { symbol: string; phase: Phase; reason: string }[];
    return out.filter((r) => PHASES.includes(r.phase) && r.reason);
  } catch {
    return [];
  }
}

/** 저장해 둔 AI 판단을 적용한다. math 에 수학 결과를 남겨 두므로 여러 번 불러도 같다. */
export function apply(signal: Signal, ai: AiCall | undefined, c: Config): Signal {
  const math = signal.math ?? signal.phase;
  const mine = ai && ai.week === signal.week ? ai : undefined;
  // [지침 4번] 한 방향 안에서 숫자는 내려오지 않는다. AI 는 지난 단계를 모르고 지금 거래량만 보므로 여기서 지킨다
  let phase = mine?.phase ?? math;
  for (const floor of [math, mine?.before]) if (floor && floor[0] === phase[0] && floor > phase) phase = floor;
  if (phase === "B3" && math !== "B3") phase = "B2"; // 매수가 걸린 B3 는 보수적으로: AI 만으로는 올리지 않는다
  // 방향은 수학 판정을 따른다. AI 도 같은 지표와 규칙으로 방향을 정하므로 다르면 잘못 읽은 것이다
  if (phase[0] !== math[0]) phase = math;
  // 한 칸씩: 수학이 이번 주에 바뀌었으면(방향 전환 포함) 그보다 앞서지 않고, 그 밖에도 한 칸까지만 앞선다
  const cap = Number(math[1]) + (signal.weeksIn > 1 ? 1 : 0);
  if (Number(phase[1]) > cap) phase = `${phase[0]}${cap}` as Phase;
  // 수학과 다른 A1 은 AI 가 2주 연속 A1 일 때만 매수로 본다
  const weeksIn = phase === math ? signal.weeksIn : mine?.before === phase ? c.a1Weeks : 1;
  return { ...signal, math, phase, ai: mine && { phase: mine.phase, reason: mine.reason, before: mine.before }, action: actionFor(phase, weeksIn, c) };
}

/**
 * 이번 주 판단이 없는 종목을 모두 묻고(보유 종목부터) 적용한다. 나눠서 다음 분석에 물으면 그 사이 수학 판단으로 돌아가 알림이 뒤집힌다.
 * first: AI 판단이 처음 붙은 종목. pending: 지난주 판단은 있는데 이번 주 것을 아직 못 받은 종목(알림을 미룬다).
 */
export async function crossCheck(items: Target[], strategy: string, c: Config, owned: (i: Target) => boolean) {
  const first = new Set<string>();
  const pending = new Set<string>();
  const saved = (await db.get<Record<string, AiCall>>("ai")) ?? {};
  const cache = Object.fromEntries(Object.entries(saved).filter(([, a]) => a.basis === BASIS));
  if (process.env.GEMINI_API_KEY) {
    const wanted = items.filter((i) => cache[i.symbol]?.week !== i.signal.week).sort((a, b) => Number(owned(b)) - Number(owned(a)));
    let added = false;
    for (let at = 0; at < wanted.length; at += BATCH) {
      const batch = wanted.slice(at, at + BATCH);
      const list: object[] = [];
      for (const i of batch) {
        const stored = await db.get<{ weeks: WeekBar[] }>(`hist:${i.symbol}`);
        const weeks = stored ? completeWeeks(stored.weeks, i.market) : [];
        if (weeks.length >= 14) list.push({ symbol: i.symbol, name: i.name, ...facts(weeks) });
      }
      if (!list.length) continue;
      const answers = await ask(guideFor(strategy), list);
      if (!answers.length) break; // 한도나 오류. 다음 분석 때 다시
      for (const a of answers) {
        const item = batch.find((i) => i.symbol === a.symbol);
        if (!item) continue;
        if (!cache[a.symbol]) first.add(a.symbol);
        cache[a.symbol] = { basis: BASIS, week: item.signal.week, phase: a.phase, reason: a.reason.slice(0, 200), before: cache[a.symbol]?.phase };
        added = true;
      }
    }
    if (added) await db.set("ai", cache);
    for (const i of items) {
      const last = cache[i.symbol]?.week;
      if (last && last !== i.signal.week && weeksBetween(last, i.signal.week) === 1) pending.add(i.symbol);
    }
  }
  for (const i of items) i.signal = apply(i.signal, cache[i.symbol], c);
  return { first, pending };
}
