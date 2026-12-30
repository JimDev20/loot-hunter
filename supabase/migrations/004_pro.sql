-- Slice 3 and 4: Pro keys, themes and the free listing preview.
create table public.activation_keys (
  key_code text primary key,
  is_redeemed boolean not null default false,
  redeemed_by uuid references public.hunter_profiles(id) on delete set null,
  redeemed_at timestamptz,
  created_at timestamptz not null default now()
);
create table public.key_tries (
  user_id uuid not null references public.hunter_profiles(id) on delete cascade,
  day date not null,
  tries int not null default 0,
  primary key (user_id, day)
);
alter table public.activation_keys enable row level security;
alter table public.key_tries enable row level security;
revoke all on public.activation_keys, public.key_tries from anon, authenticated;

alter table public.hunter_profiles add constraint known_theme check (active_theme in ('SYSTEM_CYAN', 'SHADOW_MONARCH'));
alter table public.trophy_cards add column preview boolean not null default false;

-- Run by the owner in the SQL Editor: select * from private.make_keys(20);
create function private.make_keys(p_count int) returns setof text
language plpgsql security definer set search_path = '' as $$
declare
  abc constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea; k text;
begin
  for n in 1..least(p_count, 500) loop
    -- gen_random_uuid uses the secure generator. The bytes with fixed UUID bits (6 and 8) are skipped.
    bytes := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    select 'SRANK-' || string_agg(substr(abc, 1 + get_byte(bytes, i) % 31, 1) || case when i = 5 then '-' else '' end, '' order by i)
      into k from generate_series(0, 13) i where i not in (6, 8);
    insert into public.activation_keys (key_code) values (k);
    return next k;
  end loop;
end $$;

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
    'scansLeft', case when p.is_pro then null else greatest(0, 5 - p.scans_today) end,
    'quests', jsonb_build_array(
      jsonb_build_object('id', 'first', 'xp', 20, 'done', day.n >= 1),
      jsonb_build_object('id', 'digicam', 'xp', 80, 'done', day.cams >= 1),
      jsonb_build_object('id', 'three', 'xp', 60, 'done', day.n >= 3)),
    'recent', coalesce((select jsonb_agg(r.result order by r.created_at desc)
      from (select result, created_at from public.scan_log where user_id = p.id order by created_at desc limit 5) r), '[]'::jsonb))
  from day
$$;

-- Answers instead of raising, because an error would also undo the count of wrong tries.
create function public.redeem_activation_key(p_key text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.hunter_profiles := private.touch_profile();
  n int;
begin
  if p.is_pro then return jsonb_build_object('outcome', 'ALREADY_PRO', 'status', private.status_json(p)); end if;
  insert into public.key_tries (user_id, day, tries) values (p.id, p.last_scan_date, 1)
  on conflict (user_id, day) do update set tries = public.key_tries.tries + 1 returning tries into n;
  if n > 10 then return jsonb_build_object('outcome', 'TOO_MANY_TRIES', 'status', private.status_json(p)); end if;

  update public.activation_keys set is_redeemed = true, redeemed_by = p.id, redeemed_at = now()
  where key_code = upper(btrim(p_key)) and not is_redeemed;
  if not found then return jsonb_build_object('outcome', 'BAD_KEY', 'status', private.status_json(p)); end if;

  update public.hunter_profiles set is_pro = true where id = p.id returning * into p;
  -- Pro also opens the prices of earlier finds.
  update public.scan_log s set result = s.result || jsonb_build_object('locked', false, 'min', i.value_min, 'max', i.value_max)
  from public.loot_items i where i.id = s.item_id and s.user_id = p.id and (s.result->>'locked')::boolean;
  update public.trophy_cards c set est_value_min = (s.result->>'min')::int, est_value_max = (s.result->>'max')::int
  from public.scan_log s where s.scan_uuid = c.scan_uuid and c.user_id = p.id and c.est_value_min is null;
  return jsonb_build_object('outcome', 'OK', 'status', private.status_json(p));
end $$;

create function public.set_theme(p_theme text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.hunter_profiles := private.touch_profile();
begin
  if p_theme <> 'SYSTEM_CYAN' and not p.is_pro then raise exception 'PRO_ONLY'; end if;
  update public.hunter_profiles set active_theme = p_theme where id = p.id returning * into p;
  return private.status_json(p);
end $$;

create or replace function public.save_card(p_scan_uuid uuid, p_buy_price int) returns public.trophy_cards
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  card public.trophy_cards;
begin
  insert into public.trophy_cards (user_id, scan_uuid, item_title, loot_class, rarity, est_value_min, est_value_max, buy_price, image_url, preview)
  select me, s.scan_uuid, i.title, i.loot_class, s.result->>'rarity', (s.result->>'min')::int, (s.result->>'max')::int,
         p_buy_price, me || '/' || s.scan_uuid || '.jpg', (s.result->>'preview')::boolean
  from public.scan_log s join public.loot_items i on i.id = s.item_id
  where s.scan_uuid = p_scan_uuid and s.user_id = me
  on conflict (scan_uuid) do update set buy_price = excluded.buy_price
  returning * into card;
  if card.id is null then raise exception 'BAD_SCAN'; end if;
  return card;
end $$;

revoke all on all functions in schema private from public;
revoke all on function public.redeem_activation_key(text), public.set_theme(text) from public, anon;
grant execute on function public.redeem_activation_key(text), public.set_theme(text) to authenticated;
