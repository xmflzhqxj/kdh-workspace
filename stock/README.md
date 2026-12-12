# Stock: 개인용 주식 알리미

보유·관심 종목의 가격, 거래량, 뉴스를 읽고 [web/STRATEGY.md](web/STRATEGY.md) 지침에 따라 매수·매도 신호를 앱 알림으로 보낸다.
**주문 기능은 없다.** 매매는 KB증권에서 직접 한다.

```
stock/
├─ web/                Next.js 16 + Tailwind 4 (Vercel 프로젝트 kdh-stock)
│  ├─ STRATEGY.md      투자 지침 + 판단 기준 숫자 (분석할 때마다 읽음)
│  ├─ lib/             engine(판단) · scan · market · news · push · kb
│  └─ app/             화면과 API
├─ supabase/            schema.sql(테이블·stock_call), cron.sql(예약)
└─ docs/               KB API 정리 (KB_API.md)
```

## 데이터 출처

| 항목 | 출처 | 비고 |
|---|---|---|
| 보유 수량·평균가·평가금액 | KB 잔고 | 화면을 열 때마다와 분석 때마다 새로 읽음 |
| 매매 내역 | KB | 최근 1년, 6시간마다 |
| 차트 (국내·미국·일본) | Yahoo Finance | 종목마다 10년치를 한 번 받아 주 단위로 DB 에 쌓고 이후 덧붙임 |
| 지수·환율·금리·유가 | Yahoo Finance | |
| 미국 시가총액 Top 10 | KB 순위(GSA10170) | 하루 한 번, ADR 제외 |
| 뉴스 | Google 뉴스 RSS (막히면 Bing) | 제목의 단어로 호재·악재 판단 |
| 관심 종목 | 앱 DB | KB 에는 관심 종목 API 가 없음 |

타이밍은 주 단위 단계로만 정한다([web/STRATEGY.md](web/STRATEGY.md) 3장). 뉴스·유가·금리는 "함께 확인"으로 보여줄 뿐 타이밍을 바꾸지 않는다.

## 처음 쓸 때

1. 앱 주소(https://kdh-stock.vercel.app)를 열면 비밀번호 설정 화면이 나온다. **배포하면 바로 설정한다.** 먼저 연 사람이 정하게 된다.
2. 아이폰: Safari 로 접속 → 공유 → 홈 화면에 추가 → 그 아이콘으로 열어 로그인 → 첫 화면의 **알림 받기**.
3. Face ID: 더보기 → Face ID · 알림 · 비밀번호 → **Face ID 등록**. 다음부터 로그인 화면에서 'Face ID로 들어가기'. 비밀번호를 바꾸면 다시 등록한다.
4. KB API 는 만료(2027-12-12) 7일 전·1일 전·당일에 알림이 온다. 갱신한 뒤 설정에서 만료일을 바꾼다.
5. 관심 종목은 관심 탭의 '종목 추가하기'에 국내 6자리 코드, 미국 티커, 일본 4자리 코드를 넣는다. 다 판 종목은 자동으로 관심 종목이 된다.
6. (선택) AI 의견: `GEMINI_API_KEY` 를 Vercel 환경변수에 넣는다. 종목 이름·신호·단계·뉴스 제목만 보낸다.

비밀번호를 잊었으면 Supabase SQL 편집기에서 `delete from stock_kv where key = 'password';` 를 실행하고 다시 설정한다.

## 지침을 바꾸고 싶을 때

`web/STRATEGY.md` 를 고친 뒤 다시 배포해야 반영된다. 문장(`[규칙ID]`)은 알림 근거로, `설정` 블록의 숫자는 판단 기준으로 쓰인다.

## 배포와 자동 실행

- 배포: `web/` 에서 `vercel deploy --prod` (GitHub 자동 배포 아님)
- 자동 분석: Supabase `pg_cron` 이 `/api/cron/scan` 을 호출 (평일 국내 09:00~15:50, 미국 22:00~06:50 사이 10분마다, 주말 09:00 한 번)
- 환경변수: `web/.env.example` 참고

## 보안

- 이 GitHub 저장소는 **공개**다. `.env.local` 은 커밋 제외 대상이니 강제로 추가하지 말 것. 키·계좌번호를 코드나 문서에 적지 않는다.
- 키가 노출됐다고 생각되면 KB 에서 즉시 폐기하고 다시 발급받는다.
