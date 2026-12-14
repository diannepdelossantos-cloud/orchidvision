-- OrchAi per-account daily message allowance and shared answer cache.
--
-- Run once in Supabase Dashboard > SQL Editor. Only the orchai-chat Edge
-- Function (service role) touches these: RLS is on with no policies, and the
-- functions are not executable by anon/authenticated, so the app cannot read
-- other users' counts or reset its own.

create table if not exists public.orchai_usage (
  user_id text not null,          -- Firebase uid
  day date not null,              -- Philippine calendar day
  count integer not null default 0,
  primary key (user_id, day)
);
alter table public.orchai_usage enable row level security;

-- Answers to identical first questions (e.g. the ready-made ones), so asking
-- them again doesn't spend Gemini quota or the user's allowance.
create table if not exists public.orchai_cache (
  question text primary key,      -- normalized question text
  reply text not null,
  created_at timestamptz not null default now()
);
alter table public.orchai_cache enable row level security;

-- Uses one message from today's allowance. Returns how many are left after
-- this one, or -1 if the limit was already reached (nothing is used then).
create or replace function public.orchai_try_use(p_user_id text, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_day date := (now() at time zone 'Asia/Manila')::date;
  v_count integer;
begin
  insert into orchai_usage (user_id, day, count)
  values (p_user_id, v_day, 1)
  on conflict (user_id, day) do update
    set count = orchai_usage.count + 1
    where orchai_usage.count < p_limit
  returning count into v_count;

  if v_count is null then
    return -1;
  end if;
  return p_limit - v_count;
end;
$$;

-- Gives back a message when Gemini failed, so errors don't eat the allowance.
create or replace function public.orchai_refund(p_user_id text)
returns void
language sql
security definer
set search_path = public
as $$
  update orchai_usage
  set count = greatest(count - 1, 0)
  where user_id = p_user_id
    and day = (now() at time zone 'Asia/Manila')::date;
$$;

-- Messages left today without using one (for cached answers).
create or replace function public.orchai_remaining(p_user_id text, p_limit integer)
returns integer
language sql
security definer
set search_path = public
as $$
  select greatest(p_limit - coalesce(
    (select count from orchai_usage
     where user_id = p_user_id
       and day = (now() at time zone 'Asia/Manila')::date), 0), 0);
$$;

revoke execute on function public.orchai_try_use(text, integer) from public, anon, authenticated;
revoke execute on function public.orchai_refund(text) from public, anon, authenticated;
revoke execute on function public.orchai_remaining(text, integer) from public, anon, authenticated;
grant execute on function public.orchai_try_use(text, integer) to service_role;
grant execute on function public.orchai_refund(text) to service_role;
grant execute on function public.orchai_remaining(text, integer) to service_role;
