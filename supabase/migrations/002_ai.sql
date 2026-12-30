-- Free photo AI: counts calls so one hunter cannot use up the shared daily allowance.
-- The day is UTC because that is when Cloudflare refills the free allowance.
create table public.ai_usage (
  day date not null,
  user_id uuid not null references public.hunter_profiles(id) on delete cascade,
  calls int not null default 0,
  primary key (day, user_id)
);
alter table public.ai_usage enable row level security;
revoke all on public.ai_usage from anon, authenticated;

create function public.claim_ai_call() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  p public.hunter_profiles := private.touch_profile();
  today date := (now() at time zone 'UTC')::date;
begin
  if not p.is_pro and p.scans_today >= 5 then return false; end if;
  perform pg_advisory_xact_lock(7401);
  if (select coalesce(sum(calls), 0) from public.ai_usage where day = today) >= 300 then return false; end if;
  if (select coalesce(max(calls), 0) from public.ai_usage where day = today and user_id = p.id) >= 15 then return false; end if;
  insert into public.ai_usage (day, user_id, calls) values (today, p.id, 1)
  on conflict (day, user_id) do update set calls = public.ai_usage.calls + 1;
  return true;
end $$;
revoke all on function public.claim_ai_call() from public, anon;
grant execute on function public.claim_ai_call() to authenticated;
