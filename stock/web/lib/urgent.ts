/**
 * 정해진 시각을 기다리지 않는 알림 (STRATEGY.md N-URGENT). 보유 개별 종목이 장중에 크게 떨어지거나 중대한 뉴스가 새로 뜬 때만.
 * 같은 일은 한 번만(급락은 종목마다 하루 한 번, 뉴스는 같은 기사 한 번), 하루 전체로 urgentMaxPerDay 건까지. 앱 목록(알림 기록)에는 상한과 상관없이 남는다.
 */
import { db } from "./db";
import { openNow } from "./clock";
import { shortName } from "./brief";
import { severeNews } from "./engine";
import { sendPush } from "./push";
import type { Config } from "./strategy";
import type { Item } from "./types";

export interface Urgent {
  item: Item;
  kind: "drop" | "severe";
  title: string;
  detail: string;
}

/** 지금 급한 종목을 가려낸다 (DB 를 쓰지 않는 계산) */
export function urgentOf(items: Item[], c: Config, at = Date.now()): Urgent[] {
  const out: Urgent[] = [];
  for (const i of items) {
    if (i.qty <= 0 || i.error || !i.signal || !openNow(i.market, at)) continue;
    const severe = severeNews(i, c);
    if (severe) out.push({ item: i, kind: "severe", title: `⚠ ${shortName(i)} 중대한 뉴스`, detail: severe.title });
    else if (i.kind === "stock" && i.signal.day <= -c.urgentDrop) out.push({ item: i, kind: "drop", title: `🔵 ${shortName(i)} 오늘 ${i.signal.day.toFixed(1)}%`, detail: `장중에 ${c.urgentDrop}% 넘게 떨어졌습니다. 이유를 확인해 보세요.` });
  }
  return out;
}

/** 알리고, 보낸 건수를 돌려준다 */
export async function sendUrgent(origin: string, list: Urgent[], c: Config, day: string, time: string) {
  let sent = 0;
  for (const u of list) {
    const { added } = await db.addAlert(u.kind === "severe" ? `urgent:${u.item.symbol}:severe:${u.detail.slice(0, 60)}` : `urgent:${u.item.symbol}:${day}:drop`, u.title, `${time} · ${u.detail}`);
    if (!added) continue;
    // 하루 상한: 칸을 먼저 잡은 것만 보낸다
    let slot = false;
    for (let n = 1; n <= c.urgentMaxPerDay && !slot; n++) slot = (await db.add(`urgent_slot:${day}:${n}`, { symbol: u.item.symbol })).added;
    if (!slot) continue;
    const r = await sendPush(origin, { title: u.title, body: u.detail, url: `/?s=${encodeURIComponent(u.item.symbol)}` }).catch(() => null);
    if (r?.sent) sent++;
  }
  return sent;
}
