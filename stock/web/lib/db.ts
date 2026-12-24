import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Alert } from "./types";

let shared: { key: string; client: SupabaseClient } | null = null;
/** 연결은 서버가 살아 있는 동안 하나만 쓴다 (요청마다 새로 만들지 않는다) */
function connection(url: string, key: string) {
  if (shared?.key !== `${url}|${key}`) shared = { key: `${url}|${key}`, client: createClient(url, key, { auth: { persistSession: false } }) };
  return shared.client;
}

/** DB 접근은 전부 stock_call 함수 하나를 거친다 (supabase/schema.sql). */
async function call<T>(op: string, arg: Record<string, unknown> = {}): Promise<T> {
  const { SUPABASE_URL, SUPABASE_KEY, DB_SECRET } = process.env;
  if (!SUPABASE_URL || !SUPABASE_KEY || !DB_SECRET) throw new Error("SUPABASE_URL / SUPABASE_KEY / DB_SECRET 환경변수가 없습니다.");
  const client = connection(SUPABASE_URL, SUPABASE_KEY);
  const { data, error } = await client.rpc("stock_call", { p_secret: DB_SECRET, p_op: op, p_arg: arg });
  if (error) throw new Error(error.message);
  if (data && typeof data === "object" && "error" in data) throw new Error(String((data as { error: unknown }).error));
  return data as T;
}

export const db = {
  /** 없을 때만 저장 (비밀번호 첫 설정) */
  add: (key: string, value: unknown) => call<{ added: boolean }>("kv_add", { key, value }),
  get: <T>(key: string) => call<T | null>("kv_get", { key }),
  set: (key: string, value: unknown) => call("kv_set", { key, value }),
  /** 여러 키를 한 번에. DB 함수가 아직 새것이 아니면(unknown_op) 하나씩 읽는다 */
  getMany: async (keys: string[]): Promise<Record<string, unknown>> => {
    try {
      return await call<Record<string, unknown>>("kv_get_many", { keys });
    } catch (e) {
      if (!/unknown_op/.test((e as Error).message)) throw e;
      return Object.fromEntries(await Promise.all(keys.map(async (k) => [k, await call<unknown>("kv_get", { key: k })])));
    }
  },
  /** 잠금: 비어 있거나 만료됐을 때만 잡는다. 새 DB 함수가 없으면 잠그지 않고 진행한다(true) */
  lock: async (key: string, ttlMs: number) => {
    try {
      return (await call<{ added: boolean }>("lock_take", { key, ttl: ttlMs })).added;
    } catch (e) {
      if (/unknown_op/.test((e as Error).message)) return true;
      throw e;
    }
  },
  unlock: (key: string) => call("kv_set", { key, value: { until: 0 } }),
  /** 일봉 저장 [날짜, 종가, 거래량]. anon 역할은 3초 제한이 있어 나눠 보낸다 */
  putBars: async (symbol: string, bars: { date: string; close: number; volume: number }[], replace = false) => {
    const rows = [...new Map(bars.map((b) => [b.date, [b.date, b.close, Math.round(b.volume)]])).values()];
    for (let at = 0; at < rows.length; at += 4000) await call("bars_put", { symbol, rows: rows.slice(at, at + 4000), replace: replace && at === 0 });
  },
  getBars: async (symbol: string) => (await call<[string, number, number][]>("bars_get", { symbol })).map(([date, close, volume]) => ({ date, close, volume })),
  addAlert: (dedupe: string, title: string, body: string) => call<{ added: boolean }>("alert_add", { dedupe, title, body }),
  alerts: () => call<Alert[]>("alerts"),
  subs: () => call<{ endpoint: string; p256dh: string; auth: string }[]>("subs"),
  saveSub: (endpoint: string, p256dh: string, auth: string) => call("sub_save", { endpoint, p256dh, auth }),
  deleteSub: (endpoint: string) => call("sub_delete", { endpoint }),
};
