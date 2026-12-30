# Loot Hunter

**Open the app: https://loot-hunter.pages.dev**

Scan secondhand finds with your phone, see what they are, and rank up as a hunter. It runs in the browser, so there is nothing to install. Sign in with Google to start.

- Knows about 58,000 names: clothing, shoe and bag brands, watches, cameras, phones, audio, consoles, old games, toys, books, music, films, sports teams, coins, kitchenware, pens and tools. Scans of these are free and unlimited.
- When an item is not on the list, the hunter can choose the AI camera. The app never uses the AI by itself. Free hunters get 5 AI scans in total, Pro gets 15 a day.
- 157 popular items have an estimated resale price in pesos. The others link to current and sold listings.
- Keep finds in a private vault with what you paid and what you sold them for.
- Earn XP, finish daily quests and climb from E-Rank to S-Rank.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Runs the app on this computer |
| `npm test` | Tests the scan rules on a local Postgres, the matcher and the crop |
| `npm run test:e2e` | Runs the built app in Edge with a fake camera |
| `npm run build` | Creates `dist/`, ready to host |

## Turn on real accounts (Supabase and Google)

Without keys the app runs in demo mode and saves on the device only.

1. Create a free project at supabase.com.
2. In the SQL Editor run `supabase/migrations/001_slice1.sql`, `supabase/migrations/002_ai.sql`, `supabase/migrations/003_vault.sql`, `supabase/migrations/004_pro.sql`, `supabase/migrations/005_catalog.sql`, `supabase/migrations/006_ai_count.sql`, then `supabase/seed.sql` and `supabase/seed-catalog.sql`. The last file is large: run it in parts of about 4,000 lines.
3. In Google Cloud Console create an OAuth client of type "Web application". Its redirect URI is the callback URL shown in Supabase under Authentication > Providers > Google. Paste the client ID and secret into that same Supabase page.
4. In Supabase under Authentication > URL Configuration, set the Site URL to the address of the app and add `http://localhost:5173/` as a redirect URL.
5. Copy `.env.example` to `.env.local` and fill in the project URL and the anon key. Never use the `service_role` key here.

## Turn on the photo AI (free)

The phone reads exact model numbers itself. It also knows the names in the catalogue. For anything else the hunter can use the AI camera, which asks a vision model (Gemma 4) on Cloudflare Workers AI. Without this setup, scanning still works with text and barcodes only.

1. Create a free Cloudflare account and stay on the Workers Free plan.
2. Copy the account ID, and create an API token with the permission Workers AI Read.
3. Run these with the Supabase CLI. The token stays on the server and must never go in `.env.local`.

```powershell
npx supabase login
```
```powershell
npx supabase link
```
```powershell
npx supabase secrets set CLOUDFLARE_ACCOUNT_ID=your-id CLOUDFLARE_AI_TOKEN=your-token
```
```powershell
npx supabase functions deploy identify
```

The free allowance is 10,000 neurons a day. The app stops itself at 300 AI scans a day in total. A free hunter gets 5 in all, Pro gets 15 a day (`005_catalog.sql`). Check the real cost per scan in the Cloudflare dashboard after the first scans and adjust the 300.

Gemini's free API was not used: its terms exclude apps likely to be used by people under 18, and it trains on free-tier photos.

## Put it online

Use Cloudflare Pages (free), not GitHub Pages. GitHub does not allow Pages for running an online business, and this app sells Pro. Build command `npm run build`, output folder `dist`, and the two `VITE_` values from `.env.local` as build variables. `public/_headers` adds security headers there.

There is no automatic keep-alive ping. Supabase pauses free projects after a week of low user activity and does not say whether automated pings are fine. A paused project can be started again in the dashboard.

## Sell Pro

1. Make keys in the Supabase SQL Editor: `select * from private.make_keys(20);`. Each key works once.
2. Add them to a product in your Ko-fi **shop**. Do not give keys for tips: Ko-fi defines a tip as money given with nothing expected in return.
3. Fill in `src/config.ts` (Ko-fi link, GCash QR file, support page) and build again. Empty values stay hidden.

The demo build accepts `DEMO-KEY`, so you can see Pro without a real key.

## Bounties and gear

- `public/bounties.json` is a list of real collector requests: `[{"item":"Sony PSP Go","budget":"₱5,000","note":"Working","by":"Ana","url":"https://..."}]`. Ask the person before you list them. It is empty for now.
- `src/data/gear.json` holds the gear tips. The links are plain shop searches. If you change them to affiliate links, say so on that screen.

## Add an item

Copy a line in `data/loot.json`, change it, and run `npm run assets`. It reports any mistake by item name. Example:

```json
{"id":"sony-psp","cls":"RETRO TECH","title":"Sony PSP","note":"Handheld console","rarity":"RARE","min":2500,"max":5000,"codes":["PSP-*","PLAYSTATION PORTABLE"]}
```

- `cls`: DIGICAMS, RETRO TECH, APPAREL, TOYS, BOOKS or HOME. `rarity`: COMMON, UNCOMMON, RARE or MYTHIC. `min` and `max` are pesos.
- `codes`: text printed on the item. `*` at the end means a model number follows.
- `weak` (optional): short text that only counts next to another word, such as `[["501",["LEVI","LEVIS"]]]`.
- `barcodes` (optional): first digits of the barcode.

Once the database is live, also run the new `supabase/seed.sql` in the SQL Editor and deploy the `identify` function again.

## The catalogue

`src/data/catalog.json` holds brand and model names from [Wikidata](https://www.wikidata.org), which is public domain (CC0). `data/brands.txt` adds about 3,300 names by hand, those common in Philippine ukay-ukay first. The catalogue has no prices or photos, and rarity there is a guess from year, type and how sought-after a brand is. To add a brand, put its name in `data/brands.txt` and run `python scripts/catalog.py`. `python scripts/catalog.py --fetch` downloads everything again, then run `npm run assets` and the new `supabase/seed-catalog.sql`.

## How it fits together

- `data/loot.json` is the one place to edit items. `npm run assets` turns it into the public list (no prices) and `supabase/seed.sql`. Run the seed again after a change.
- Prices in it are rough estimates inside the ranges of the master plan. Check them against real sold listings before launch.
- The database decides XP, scan limits and prices. The browser cannot change them, but it does report which item it read, so a determined user could report an item they do not have. Each item gives XP once a day, up to 20 items.
- The AI picks from the loot list or names the item, and that name is looked up in the catalogue. It never sets a price.
- The AI service does not keep photos, and only gets those a hunter sends with the AI camera. Photos of finds a hunter keeps go to a private storage bucket that only that hunter can open.
