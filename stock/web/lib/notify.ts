/**
 * 개장 1시간 뒤·마감 1시간 전 알림. 국내장·미국장 평일마다 반드시 한 번씩 보낸다 (살·팔 것이 없어도, 휴장이어도).
 * 보냈는지(Apple 이 받았는지)와 휴대폰이 실제로 받았는지(sw.js 의 회신)를 남겨 설정 화면에서 확인한다.
 */
import { db } from "./db";
import { compose, due, holiday, openToday, type Pending } from "./digest";
import { loadPrefs } from "./sections";
import { sendPush } from "./push";
import type { Item } from "./types";

export interface PushLog {
  id: string; // 예: KR:20261216:close
  at: string;
  title: string;
  devices: number;
  sent: number;
  codes: string[]; // 실패한 기기의 응답 코드
}

const RETRY = 5 * 60e3;

/** 보낼 때가 아니거나 이미 보냈으면 null. 한 대에도 못 보냈으면 다음 분석(10분 뒤)에 다시 보낸다 */
export async function digest(origin: string, pending: Pending[], items: Item[]) {
  const now = due();
  if (!now) return null;
  const id = `${now.market}:${now.date}:${now.slot}`;
  const claim = { at: new Date().toISOString(), sent: 0 };
  if (!(await db.add(`digest:${id}`, claim)).added) {
    const before = await db.get<{ at?: string; sent?: number }>(`digest:${id}`);
    if (before?.sent !== 0 || Date.now() - Date.parse(before.at!) < RETRY) return null;
    await db.set(`digest:${id}`, claim);
  }
  const message = (await openToday(now.market, now.date)) ? compose(now.market, now.slot, pending, items, await loadPrefs()) : holiday(now.market);
  const result = await sendPush(origin, { ...message, id });
  const entry: PushLog = { id, at: claim.at, title: message.title, ...result };
  await db.set(`digest:${id}`, entry);
  const log = (await db.get<PushLog[]>("push_log")) ?? [];
  await db.set("push_log", [entry, ...log.filter((l) => l.id !== id)].slice(0, 20));
  await db.addAlert(`digest:${id}`, message.title, message.body);
  return { market: now.market, sent: result.sent };
}

/**
 * 알림 시각이면 보낸다. 분석(runScan)과 따로 부를 수 있어, 분석이 늦거나 실패해도 마지막으로 저장된 분석으로 약속한 알림이 간다.
 * items 를 안 주면 저장된 snapshot 에서 읽고, 화면과 같게 예측을 붙인다. 보내지 않는 시각이면 아무것도 읽지 않는다.
 */
export async function flush(origin: string, items?: Item[]) {
  if (!due()) return null;
  let list = items;
  if (!list) {
    const [snapshot, learned] = await Promise.all([db.get<{ items: Item[] }>("snapshot"), db.get<{ now: Record<string, Item["forecast"]> }>("learn")]);
    list = snapshot?.items ?? [];
    for (const i of list) i.forecast = learned?.now?.[i.symbol];
  }
  const pending = (await db.get<Pending[]>("outbox")) ?? [];
  const pushed = await digest(origin, pending, list);
  if (pushed?.sent) await db.set("outbox", pending.filter((p) => p.market !== null && p.market !== pushed.market).slice(-50));
  return pushed;
}
