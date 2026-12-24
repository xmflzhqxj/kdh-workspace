-- 자동 분석 예약. 시각은 UTC (한국시간 = UTC+9).
create extension if not exists pg_cron;
create extension if not exists pg_net;

insert into public.stock_kv (key, value)
values ('cron_token', to_jsonb(encode(extensions.gen_random_bytes(24), 'hex')))
on conflict (key) do nothing;

-- job 을 주면 그 일만 한다 (예: 'learn' = 예측 기록). 안 주면 알림 확인 + 분석
create or replace function public.stock_cron_scan(job text default null) returns bigint
language sql set search_path = '' as $$
  select net.http_post(
    url := 'https://kdh-stock.vercel.app/api/cron/scan' || coalesce('?job=' || job, ''),
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select value #>> '{}' from public.stock_kv where key = 'cron_token')),
    timeout_milliseconds := 60000
  );
$$;
revoke all on function public.stock_cron_scan(text) from public, anon, authenticated;

select cron.schedule('stock-kr', '*/10 0-6 * * 1-5', 'select public.stock_cron_scan()');      -- 한국 09:00~15:50
select cron.schedule('stock-us', '*/10 13-21 * * 1-5', 'select public.stock_cron_scan()');    -- 한국 22:00~06:50 (미국 서머타임과 아닌 때 모두)
select cron.schedule('stock-daily', '0 0 * * 0,6', 'select public.stock_cron_scan()');        -- 주말 09:00 (만료 알림)
-- 예측 기록: 한국장이 끝난 뒤(15:40), 미국장이 끝난 뒤(서머타임 06:10, 아닐 때 07:10 한국시간)
select cron.schedule('stock-learn-kr', '40 6 * * 1-5', $$select public.stock_cron_scan('learn')$$);
select cron.schedule('stock-learn-us', '10 21,22 * * 1-5', $$select public.stock_cron_scan('learn')$$);
