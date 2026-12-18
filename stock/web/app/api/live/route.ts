import { NextResponse } from "next/server";
import { after } from "next/server";
import { db } from "@/lib/db";
import { kbSession, type Quote } from "@/lib/kb";
import { moveSold } from "@/lib/sold";
import type { Position } from "@/lib/types";

export const maxDuration = 30;

interface Ref {
  symbol: string;
  name?: string;
  market: string;
  exch?: string;
}

const clean = (list: unknown, max: number): Ref[] =>
  (Array.isArray(list) ? list : [])
    .filter((x): x is Ref => !!x && typeof x.symbol === "string" && /^[0-9A-Z.]{1,8}$/.test(x.symbol) && ["KR", "US"].includes(x.market))
    .slice(0, max)
    .map((x) => ({ symbol: x.symbol, name: String(x.name ?? "").slice(0, 40), market: x.market, exch: typeof x.exch === "string" ? x.exch.slice(0, 3) : undefined }));

let saved = ""; // 마지막으로 DB 에 적은 잔고 (바뀐 때만 다시 쓴다)

/**
 * 홈 화면의 실시간 조회. KB 에서 한꺼번에(동시에) 읽는다: 잔고, 체결 전 주문, 화면에 있는 종목의 현재가.
 * 호출 하나가 0.1초 안팎이라 전부 합쳐도 1초 안에 끝난다. 분석(차트·뉴스)은 여기서 하지 않는다 (api/scan).
 * DB 는 쓰지 않는다: 종목 목록은 화면이 보내 주고, 잔고는 바뀐 때만 응답을 보낸 뒤에 적는다.
 */
export async function POST(req: Request) {
  try {
    const body = await req.json().catch(() => ({}));
    const held = clean(body.held, 60);
    const track = clean(body.track, 80);
    const kb = await kbSession({ fast: true, timeout: 3500 });
    const [positions, pending, quotes] = await Promise.allSettled([kb.positions(), kb.pending(), Promise.all(track.map((t) => kb.quote(t)))]);
    if (positions.status === "rejected") throw positions.reason;
    const now: Position[] = positions.value;
    const at = new Date().toISOString();

    // 화면에는 있었는데 잔고에서 사라진 종목은 다 판 것이다: 관심으로 옮긴다
    const sold = held.filter((h) => !now.some((p) => p.symbol === h.symbol)).map((h): Position => ({ symbol: h.symbol, name: h.name || h.symbol, market: h.market as Position["market"], exch: h.exch, qty: 1, avgPrice: null, price: null, valueKrw: 0, costKrw: 0 }));
    const moved = sold.length ? !!(await moveSold(now, [sold]).catch(() => null)) : false;

    const signature = JSON.stringify(now.map((p) => [p.symbol, p.qty]));
    after(async () => {
      if (signature !== saved) {
        saved = signature;
        await db.set("live", { positions: now, at }).catch(() => (saved = ""));
      }
      await kb.saveCount().catch(() => {});
    });
    return NextResponse.json({
      positions: now,
      pending: pending.status === "fulfilled" ? pending.value : [],
      quotes: quotes.status === "fulfilled" ? quotes.value.filter((q): q is Quote => !!q) : [],
      live: at,
      moved,
    });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 502 });
  }
}
