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
| SSQM2442 | 국내 매매 내역 | `inq_strt_dt`, `inq_end_dt`, `nxt_key:""`, `is_cd:""` | `Record1[]`: `trd_dt`, `trd_dl_ccd`(01 매도, 02 매수), `ccls_uprc`, `rlztn_pl` |
| SPQM2205 | 해외 매매 내역 | `strt_ordr_dt`, `end_ordr_dt`, `trd_clsf:"99"`, `stnd_is_cd:""`, `krw_unty_mgn_rqst_f:"0"`, `dl_clsf:"0"`, `nxt_key:""` | `Record1[]`: `ordr_dt`, `shrt_is_nm`, `trd_clsf_nm`, `stmt_q_p6`, `frgn_stmt_prc_p6` |
| IVU10140 | 국내 현재가 | `excg_clsf:"0"`, `shrt_cd` | `is_nm`, `now_prc`, `up_dwn_r_p2` |
| GSS10030 | 해외 현재가 | `krx_cd`(NAS/NYS/AMX), `is_cd` | `now_prc_p4` (종목 이름 없음) |
| IVU10430 | 종목별 투자자 매매동향 (누가 사고파는지) | `excg_clsf:"0"`, `trd_clsf:"1"`, `is_cd`, `amt_q_clsf:"2"`(수량; 1은 금액 백만원), `acml_clsf:"2"`(일별; 1은 누적), `strt_dt`, `end_dt` | `out[]`: `dt`, `indv`, `fgnr`, `ogn`, `vlm`. 2016-12-01 부터 한 번에 옴 |
| IVA10370 | 증시 주변자금 | 없음 | `dt`, `cs_dpst`, `crdt_blnc` (10억원으로 추정), `*_cmpr_amt` |
| GSA10170 | 해외 순위 (시가총액 Top 10 에 사용) | `krx_cd`(NAS/NYS), `is_cnt:"20"` | `out2[]`: `is_cd`, `hngl_is_nm`, `eng_is_nm`, `opn_prc_tl_amt`(시가총액) |

## 쓰는 기능과 안 쓰는 기능 (전체 문서 76개 기준)

앱의 설정 화면에도 같은 목록이 있다([web/lib/kbapi.ts](../web/lib/kbapi.ts)). 이름은 KB 예제 코드와 응답 항목으로 정리했다.

### 쓰는 것

| TR | 내용 |
|---|---|
| token | 접근 토큰 발급 (24시간 재사용) |
| SSQM2952 | 전체 잔고 (국내·해외·펀드) |
| SPQM2226 | 해외 잔고: 거래소·달러 가격 |
| SSQM2442 | 국내 매매 내역 |
| SPQM2205 | 해외 매매 내역 |
| IVU10140 | 국내 현재가 (관심 종목 추가 때 확인) |
| GSS10030 | 해외 현재가 (관심 종목 추가 때 확인) |
| GSA10170 | 해외 시가총액 순위 (미국 Top 10) |

### 안 쓰는 것: 주문·정정·취소

일부러 넣지 않습니다. 매매는 직접 합니다.

| TR | 내용 |
|---|---|
| SSAM1801·1802·1805·1806 | 국내 주문, 정정, 취소 |
| SSAM0831 | 국내 예약주문 |
| SSAM5762·5763·5764 | 국내 소수점 주문, 취소 |
| SKAM2101·2102 | 해외 주문, 정정·취소 |
| SKAM2201·2202 | 해외 소수점·금액 주문, 취소 |
| SPAO2104·2106 | 해외 예약주문, 취소 |

### 안 쓰는 것: 시세·차트

2026-12-13 확인: `IVS11560` 의 일 거래량(KRX)은 Yahoo 와 같은 값이다. `IVU10430` 의 거래량은 대체거래소를 합친 값이라 더 크다. KB 시세는 AI 에게 보낼 수 없어 차트는 Yahoo 를 쓴다. `GSC10060` 은 동작을 확인했다.

`IVS11560`, `GSC10060`, `GSS10040`, `GSA10020`, `IVU10070·10080`, `IVA60140·60190`, `IVSA0070`

### 안 쓰는 것: 누가 사고파는지

`IVU10420`, `IVU10450`, `IVU10020`. 종목별 매매동향(`IVU10430`)에 프로그램 매매(`pgm`)까지 들어 있다.

### 안 쓰는 것: 순위·종목 정보

필요 없어서 안 씁니다.

| TR | 내용 |
|---|---|
| IVS10910·10920·11190 | 등락률·프로그램 순위 |
| IVU10210·10240·10270·10280·10550 | 거래대금·등락률·급등락·거래량·신고신저 순위 |
| GSA10150·10600·GSS10180 | 해외 순위 |
| IVM10050·30010 | 기업 개요, 업종 순위 |
| SIAM4983·SIQM4900 | 해외·국내 종목 기본정보 |

### 안 쓰는 것: 계좌 조회

잔고와 매매 내역만 필요합니다.

| TR | 내용 |
|---|---|
| SSQM0004·1801·1802 | 주문 가능 금액·수량 |
| SKQM2106·3350·SPQN5472 | 해외 주문 가능 금액 |
| SSQM0831·0834·2341 | 주문 체결, 예약주문 조회 |
| SSQM2121·2392·2932·5765 | 결제 상세, 매매손익, 평가 상세, 소수점 내역 |
| SPQM2103·2204·2206·2207·3390 | 해외 체결, 손익, 예수금 |
| SPQO2105·SRQM3051 | 해외 예약 조회, 권리 내역 |
| SWQA2301·SWQM2412·SWQN2302 | 입출금·거래내역, 예수금 |
| SZQM0771·revoke | 영업일 정보, 토큰 폐기 |

## 알아 둘 점

- 국내 잔고의 `is_cd` 는 앞에 `A` 가 붙는다.
- 관심 종목 API 는 없다. 관심 종목은 앱 DB 에 저장한다.
- 호출 한도·남은 사용량·초기화 시각을 알려주는 API 나 문서는 찾지 못했다. 앱은 0.25초 간격으로 보내고 호출 수를 직접 센다(설정 화면).
