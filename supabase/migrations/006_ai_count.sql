-- A free hunter has only 5 AI scans, so one is counted after the AI named something, not before.
-- Every call still counts toward the daily limits, also a failed one.
create or replace function public.claim_ai_call() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  p public.hunter_profiles := private.touch_profile();
  today date := (now() at time zone 'UTC')::date;
  used int;
begin
  if not p.is_pro and p.ai_free_used >= 5 then return false; end if;
  perform pg_advisory_xact_lock(7401);
  select coalesce(sum(calls), 0) into used from public.ai_usage where day = today;
  -- The last 100 of the shared daily allowance are kept for people who paid.
  if used >= (case when p.is_pro then 300 else 200 end) then return false; end if;
  if (select coalesce(max(calls), 0) from public.ai_usage where day = today and user_id = p.id) >= 15 then return false; end if;
  insert into public.ai_usage (day, user_id, calls) values (today, p.id, 1)
  on conflict (day, user_id) do update set calls = public.ai_usage.calls + 1;
  return true;
end $$;

-- The identify function calls this as the hunter after a useful answer. Calling it by hand only uses up one's own scans.
create function public.count_ai_answer() returns void
language plpgsql security definer set search_path = '' as $$
declare p public.hunter_profiles := private.touch_profile();
begin
  if not p.is_pro then update public.hunter_profiles set ai_free_used = least(5, ai_free_used + 1) where id = p.id; end if;
end $$;
revoke all on function public.count_ai_answer() from public, anon;
grant execute on function public.count_ai_answer() to authenticated;
