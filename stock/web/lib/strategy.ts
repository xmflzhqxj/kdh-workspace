import { readFileSync } from "node:fs";
import path from "node:path";

export interface Config {
  trendWeeks: number; confirmWeeks: number; volUp: number; upWeeks: number; volBurst: number; a1Weeks: number;
  urgentSell: number; urgentBuy: number; rateMovePoint: number; oilMovePct: number; urgentDrop: number; urgentMaxPerDay: number; maxWeight: number; newsMinutes: number;
  eventHeadlines: number; spillDrop: number; spikeMove: number; reactionNews: number; reactionDrop: number;
  eventGood: string[]; eventBad: string[]; goodWords: string[]; badWords: string[]; majorWords: string[]; severeWords: string[];
}

/** 분석할 때마다 STRATEGY.md 를 읽는다. 설정 블록 = 판단 기준, "[ID] 문장" = 알림 근거. */
export function loadStrategy() {
  const text = readFileSync(path.join(process.cwd(), "STRATEGY.md"), "utf8");
  const json = text.match(/```json\s*([\s\S]*?)```/);
  if (!json) throw new Error("STRATEGY.md 에 설정(json) 블록이 없습니다.");
  const config = JSON.parse(json[1]) as Config;
  const rules: Record<string, string> = {};
  for (const m of text.matchAll(/^- \[([A-Z0-9-]+)\]\s+(.+?)\s*$/gm)) rules[m[1]] = m[2];
  return { text, config, rules };
}
