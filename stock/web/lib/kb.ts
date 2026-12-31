/**
 * KB증권 Open API, 조회 전용.
 * READ_ONLY 에 없는 TR 은 호출할 수 없다. 주문 TR(SSAM·SKAM·SPAO)은 의도적으로 넣지 않는다.
 * 요청·응답 필드 설명은 stock/docs/KB_API.md.
 */
import { db } from "./db";
import type { Position, Trade } from "./types";
import type { Ranked } from "./universe";

const READ_ONLY = ["SSQM2952", "SPQM2226", "SSQM2442", "SPQM2205", "IVU10140", "GSS10030", "GSA10170", "IVU10430", "IVA10370", "SPQM2103"] as const;
type Tr = (typeof READ_ONLY)[number];
type Row = Record<string, string>;
export interface Pending { symbol: string; name: string; side: "매수" | "매도"; qty: number; price: number | null; at: string }
export interface Quote { symbol: string; price: number; day: number }
type Body = Record<string, string | Row[] | undefined>;

const base = () => process.env.KB_API_BASE || "https://developer.kbsec.com:32484";
const HEADER = { ipAddr: "127.0.0.1", macAddr: "00:00:00:00:00:00" };
const n = (v: unknown) => Number(String(v ?? "").trim()) || 0;
const s = (v: unknown) => String(v ?? "").trim();

/** 토큰을 발급할 때마다 KB 알림이 오므로 DB 에 저장해 24시간 재사용한다. */
let memo: { token: string; expiresAt: number } | null = null; // 같은 서버가 살아 있는 동안은 DB 를 다시 읽지 않는다
export async function kbToken() {
  if (memo && memo.expiresAt > Date.now() + 60_000) return { ...memo, reused: true };
  const cached = await db.get<{ token: string; expiresAt: number }>("kb_token");
  if (cached && cached.expiresAt > Date.now() + 60_000) return { ...(memo = cached), reused: true };

  const { KB_APP_KEY, KB_APP_SECRET } = process.env;
  if (!KB_APP_KEY || !KB_APP_SECRET) throw new Error("KB_APP_KEY / KB_APP_SECRET 환경변수가 없습니다.");
  const res = await fetch(`${base()}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dataHeader: HEADER, dataBody: { appKey: KB_APP_KEY, appSecret: KB_APP_SECRET, grantType: "client_credentials" } }),
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  const json = await res.json().catch(() => null);
  const token: string | undefined = json?.dataBody?.access_token;
  if (!token) throw new Error(json?.dataHeader?.processMessage || `KB 토큰 발급 실패 (${res.status})`);
  const value = { token, expiresAt: Date.now() + Number(json.dataBody.expires_in || 86400) * 1000 };
  await db.set("kb_token", value);
  return { ...(memo = value), reused: false };
}

/**
 * 한 번의 작업 동안 쓰는 연결. 호출은 0.25초 간격으로 하나씩 보낸다.
 * fast: 홈 화면의 실시간 조회용. 간격 없이 동시에 보내고, 재시도 없이 timeout 안에 못 받으면 건너뛴다.
 */
export async function kbSession(opts: { fast?: boolean; timeout?: number } = {}) {
  const { token } = await kbToken();
  let count = 0;
  let dead = false; // 두 번 다 응답이 없으면 이 연결의 남은 호출은 바로 그만둔다 (서버 제한 60초)
  let queue: Promise<unknown> = Promise.resolve();

  function call(tr: Tr, dataBody: Record<string, string>): Promise<Body> {
    if (!READ_ONLY.includes(tr)) throw new Error(`허용되지 않은 TR: ${tr}`);
    const run = (opts.fast ? Promise.resolve() : queue).then(async () => {
      if (dead) throw new Error("KB 응답이 없어 이번에는 건너뜁니다");
      count++;
      // KB 응답이 늦거나 끊기면 한 번 더 보낸다 (조회만 하므로 다시 보내도 안전하다)
      const send = () =>
        fetch(`${base()}/api/v1/${tr.toLowerCase()}`, {
          method: "POST",
          headers: { "Content-Type": "application/json", appKey: process.env.KB_APP_KEY!, Authorization: `bearer ${token}` },
          body: JSON.stringify({ dataHeader: HEADER, dataBody }),
          cache: "no-store",
          signal: AbortSignal.timeout(opts.timeout ?? 9000),
        });
      const res = await (opts.fast ? send() : send().catch(() => new Promise((r) => setTimeout(r, 700)).then(send))).catch((e) => {
        if (!opts.fast) dead = true;
        throw e;
      });
      const json = await res.json().catch(() => null);
      // HTTP 200 이어도 processFlag B 는 업무 오류다
      if (!res.ok || !json?.dataBody || json.dataHeader?.processFlag === "B") {
        throw new Error(`KB ${tr}: ${json?.dataHeader?.processMessage || res.status}`);
      }
      return json.dataBody as Body;
    });
    if (!opts.fast) queue = run.then(() => new Promise((r) => setTimeout(r, 250)), () => {});
    return run;
  }

  const rows = (b: Body, key: string) => (Array.isArray(b[key]) ? (b[key] as Row[]) : null);

  /** 국내·해외·펀드 보유 전체. SSQM2952 가 기준이고, 미국 종목의 거래소·달러 가격만 SPQM2226 에서 덧붙인다. */
  async function positions(): Promise<Position[]> {
    const balance = rows(await call("SSQM2952", { excg_mktpr_ccd: "A" }), "Record1");
    if (!balance) throw new Error("KB 잔고 응답에 목록이 없습니다.");
    // 수량은 "체결 기준"(ec_q)으로 읽는다. 결제 기준(hld_q)은 산 직후에 0, 판 직후에도 그대로라서
    // 방금 산 주식이 없는 것으로, 방금 판 주식이 아직 있는 것으로 보인다. 소수점 보유분은 *_p6 에 온다.
    const qtyOf = (whole: unknown, part: unknown) => {
      const w = n(whole);
      const f = n(part);
      return f >= w ? f : w + f; // *_p6 가 전체 수량이든 소수 부분이든 맞게 읽는다
    };
    const list: Position[] = balance.map((r) => {
      const market = s(r.clsf).includes("펀드") ? "FUND" : s(r.clsf).includes("외화") ? "US" : "KR";
      return {
        symbol: s(r.is_cd).replace(/^A(?=[0-9A-Z]{6}$)/, ""),
        name: s(r.is_nm),
        market,
        qty: qtyOf(r.ec_q, r.ec_q_p6),
        avgPrice: n(r.byng_avr_prc) || null,
        price: n(r.now_prc) || null,
        valueKrw: n(r.val_amt),
        costKrw: n(r.byng_amt),
      };
    });
    if (list.some((p) => p.market === "US")) {
      const overseas = rows(
        await call("SPQM2226", { std_crncy_f: "1", exch_r_aplc_f: "1", fee_clsf: "0", cn_f: "", nxt_key: "", mktpr_aplc_clsf: "" }),
        "Record2",
      );
      for (const p of list) {
        const r = overseas?.find((o) => s(o.is_cd) === p.symbol);
        if (p.market !== "US" || !r) continue;
        p.exch = s(r.mkt_clsf);
        p.price = n(r.now_prc_p4) || p.price;
        p.avgPrice = n(r.byng_avr_prc_p4) || p.avgPrice;
      }
    }
    // 펀드(채권혼합)는 다루지 않는다. 다 판 종목(수량 0)은 보유 목록에서 뺀다
    return list.filter((p) => p.market !== "FUND" && p.qty > 0);
  }

  /** 아직 체결되지 않은 해외 주문 (소수점 주문은 미국장이 열려야 체결된다). 조회 전용 SPQM2103 */
  async function pending(): Promise<Pending[]> {
    const b = await call("SPQM2103", { ccls_clsf: "1", dl_clsf: "0", nxt_key: "", ordr_dt: "" }).catch(() => null);
    return (rows(b ?? {}, "Record1") ?? [])
      // 상태가 "주문신청"이어도 취소한 주문은 상태가 그대로라서, 지금 살아 있는 수량(frgn_cncl_ordr_q_p6)이 있는 것만 남긴다
      .filter((r) => s(r.crct_cncl_clsf_nm) === "주문신청" && n(r.frgn_cncl_ordr_q_p6) > 0 && !s(r.rfsl_rsn))
      .map((r) => ({
        symbol: s(r.is_cd),
        name: s(r.is_nm),
        side: s(r.dl_clsf_nm).includes("매도") ? "매도" : "매수",
        qty: n(r.frgn_cncl_ordr_q_p6),
        price: n(r.frgn_ordr_prc_p6) || null,
        at: s(r.ordr_ttm),
      }));
  }

  const exchOf = new Map<string, string>(); // 거래소를 모르는 미국 종목은 한 번 찾으면 기억한다
  /** 현재가와 전일 대비 %. 실패한 종목은 빠진다. 국내는 IVU10140, 미국은 GSS10030 */
  async function quote(t: { symbol: string; market: string; exch?: string }): Promise<Quote | null> {
    try {
      if (t.market === "KR") {
        const q = await call("IVU10140", { excg_clsf: "0", shrt_cd: t.symbol });
        return n(q.now_prc) > 0 ? { symbol: t.symbol, price: n(q.now_prc), day: n(q.up_dwn_r_p2) } : null;
      }
      if (t.market !== "US") return null;
      for (const exch of [t.exch ?? exchOf.get(t.symbol), "NAS", "NYS", "AMX"].filter((x, i, a): x is string => !!x && a.indexOf(x) === i)) {
        const q = await call("GSS10030", { krx_cd: exch, is_cd: t.symbol }).catch(() => null);
        const now = n(q?.now_prc_p4);
        if (!q || now <= 0) continue;
        exchOf.set(t.symbol, exch);
        const before = n(q.bdy_cls_prc_p4);
        return { symbol: t.symbol, price: now, day: before > 0 ? ((now / before) - 1) * 100 : 0 };
      }
    } catch {
      /* 이 종목은 이번에 건너뛴다 */
    }
    return null;
  }

  /** 채팅에서 찾은 기업의 시세와 시가총액. 국내는 KB 가 주는 종목 이름도 돌려준다 (미국은 이름을 주지 않는다) */
  async function company(t: { market: "KR" | "US"; code: string }): Promise<{ name: string; price: number; day: number; cap: number | null } | null> {
    try {
      if (t.market === "KR") {
        const q = await call("IVU10140", { excg_clsf: "0", shrt_cd: t.code });
        return n(q.now_prc) > 0 ? { name: s(q.is_nm), price: n(q.now_prc), day: n(q.up_dwn_r_p2), cap: n(q.opn_prc_tl_amt) * 1e8 || null } : null; // 국내 시가총액은 억원
      }
      for (const exch of ["NYS", "NAS", "AMX"]) {
        const q = await call("GSS10030", { krx_cd: exch, is_cd: t.code }).catch(() => null);
        const now = n(q?.now_prc_p4);
        if (!q || now <= 0) continue;
        const before = n(q.bdy_cls_prc_p4);
        return { name: "", price: now, day: before > 0 ? ((now / before) - 1) * 100 : 0, cap: n(q.opn_prc_tl_amt) || null };
      }
    } catch {
      /* 이 기업은 시세 없이 둔다 */
    }
    return null;
  }

  /** 거래소별 시가총액 상위. 뉴욕·나스닥을 합쳐 Top 10 을 만든다. */
  async function ranking(): Promise<Ranked[]> {
    const list: Ranked[] = [];
    for (const exch of ["NAS", "NYS"]) {
      for (const r of rows(await call("GSA10170", { krx_cd: exch, is_cnt: "20" }), "out2") ?? []) {
        list.push({ symbol: s(r.is_cd), name: s(r.hngl_is_nm), eng: s(r.eng_is_nm), exch, cap: n(r.opn_prc_tl_amt) });
      }
    }
    return list;
  }

  /** 관심 종목을 추가할 때: 코드가 실제로 있는지 확인하고 이름·거래소를 알아낸다. */
  async function lookup(code: string): Promise<{ market: "KR" | "US"; name: string; exch?: string } | null> {
    if (/^\d[0-9A-Z]{5}$/.test(code)) {
      const q = await call("IVU10140", { excg_clsf: "0", shrt_cd: code });
      return s(q.is_nm) ? { market: "KR", name: s(q.is_nm) } : null;
    }
    for (const exch of ["NAS", "NYS", "AMX"]) {
      const q = await call("GSS10030", { krx_cd: exch, is_cd: code }).catch(() => null);
      if (q && n(q.now_prc_p4) > 0) return { market: "US", name: code, exch };
    }
    return null;
  }

  /** 최근 1년 매매 내역 (최신순, 최대 40건) */
  async function trades(): Promise<Trade[]> {
    const day = (ms: number) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, "");
    const from = day(Date.now() - 364 * 86400e3);
    const to = day(Date.now());
    const domestic = rows(await call("SSQM2442", { inq_strt_dt: from, inq_end_dt: to, nxt_key: "", is_cd: "" }), "Record1") ?? [];
    const overseas =
      rows(await call("SPQM2205", { strt_ordr_dt: from, end_ordr_dt: to, trd_clsf: "99", stnd_is_cd: "", krw_unty_mgn_rqst_f: "0", dl_clsf: "0", nxt_key: "" }), "Record1") ?? [];
    return [
      ...domestic.map((r): Trade => ({
        date: s(r.trd_dt),
        name: s(r.is_nm),
        side: s(r.trd_dl_ccd) === "01" ? "매도" : "매수",
        qty: n(r.dtls_ccls_q) || n(r.ccls_q),
        price: n(r.ccls_uprc) || null,
        currency: "KRW",
        profit: s(r.trd_dl_ccd) === "01" ? n(r.rlztn_pl) : undefined,
      })),
      ...overseas.map((r): Trade => ({
        date: s(r.ordr_dt),
        name: s(r.shrt_is_nm) || s(r.shrt_is_cd),
        side: s(r.trd_clsf_nm).includes("매도") ? "매도" : "매수",
        qty: n(r.stmt_q_p6),
        price: n(r.frgn_stmt_prc_p6) || null,
        currency: "USD",
      })),
    ]
      .filter((t) => t.date && t.qty)
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, 40);
  }

  /** 국내 종목·ETF 의 일별 투자자별 순매수 수량 (IVU10430). 2016-12 부터 한 번에 온다. */
  async function investors(code: string, from: string, to: string) {
    const b = await call("IVU10430", { excg_clsf: "0", trd_clsf: "1", is_cd: code, amt_q_clsf: "2", acml_clsf: "2", strt_dt: from, end_dt: to });
    return (rows(b, "out") ?? []).map((r) => ({ date: s(r.dt), person: n(r.indv), foreign: n(r.fgnr), organ: n(r.ogn), volume: n(r.vlm) })).filter((r) => r.date);
  }

  /** 증시 주변자금 (IVA10370): 고객예탁금과 신용잔고, 10억원 */
  async function funds() {
    const b = await call("IVA10370", {});
    return { date: s(b.dt), deposit: n(b.cs_dpst), depositDiff: n(b.cs_dpst_cmpr_amt), credit: n(b.crdt_blnc), creditDiff: n(b.crdt_blnc_cmpr_amt) };
  }

  /** 사용량 표시용. KB 는 한도·사용량 조회를 제공하지 않아 앱이 직접 센다. */
  async function saveCount() {
    const date = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const prev = await db.get<{ date: string; n: number }>("kb_calls");
    await db.set("kb_calls", { date, n: (prev?.date === date ? prev.n : 0) + count });
    count = 0;
  }

  return { positions, pending, quote, company, ranking, lookup, trades, investors, funds, saveCount };
}

export type KbSession = Awaited<ReturnType<typeof kbSession>>;
