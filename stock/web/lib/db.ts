import { createClient } from "@supabase/supabase-js";
import type { Alert } from "./types";

/** DB 접근은 전부 stock_call 함수 하나를 거친다 (supabase/schema.sql). */
async function call<T>(op: string, arg: Record<string, unknown> = {}): Promise<T> {
  const { SUPABASE_URL, SUPABASE_KEY, DB_SECRET } = process.env;
  if (!SUPABASE_URL || !SUPABASE_KEY || !DB_SECRET) throw new Error("SUPABASE_URL / SUPABASE_KEY / DB_SECRET 환경변수가 없습니다.");
  const client = createClient(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: false } });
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
