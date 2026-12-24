import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import type { Agents, Learned } from "@/lib/learn";
import type { Reaction } from "@/lib/reaction";
import type { Detail } from "@/lib/slim";
import type { Snapshot } from "@/lib/types";

/** 종목을 펼칠 때 받는 큰 자료 (lib/slim.ts). 읽는 값은 모든 종목이 같아서 잠깐 기억해 둔다 */
let memo: { at: number; kv: Record<string, unknown> } | null = null;

export async function GET(req: Request) {
  const symbol = new URL(req.url).searchParams.get("symbol") ?? "";
  if (!/^[0-9A-Za-z.\-^]{1,12}$/.test(symbol)) return NextResponse.json({ error: "종목 코드가 올바르지 않습니다." }, { status: 400 });
  if (!memo || Date.now() - memo.at > 15e3) memo = { at: Date.now(), kv: await db.getMany(["snapshot", "learn", "react", "agents"]) };
  const { snapshot, learn, react, agents } = memo.kv as { snapshot?: Snapshot | null; learn?: Learned | null; react?: Record<string, Reaction> | null; agents?: Agents | null };
  const item = snapshot?.items.find((i) => i.symbol === symbol);
  if (!item) return NextResponse.json({ error: "분석에 없는 종목입니다." }, { status: 404 });
  const detail: Detail = { signal: item.signal, news: item.news, factors: item.factors, forecast: learn?.now[symbol], reaction: react?.[symbol], agent: agents?.[symbol] };
  return NextResponse.json(detail, { headers: { "Cache-Control": "no-store" } });
}
