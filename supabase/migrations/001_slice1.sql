-- Loot Hunter, slice 1: profiles, loot values, scans.
-- Browsers can only READ their own rows. Every change goes through the functions
-- below, so nobody can grant themselves XP, scans or Pro from the console.

create table public.hunter_profiles (
  id uuid primary key references auth.users on delete cascade,
  hunter_code text unique not null,
  display_name text,
  level int not null default 1,
  xp int not null default 0,
  hunter_rank text not null default 'E-RANK',
  is_pro boolean not null default false,
  free_pro_preview_used boolean not null default false,
  scans_today int not null default 0,
  last_scan_date date not null default (now() at time zone 'Asia/Manila')::date,
  active_theme text not null default 'SYSTEM_CYAN',
  created_at timestamptz not null default now()
);

-- Rarity and prices stay on the server: no policy, so browsers cannot read this table.
create table public.loot_items (
  id text primary key,
  loot_class text not null,
  title text not null,
  rarity text not null check (rarity in ('COMMON','UNCOMMON','RARE','MYTHIC')),
  value_min int not null,
  value_max int not null check (value_max >= value_min)
);

create table public.scan_log (
  scan_uuid uuid primary key,
  user_id uuid not null references public.hunter_profiles(id) on delete cascade,
  item_id text not null references public.loot_items(id),
  scan_date date not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);
create index scan_log_user_day on public.scan_log (user_id, scan_date);

alter table public.hunter_profiles enable row level security;
alter table public.loot_items enable row level security;
alter table public.scan_log enable row level security;
revoke all on public.hunter_profiles, public.loot_items, public.scan_log from anon, authenticated;
grant select on public.hunter_profiles, public.scan_log to authenticated;
create policy "read own profile" on public.hunter_profiles for select to authenticated using (id = (select auth.uid()));
create policy "read own scans" on public.scan_log for select to authenticated using (user_id = (select auth.uid()));

create schema if not exists private;
revoke all on schema private from public;

-- Level L starts at 50 * L * (L - 1) XP: 100 for level 2, 300 for level 3.
create function private.level_for(p_xp int) returns int language sql immutable set search_path = '' as
$$ select floor((1 + sqrt(1 + p_xp / 12.5)) / 2)::int $$;

create function private.rank_for(p_level int) returns text language sql immutable set search_path = '' as
$$ select case when p_level >= 60 then 'S-RANK' when p_level >= 40 then 'A-RANK' when p_level >= 25 then 'B-RANK'
               when p_level >= 15 then 'C-RANK' when p_level >= 5 then 'D-RANK' else 'E-RANK' end $$;

-- Creates the profile on first use, applies the midnight reset, and locks the row.
create function private.touch_profile() returns public.hunter_profiles
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  today date := (now() at time zone 'Asia/Manila')::date;
  p public.hunter_profiles;
  abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  if me is null then raise exception 'NOT_SIGNED_IN'; end if;
  while not exists (select 1 from public.hunter_profiles where id = me) loop
    insert into public.hunter_profiles (id, hunter_code, display_name)
    select me,
      'HNT-' || (select string_agg(substr(abc, 1 + floor(random() * length(abc))::int, 1), '') from generate_series(1, 4)),
      left(coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', 'Hunter'), 40)
    from auth.users u where u.id = me
    on conflict do nothing;
    if not found and not exists (select 1 from auth.users where id = me) then raise exception 'NOT_SIGNED_IN'; end if;
  end loop;
  select * into p from public.hunter_profiles where id = me for update;
  if p.last_scan_date < today then
    update public.hunter_profiles set scans_today = 0, last_scan_date = today where id = me returning * into p;
  end if;
  return p;
end $$;

create function private.status_json(p public.hunter_profiles) returns jsonb
language sql stable security definer set search_path = '' as $$
  with day as (
    select count(*) as n, count(*) filter (where i.loot_class = 'DIGICAMS') as cams
    from public.scan_log s join public.loot_items i on i.id = s.item_id
    where s.user_id = p.id and s.scan_date = p.last_scan_date
  )
  select jsonb_build_object(
    'code', p.hunter_code, 'name', p.display_name, 'level', p.level, 'rank', p.hunter_rank, 'xp', p.xp,
    'levelStart', 50 * p.level * (p.level - 1), 'levelEnd', 50 * p.level * (p.level + 1),
    'isPro', p.is_pro, 'previewUsed', p.free_pro_preview_used,
    'scansLeft', case when p.is_pro then null else greatest(0, 5 - p.scans_today) end,
    'quests', jsonb_build_array(
      jsonb_build_object('id', 'first', 'xp', 20, 'done', day.n >= 1),
      jsonb_build_object('id', 'digicam', 'xp', 80, 'done', day.cams >= 1),
      jsonb_build_object('id', 'three', 'xp', 60, 'done', day.n >= 3)),
    'recent', coalesce((select jsonb_agg(r.result order by r.created_at desc)
      from (select result, created_at from public.scan_log where user_id = p.id order by created_at desc limit 5) r), '[]'::jsonb))
  from day
$$;

create function public.hunter_status() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return private.status_json(private.touch_profile());
end $$;

-- Records one matched item. Sending the same scan_uuid again returns the first
-- result, so double taps and retries on weak signal never cost a second scan.
create function public.record_scan(p_scan_uuid uuid, p_item_id text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.hunter_profiles := private.touch_profile();
  item public.loot_items;
  old public.scan_log;
  n int; cams int; repeats int;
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
  if not p.is_pro and p.scans_today >= 5 then raise exception 'DAILY_LIMIT'; end if;

  select count(*), count(*) filter (where i.loot_class = 'DIGICAMS'), count(*) filter (where s.item_id = item.id)
    into n, cams, repeats
  from public.scan_log s join public.loot_items i on i.id = s.item_id
  where s.user_id = p.id and s.scan_date = p.last_scan_date;

  -- The same item gives XP once a day, so unlimited scans cannot be farmed.
  if repeats = 0 then
    gained := case item.rarity when 'MYTHIC' then 250 when 'RARE' then 120 when 'UNCOMMON' then 70 else 40 end;
  end if;
  if n = 0 then quest_xp := quest_xp + 20; end if;
  if n = 2 then quest_xp := quest_xp + 60; end if;
  if cams = 0 and item.loot_class = 'DIGICAMS' then quest_xp := quest_xp + 80; end if;

  preview := not p.is_pro and not p.free_pro_preview_used and item.rarity in ('RARE', 'MYTHIC');
  open_price := p.is_pro or preview or item.rarity = 'COMMON';
  res := jsonb_build_object(
    'scanId', p_scan_uuid, 'itemId', item.id, 'rarity', item.rarity, 'xp', gained, 'questXp', quest_xp,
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

revoke all on all functions in schema private from public;
revoke all on function public.hunter_status(), public.record_scan(uuid, text) from public, anon;
grant execute on function public.hunter_status(), public.record_scan(uuid, text) to authenticated;
