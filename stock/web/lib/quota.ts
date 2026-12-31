/**
 * 상담 채팅의 AI 배분. 무료 한도는 모델마다 따로이고 태평양 시간 자정에 새로 시작한다 (한 달이 아니라 하루).
 * 질 좋은 Flash(하루 20회)를 먼저 쓰고, 다 쓰면 Flash Lite(하루 500회)로 넘긴다.
 * 단계 판정(lib/ai.ts)은 3.1 Flash Lite 를 먼저 쓰므로, 채팅은 3.5 Flash Lite 를 먼저 써서 서로 뺏지 않는다.
 * 분석과 동시에 저장해도 덮어쓰지 않게 판정 사용량(ai_usage)과 따로 저장한다.
 */
import { db } from "./db";

export const CHAT_DAILY = 200;
const PER_MINUTE = 10; // 무료 등급의 분당 한도(Flash 5, Lite 15)보다 여유 있게
export const CHAT_MODELS = [
  { name: "gemini-3.6-flash", daily: 20 }, // 3.7·3.8 Flash 는 무료 등급에서 40초 넘게 걸려 쓰지 않는다 (2026-12-14 측정, 3.6 은 6초)
  { name: "gemini-3.5-flash-lite", daily: 200 },
  { name: "gemini-3.1-flash-lite", daily: 100 }, // 나머지는 단계 판정 몫
];

export interface ChatUsage {
  date: string;
  n: number;
  by: Record<string, number>;
  rest: Record<string, number>; // 모델이 거절하면 그때까지 쉰다
  recent: number[];
}

export const quotaDay = (at = Date.now()) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(at);

export function usable(u: ChatUsage, now = Date.now()) {
  return CHAT_MODELS.filter((m) => (u.by[m.name] ?? 0) < m.daily && (u.rest[m.name] ?? 0) <= now);
}

/** light: 분야 가리기 같은 짧은 일. 가벼운 모델만 쓰고 채팅 답변 횟수에는 세지 않는다 */
export async function chatGenerate(prompt: string, { light = false, until: deadline = Infinity } = {}): Promise<{ text: string; model: string; left: number } | { text: null; reason: string; left: number }> {
  const key = process.env.GEMINI_API_KEY;
  const date = quotaDay();
  const saved = await db.get<ChatUsage>("ai_chat");
  const u: ChatUsage = saved?.date === date ? saved : { date, n: 0, by: {}, rest: {}, recent: [] };
  const left = () => Math.max(0, CHAT_DAILY - u.n);
  if (!key) return { text: null, reason: "AI 키가 없어", left: 0 };
  if (!left()) return { text: null, reason: "오늘 채팅 AI 사용량을 다 써서", left: 0 };
  u.recent = u.recent.filter((t) => Date.now() - t < 60e3);
  if (!light && u.recent.length >= PER_MINUTE) return { text: null, reason: "1분에 물을 수 있는 횟수를 넘어(1분 뒤 다시)", left: left() };

  const until = Math.min(deadline, Date.now() + (light ? 8e3 : 40e3)); // 화면이 기다리는 한도. light 는 모두 합쳐 8초
  let out: { text: string; model: string } | null = null;
  for (const m of usable(u).filter((m) => !light || m.name.includes("lite"))) {
    const wait = Math.min(22e3, until - Date.now());
    if (wait < 5e3) break;
    u.by[m.name] = (u.by[m.name] ?? 0) + 1;
    if (!light) u.recent.push(Date.now());
    try {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m.name}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        // 생각을 길게 하면 무료 등급에서 20초를 넘긴다
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { temperature: 0.2, thinkingConfig: { thinkingLevel: "low" } } }),
        signal: AbortSignal.timeout(wait),
      });
      const json = await res.json();
      const text: string | undefined = json?.candidates?.[0]?.content?.parts?.filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? "").join("");
      if (text?.trim()) {
        out = { text: text.trim(), model: m.name };
        break;
      }
      // 429: 분·하루 한도. 그 밖의 오류도 잠깐 쉬고 다음 모델로
      u.rest[m.name] = Date.now() + (res.status === 429 ? 10 * 60e3 : 60e3);
    } catch {
      u.rest[m.name] = Date.now() + 60e3;
    }
  }
  if (out && !light) u.n++;
  await db.set("ai_chat", u);
  return out ? { ...out, left: left() } : { text: null, reason: "AI 가 지금 답하지 않아", left: left() };
}
