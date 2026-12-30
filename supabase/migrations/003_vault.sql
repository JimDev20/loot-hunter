-- Slice 2: trophy cards. Title, rarity and price come from the recorded scan,
-- so a card cannot be invented. Hunters only set what they paid and sold it for.
create table public.trophy_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.hunter_profiles(id) on delete cascade,
  scan_uuid uuid not null unique references public.scan_log(scan_uuid) on delete cascade,
  item_title text not null,
  loot_class text not null,
  rarity text not null,
  est_value_min int,
  est_value_max int,
  buy_price int not null default 0 check (buy_price between 0 and 10000000),
  sold_price int check (sold_price between 0 and 10000000),
  image_url text not null, -- path in the private trophy-cards bucket
  created_at timestamptz not null default now()
);
create index trophy_cards_user on public.trophy_cards (user_id, created_at desc);
alter table public.trophy_cards enable row level security;
revoke all on public.trophy_cards from anon, authenticated;
grant select, delete on public.trophy_cards to authenticated;
grant update (buy_price, sold_price) on public.trophy_cards to authenticated;
create policy "read own cards" on public.trophy_cards for select to authenticated using (user_id = (select auth.uid()));
create policy "edit own cards" on public.trophy_cards for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "delete own cards" on public.trophy_cards for delete to authenticated using (user_id = (select auth.uid()));

create function public.save_card(p_scan_uuid uuid, p_buy_price int) returns public.trophy_cards
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  card public.trophy_cards;
begin
  insert into public.trophy_cards (user_id, scan_uuid, item_title, loot_class, rarity, est_value_min, est_value_max, buy_price, image_url)
  select me, s.scan_uuid, i.title, i.loot_class, s.result->>'rarity', (s.result->>'min')::int, (s.result->>'max')::int,
         p_buy_price, me || '/' || s.scan_uuid || '.jpg'
  from public.scan_log s join public.loot_items i on i.id = s.item_id
  where s.scan_uuid = p_scan_uuid and s.user_id = me
  on conflict (scan_uuid) do update set buy_price = excluded.buy_price
  returning * into card;
  if card.id is null then raise exception 'BAD_SCAN'; end if;
  return card;
end $$;
revoke all on function public.save_card(uuid, int) from public, anon;
grant execute on function public.save_card(uuid, int) to authenticated;

-- Private bucket: JPEG only, 150 KB at most. A photo must be named after one of
-- the hunter's own scans, which also bounds how much one account can store.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('trophy-cards', 'trophy-cards', false, 153600, array['image/jpeg']);
create policy "add own card photo" on storage.objects for insert to authenticated with check (
  bucket_id = 'trophy-cards' and exists (select 1 from public.scan_log s
    where s.user_id = (select auth.uid()) and name = s.user_id || '/' || s.scan_uuid || '.jpg'));
create policy "read own card photo" on storage.objects for select to authenticated using (
  bucket_id = 'trophy-cards' and split_part(name, '/', 1) = (select auth.uid())::text);
create policy "delete own card photo" on storage.objects for delete to authenticated using (
  bucket_id = 'trophy-cards' and split_part(name, '/', 1) = (select auth.uid())::text);
