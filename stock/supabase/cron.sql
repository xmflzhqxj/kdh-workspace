-- 자동 분석 예약. 시각은 UTC (한국시간 = UTC+9).
create extension if not exists pg_cron;
create extension if not exists pg_net;

insert into public.stock_kv (key, value)
values ('cron_token', to_jsonb(encode(extensions.gen_random_bytes(24), 'hex')))
on conflict (key) do nothing;

create or replace function public.stock_cron_scan() returns bigint
language sql set search_path = '' as $$
  select net.http_post(
    url := 'https://kdh-stock.vercel.app/api/cron/scan',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (select value #>> '{}' from public.stock_kv where key = 'cron_token')),
    timeout_milliseconds := 60000
  );
$$;
revoke all on function public.stock_cron_scan() from public, anon, authenticated;

select cron.schedule('stock-kr', '*/10 0-6 * * 1-5', 'select public.stock_cron_scan()');      -- 한국 09:00~15:30
select cron.schedule('stock-us', '*/10 13-21 * * 1-5', 'select public.stock_cron_scan()');    -- 한국 23:00~06:30
select cron.schedule('stock-daily', '0 0 * * 0,6', 'select public.stock_cron_scan()');        -- 주말 09:00 (만료 알림)
