-- Scans of items on the list are unlimited. Only the photo AI is counted:
-- 5 calls in total for a free hunter, 15 a day with Pro.
-- The list also holds models whose price is not known yet.
alter table public.loot_items alter column value_min drop not null, alter column value_max drop not null;
alter table public.loot_items add constraint price_both_or_none check ((value_min is null) = (value_max is null));
alter table public.hunter_profiles add column ai_free_used int not null default 0;

create or replace function private.status_json(p public.hunter_profiles) returns jsonb
language sql stable security definer set search_path = '' as $$
  with day as (
    select count(*) as n, count(*) filter (where i.loot_class = 'DIGICAMS') as cams
    from public.scan_log s join public.loot_items i on i.id = s.item_id
    where s.user_id = p.id and s.scan_date = p.last_scan_date
  )
  select jsonb_build_object(
    'code', p.hunter_code, 'name', p.display_name, 'level', p.level, 'rank', p.hunter_rank, 'xp', p.xp,
    'levelStart', 50 * p.level * (p.level - 1), 'levelEnd', 50 * p.level * (p.level + 1),
    'isPro', p.is_pro, 'previewUsed', p.free_pro_preview_used, 'theme', p.active_theme,
    'scansLeft', null, -- pages opened before this change still read it
    'aiLeft', greatest(0, case when p.is_pro
      then 15 - (select coalesce(max(calls), 0) from public.ai_usage where user_id = p.id and day = (now() at time zone 'UTC')::date)
      else 5 - p.ai_free_used end),
    'quests', jsonb_build_array(
      jsonb_build_object('id', 'first', 'xp', 20, 'done', day.n >= 1),
      jsonb_build_object('id', 'digicam', 'xp', 80, 'done', day.cams >= 1),
      jsonb_build_object('id', 'three', 'xp', 60, 'done', day.n >= 3)),
    'recent', coalesce((select jsonb_agg(r.result order by r.created_at desc)
      from (select result, created_at from public.scan_log where user_id = p.id order by created_at desc limit 5) r), '[]'::jsonb))
  from day
$$;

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
  if not p.is_pro then update public.hunter_profiles set ai_free_used = ai_free_used + 1 where id = p.id; end if;
  return true;
end $$;

create or replace function public.record_scan(p_scan_uuid uuid, p_item_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.hunter_profiles := private.touch_profile();
  item public.loot_items;
  old public.scan_log;
  n int; cams int; repeats int; kinds int;
  gained int := 0; quest_xp int := 0;
  preview boolean; open_price boolean;
  res jsonb;
begin
  select * into old from public.scan_log where scan_uuid = p_scan_uuid;
  if found then
    if old.user_id <> p.id then raise exception 'BAD_SCAN'; end if;
    return jsonb_build_object('result', old.result, 'status', private.status_json(p));
  end if;
  select * into item from public.loot_items where id = p_item_id;
  if not found then raise exception 'UNKNOWN_ITEM'; end if;

  select count(*), count(*) filter (where i.loot_class = 'DIGICAMS'), count(*) filter (where s.item_id = item.id), count(distinct s.item_id)
    into n, cams, repeats, kinds
  from public.scan_log s join public.loot_items i on i.id = s.item_id
  where s.user_id = p.id and s.scan_date = p.last_scan_date;

  -- No person reaches this. It stops a script from filling the free database.
  if n >= 300 then raise exception 'DAILY_LIMIT'; end if;

  -- The same item gives XP once a day and 20 items a day give XP, so unlimited scans cannot be farmed.
  if repeats = 0 and kinds < 20 then
    gained := case item.rarity when 'MYTHIC' then 250 when 'RARE' then 120 when 'UNCOMMON' then 70 else 40 end;
  end if;
  if n = 0 then quest_xp := quest_xp + 20; end if;
  if n = 2 then quest_xp := quest_xp + 60; end if;
  if cams = 0 and item.loot_class = 'DIGICAMS' then quest_xp := quest_xp + 80; end if;

  -- An item without a price has nothing to hide, and must not use up the free preview.
  preview := item.value_min is not null and not p.is_pro and not p.free_pro_preview_used and item.rarity in ('RARE', 'MYTHIC');
  open_price := item.value_min is null or p.is_pro or preview or item.rarity = 'COMMON';
  res := jsonb_build_object(
    'scanId', p_scan_uuid, 'itemId', item.id, 'title', item.title, 'rarity', item.rarity, 'xp', gained, 'questXp', quest_xp,
    'preview', preview, 'locked', not open_price,
    'min', case when open_price then item.value_min end, 'max', case when open_price then item.value_max end);

  insert into public.scan_log (scan_uuid, user_id, item_id, scan_date, result)
  values (p_scan_uuid, p.id, item.id, p.last_scan_date, res);
  update public.hunter_profiles set
    xp = p.xp + gained + quest_xp,
    level = private.level_for(p.xp + gained + quest_xp),
    hunter_rank = private.rank_for(private.level_for(p.xp + gained + quest_xp)),
    scans_today = scans_today + 1,
    free_pro_preview_used = free_pro_preview_used or preview
  where id = p.id returning * into p;
  return jsonb_build_object('result', res, 'status', private.status_json(p));
end $$;
