# KB증권 Open API 사용 정리 (2026-12-12 확인)

코드는 [web/lib/kb.ts](../web/lib/kb.ts) 하나에 모여 있다. **조회만** 한다. 주문 TR(SSAM·SKAM·SPAO)은 넣지 않는다.

## 자료 위치

| 무엇 | 어디 |
|---|---|
| KB 공식 저장소 | https://github.com/kbsecurities/kb-openapi (사본: `docs/kb-openapi/`, `git pull` 로 갱신) |
| 전체 API 문서(Json) V2 | `docs/kb_raw/` (TR 코드별 요청·응답 견본 76개) |

두 폴더는 `.gitignore` 에 있어 GitHub 에 올라가지 않는다. 다른 PC 에서는 다시 받는다.

## 공통

- 주소: `https://developer.kbsec.com:32484`
- 토큰: `POST /oauth2/token`, `dataBody` 에 `appKey`, `appSecret`, `grantType: client_credentials`. 86400초 유효. 발급 때마다 KB 알림이 오므로 DB(`kb_token`)에 저장해 재사용한다.
- 조회: `POST /api/v1/{tr 소문자}`, 헤더 `appKey`, `Authorization: bearer {token}`, 본문 `{ dataHeader: { ipAddr, macAddr }, dataBody }`
- HTTP 200 이어도 `dataHeader.processFlag` 가 `B` 면 업무 오류다.

## 쓰는 TR

| TR | 내용 | 확인한 요청 `dataBody` | 주요 응답 |
|---|---|---|---|
| SSQM2952 | 전체 잔고 (국내·해외·펀드) | `excg_mktpr_ccd:"A"` | `Record1[]`: `is_cd`, `is_nm`, `clsf`, `hld_q_p6`, `byng_avr_prc`, `now_prc`, `val_amt`, `byng_amt` |
| SPQM2226 | 해외 잔고 | `std_crncy_f:"1"`, `exch_r_aplc_f:"1"`, `fee_clsf:"0"`, `cn_f:""`, `nxt_key:""`, `mktpr_aplc_clsf:""` | `Record2[]`: `is_cd`, `mkt_clsf`(NAS/NYS/AMX), `byng_avr_prc_p4`, `now_prc_p4` |
| SPQM2103 | 해외 주문 내역 (체결 전 주문 확인) | `ccls_clsf:"1"`, `dl_clsf:"0"`, `nxt_key:""`, `ordr_dt:""` | `Record1[]`: `crct_cncl_clsf_nm`(주문신청=체결 전, 체결, 취소완료), `frgn_ordr_q_p6`, `frgn_cncl_ordr_q_p6`(지금 살아 있는 수량, 취소한 주문은 0), `frgn_ordr_prc_p6`, `ordr_ttm` |
| SSQM2442 | 국내 매매 내역 | `inq_strt_dt`, `inq_end_dt`, `nxt_key:""`, `is_cd:""` | `Record1[]`: `trd_dt`, `trd_dl_ccd`(01 매도, 02 매수), `ccls_uprc`, `rlztn_pl` |
| SPQM2205 | 해외 매매 내역 | `strt_ordr_dt`, `end_ordr_dt`, `trd_clsf:"99"`, `stnd_is_cd:""`, `krw_unty_mgn_rqst_f:"0"`, `dl_clsf:"0"`, `nxt_key:""` | `Record1[]`: `ordr_dt`, `shrt_is_nm`, `trd_clsf_nm`, `stmt_q_p6`, `frgn_stmt_prc_p6` |
| IVU10140 | 국내 현재가 | `excg_clsf:"0"`, `shrt_cd` | `is_nm`, `now_prc`, `up_dwn_r_p2` |
| GSS10030 | 해외 현재가 | `krx_cd`(NAS/NYS/AMX), `is_cd` | `now_prc_p4` (종목 이름 없음) |
| IVU10430 | 종목별 투자자 매매동향 (누가 사고파는지) | `excg_clsf:"0"`, `trd_clsf:"1"`, `is_cd`, `amt_q_clsf:"2"`(수량; 1은 금액 백만원), `acml_clsf:"2"`(일별; 1은 누적), `strt_dt`, `end_dt` | `out[]`: `dt`, `indv`, `fgnr`, `ogn`, `vlm`. 2016-12-01 부터 한 번에 옴 |
| IVA10370 | 증시 주변자금 | 없음 | `dt`, `cs_dpst`, `crdt_blnc` (10억원으로 추정), `*_cmpr_amt` |
| GSA10170 | 해외 순위 (시가총액 Top 10 에 사용) | `krx_cd`(NAS/NYS), `is_cnt:"20"` | `out2[]`: `is_cd`, `hngl_is_nm`, `eng_is_nm`, `opn_prc_tl_amt`(시가총액) |

## 쓰는 기능과 안 쓰는 기능

[KB_API_LIST.md](KB_API_LIST.md) 에 따로 정리했다.

## 알아 둘 점

- 잔고(SSQM2952)의 수량은 `ec_q`(체결 기준)로 읽는다. `hld_q`(결제 기준)는 방금 산 주식이 0, 방금 판 주식이 그대로다. 소수점 보유분은 `*_p6`.
- 소수점 주문은 미국장이 열려야 체결된다. 그 전에는 잔고에 없고 SPQM2103 에만 "주문신청"으로 보인다.
- 호출 하나는 0.1초 안팎이고 30개를 동시에 보내도 0.2초 안에 끝난다(서버가 서울 icn1). 홈의 실시간 조회(`api/live`)는 동시에 보낸다.

- 국내 잔고의 `is_cd` 는 앞에 `A` 가 붙는다.
- 관심 종목 API 는 없다. 관심 종목은 앱 DB 에 저장한다.
- 호출 한도·남은 사용량·초기화 시각을 알려주는 API 나 문서는 찾지 못했다. 앱은 0.25초 간격으로 보내고 호출 수를 직접 센다(설정 화면).
