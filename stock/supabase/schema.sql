-- 주식 알리미 테이블. 가계부와 같은 Supabase 프로젝트를 쓰므로 stock_ 접두어를 붙인다.
-- 모든 테이블은 RLS 로 잠그고(정책 없음), 서버만 아는 비밀값을 확인하는 stock_call 함수로만 접근한다.
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.stock_secret (
  id int primary key default 1 check (id = 1),
  hash text not null          -- sha256(DB_SECRET) hex. 평문은 저장하지 않는다.
);
-- 예전 v1 의 stock_holdings 테이블은 더 이상 쓰지 않는다. DB 에 남아 있으면 지워도 된다: drop table public.stock_holdings;
create table if not exists public.stock_kv (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
-- 종목마다 구할 수 있는 가장 과거부터의 일봉. 처음에 전부 넣고 이후에는 새 날짜만 덧붙인다 (lib/history.ts).
create table if not exists public.stock_bars (
  symbol text not null,
  d date not null,
  c double precision not null,  -- 종가 (액면분할 반영)
  v bigint not null,            -- 거래량
  primary key (symbol, d)
);
create table if not exists public.stock_alerts (
  id bigint generated always as identity primary key,
  dedupe text unique,
  title text not null,
  body text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.stock_push_subs (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

alter table public.stock_secret enable row level security;
alter table public.stock_kv enable row level security;
alter table public.stock_bars enable row level security;
alter table public.stock_alerts enable row level security;
alter table public.stock_push_subs enable row level security;

create or replace function public.stock_call(p_secret text, p_op text, p_arg jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  n int;
begin
  if not exists (
    select 1 from public.stock_secret
    where hash = encode(extensions.digest(p_secret, 'sha256'), 'hex')
  ) then
    return jsonb_build_object('error', 'unauthorized');
  end if;

  if p_op = 'kv_get' then
    return coalesce((select value from public.stock_kv where key = p_arg->>'key'), 'null'::jsonb);
  elsif p_op = 'kv_get_many' then
    -- keys: ["a","b"] -> {"a": 값, "b": 값}. 없는 키는 빠진다
    return coalesce((select jsonb_object_agg(key, value) from public.stock_kv
      where key in (select jsonb_array_elements_text(p_arg->'keys'))), '{}'::jsonb);
  elsif p_op = 'kv_set' then
    insert into public.stock_kv (key, value) values (p_arg->>'key', p_arg->'value')
    on conflict (key) do update set value = excluded.value, updated_at = now();
  elsif p_op = 'kv_add' then
    insert into public.stock_kv (key, value) values (p_arg->>'key', p_arg->'value')
    on conflict (key) do nothing;
    get diagnostics n = row_count;
    return jsonb_build_object('added', n > 0);
  elsif p_op = 'lock_take' then
    -- 잠금: 없거나 만료됐을 때만 잡는다. ttl 은 밀리초. 놓을 때는 kv_set 으로 {"until":0}
    insert into public.stock_kv (key, value)
    values (p_arg->>'key', jsonb_build_object('until', (extract(epoch from clock_timestamp()) * 1000)::bigint + (p_arg->>'ttl')::bigint))
    on conflict (key) do update set value = excluded.value, updated_at = now()
    where coalesce((public.stock_kv.value->>'until')::bigint, 0) < (extract(epoch from clock_timestamp()) * 1000)::bigint;
    get diagnostics n = row_count;
    return jsonb_build_object('added', n > 0);
  elsif p_op = 'bars_put' then
    -- rows: [["YYYYMMDD", 종가, 거래량], ...]. anon 은 3초 제한이 있어 서버가 나눠서 보낸다
    if coalesce((p_arg->>'replace')::boolean, false) then
      delete from public.stock_bars where symbol = p_arg->>'symbol';
    end if;
    insert into public.stock_bars (symbol, d, c, v)
    select p_arg->>'symbol', (r->>0)::date, (r->>1)::double precision, (r->>2)::bigint
    from jsonb_array_elements(p_arg->'rows') r
    on conflict (symbol, d) do update set c = excluded.c, v = excluded.v;
  elsif p_op = 'bars_get' then
    return coalesce((select jsonb_agg(jsonb_build_array(to_char(d, 'YYYYMMDD'), c, v) order by d)
      from public.stock_bars where symbol = p_arg->>'symbol'), '[]'::jsonb);
  elsif p_op = 'alert_add' then
    insert into public.stock_alerts (dedupe, title, body)
    values (p_arg->>'dedupe', p_arg->>'title', p_arg->>'body')
    on conflict (dedupe) do nothing;
    get diagnostics n = row_count;
    return jsonb_build_object('added', n > 0);
  elsif p_op = 'alerts' then
    return coalesce((select jsonb_agg(to_jsonb(a) order by a.id desc)
      from (select * from public.stock_alerts order by id desc limit 30) a), '[]'::jsonb);
  elsif p_op = 'subs' then
    return coalesce((select jsonb_agg(to_jsonb(s)) from public.stock_push_subs s), '[]'::jsonb);
  elsif p_op = 'sub_save' then
    insert into public.stock_push_subs (endpoint, p256dh, auth)
    values (p_arg->>'endpoint', p_arg->>'p256dh', p_arg->>'auth')
    on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth;
  elsif p_op = 'sub_delete' then
    delete from public.stock_push_subs where endpoint = p_arg->>'endpoint';
  else
    return jsonb_build_object('error', 'unknown_op');
  end if;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.stock_call(text, text, jsonb) from public;
grant execute on function public.stock_call(text, text, jsonb) to anon, authenticated;
