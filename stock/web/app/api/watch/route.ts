import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { readSignal } from "@/lib/history";
import { kbSession } from "@/lib/kb";
import { fetchSeries } from "@/lib/market";
import { loadStrategy } from "@/lib/strategy";
import type { Watch } from "@/lib/types";

export const maxDuration = 60;

const list = async () => (await db.get<Watch[]>("watch")) ?? [];

/** 관심 종목 추가. 국내 6자리·미국 티커는 KB 에서, 일본 4자리는 Yahoo 에서 확인한다. */
export async function POST(req: Request) {
  const b = await req.json();
  const symbol = String(b.symbol ?? "").trim().toUpperCase();
  const name = String(b.name ?? "").trim().slice(0, 40);
  if (!/^[0-9A-Z.]{1,8}$/.test(symbol)) return NextResponse.json({ error: "종목 코드를 확인해 주세요." }, { status: 400 });
  try {
    let found: Pick<Watch, "market" | "name" | "exch"> | null;
    if (/^\d{4}$/.test(symbol)) {
      found = (await fetchSeries(`${symbol}.T`, "1mo").catch(() => null)) ? { market: "JP", name: symbol } : null;
    } else {
      const kb = await kbSession();
      found = await kb.lookup(symbol);
      await kb.saveCount();
    }
    if (!found) return NextResponse.json({ error: "찾지 못했습니다. 코드를 확인해 주세요." }, { status: 400 });
    const current = await list();
    await db.set("watch", [...current.filter((w) => w.symbol !== symbol), { symbol, ...found, name: name || found.name, group: "직접 추가" }]);
    // 추가하는 자리에서 전체 과거 일봉을 DB 에 넣는다. 못 받으면 다음 분석 때 다시 한다
    await readSignal(symbol, found.market, loadStrategy().config).catch(() => null);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}

export async function DELETE(req: Request) {
  const symbol = new URL(req.url).searchParams.get("symbol");
  await db.set("watch", (await list()).filter((w) => w.symbol !== symbol));
  return NextResponse.json({ ok: true });
}
