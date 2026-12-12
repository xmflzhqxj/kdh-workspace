/**
 * AI 교차 판단 (무료 Gemini). 수학 계산(engine.classify)과 따로, 같은 차트 수치와 지침 표를 AI 에게 주고 단계를 묻는다.
 * 같으면 그대로, 다르면 AI 판단을 쓴다. 키(GEMINI_API_KEY)가 없거나 실패하면 수학 계산만 쓴다.
 * 보내는 것: 종목 이름, Yahoo 주간 종가와 거래량 배수. KB 에서 받은 값(잔고·시세)은 보내지 않는다.
 */
import { db } from "./db";
import { actionFor, completeWeeks } from "./engine";
import type { Config } from "./strategy";
import type { Phase, Signal, WeekBar } from "./types";

export interface AiCall {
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
const BATCH = 8; // 한 번의 분석에서 새로 묻는 종목 수 (무료 한도)

const median = (a: number[]) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 1;

/** 지침 문서에서 단계 표와 단계별 설명만. 수학 계산 방법은 빼야 AI 가 따로 판단한다. */
export function guideFor(strategy: string) {
  const from = strategy.indexOf("## 3.");
  const to = strategy.indexOf("단계는 종목마다", from);
  const rules = strategy.split(/\r?\n/).filter((l) => /^- \[(C-|V-|LAW)/.test(l));
  return `${strategy.slice(from, to)}\n${rules.join("\n")}`;
}

/** AI 에게 줄 수치: 최근 26주의 [주 시작일, 종가, 평소 대비 거래량 배수] */
export function facts(weeks: WeekBar[]) {
  const usual = median(weeks.slice(-52).map((w) => w.v).filter((v) => v > 0)) || 1;
  return weeks.slice(-26).map((w) => [w.w, Math.round(w.c * 100) / 100, Math.round((w.v / usual) * 100) / 100]);
}

export async function ask(guide: string, list: { symbol: string; name: string; weeks: unknown }[]) {
  const key = process.env.GEMINI_API_KEY;
  if (!key || !list.length) return [];
  const prompt = `너는 아래 투자 지침의 단계 표로 주식의 단계를 판정한다. 주어진 수치만 쓰고, 뉴스·기억·추측을 보태지 마라.
weeks 는 [주 시작일(YYYYMMDD), 주말 종가, 평소(1년 중앙값) 대비 거래량 배수] 이고 오래된 것부터다.
최근 4주를 그 전 4주와 견주고 긴 흐름을 함께 보아, 종목마다 A1·A2·A3·B1·B2·B3 중 하나를 고른다.
reason 은 근거 수치(날짜, 등락, 거래량 배수)를 넣은 한국어 한 문장이다. 주식 소유자 수처럼 수치에 없는 것은 말하지 마라.

[지침]
${guide}

[수치]
${JSON.stringify(list)}`;
  try {
    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0,
          responseMimeType: "application/json",
          responseSchema: {
            type: "ARRAY",
            items: { type: "OBJECT", properties: { symbol: { type: "STRING" }, phase: { type: "STRING", enum: PHASES }, reason: { type: "STRING" } }, required: ["symbol", "phase", "reason"] },
          },
        },
      }),
      signal: AbortSignal.timeout(25000),
    });
    const text = (await res.json())?.candidates?.[0]?.content?.parts?.[0]?.text;
    const out = JSON.parse(text) as { symbol: string; phase: Phase; reason: string }[];
    return out.filter((r) => PHASES.includes(r.phase) && r.reason);
  } catch {
    return [];
  }
}

/** 저장해 둔 AI 판단을 적용한다. math 에 수학 결과를 남겨 두므로 여러 번 불러도 같다. */
export function apply(signal: Signal, ai: AiCall | undefined, c: Config): Signal {
  const math = signal.math ?? signal.phase;
  const mine = ai && ai.week === signal.week ? ai : undefined;
  const phase = mine?.phase ?? math;
  // 수학과 다른 A1 은 AI 가 2주 연속 A1 일 때만 매수로 본다
  const weeksIn = phase === math ? signal.weeksIn : mine?.before === phase ? c.a1Weeks : 1;
  return { ...signal, math, phase, ai: mine && { phase: mine.phase, reason: mine.reason }, action: actionFor(phase, weeksIn, c) };
}

/** 이번 주 판단이 없는 종목을 모아 묻고(보유 종목부터), 모두에 적용한다. */
export async function crossCheck(items: Target[], strategy: string, c: Config, owned: (i: Target) => boolean) {
  const cache = (await db.get<Record<string, AiCall>>("ai")) ?? {};
  if (process.env.GEMINI_API_KEY) {
    const wanted = items.filter((i) => cache[i.symbol]?.week !== i.signal.week).sort((a, b) => Number(owned(b)) - Number(owned(a))).slice(0, BATCH);
    const list = [];
    for (const i of wanted) {
      const stored = await db.get<{ weeks: WeekBar[] }>(`hist:${i.symbol}`);
      if (stored) list.push({ symbol: i.symbol, name: i.name, weeks: facts(completeWeeks(stored.weeks, i.market)) });
    }
    const answers = await ask(guideFor(strategy), list);
    for (const a of answers) {
      const item = wanted.find((i) => i.symbol === a.symbol);
      if (item) cache[a.symbol] = { week: item.signal.week, phase: a.phase, reason: a.reason.slice(0, 200), before: cache[a.symbol]?.phase };
    }
    if (answers.length) await db.set("ai", cache);
  }
  for (const i of items) i.signal = apply(i.signal, cache[i.symbol], c);
}
