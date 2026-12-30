# Loot Hunter

Browser-only web app: scan secondhand finds, see an estimated resale price, and rank up. It runs from a link on GitHub Pages. Nothing to install.

Status: Slices 1 and 2 are built. For the next step read `SESSION.md`.

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Runs the app on this computer |
| `npm test` | Tests the scan rules on a local Postgres, the matcher and the crop |
| `npm run test:e2e` | Runs the built app in Edge with a fake camera |
| `npm run build` | Creates `dist/`, ready for GitHub Pages |

## Turn on real accounts (Supabase and Google)

Without keys the app runs in demo mode and saves on the device only.

1. Create a free project at supabase.com.
2. In the SQL Editor run `supabase/migrations/001_slice1.sql`, `supabase/migrations/002_ai.sql`, `supabase/migrations/003_vault.sql`, then `supabase/seed.sql`.
3. In Google Cloud Console create an OAuth client of type "Web application". Its redirect URI is the callback URL shown in Supabase under Authentication > Providers > Google. Paste the client ID and secret into that same Supabase page.
4. In Supabase under Authentication > URL Configuration, set the Site URL to the GitHub Pages address and add `http://localhost:5173/` as a redirect URL.
5. Copy `.env.example` to `.env.local` and fill in the project URL and the anon key. Never use the `service_role` key here.

## Turn on the photo AI (free)

The phone reads exact model numbers itself. Everything else goes to a vision model (Gemma 4) on Cloudflare Workers AI. Without this setup, scanning still works with text and barcodes only.

1. Create a free Cloudflare account and stay on the Workers Free plan.
2. Copy the account ID, and create an API token with the permissions Workers AI Read and Workers AI Edit.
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

The free allowance is 10,000 neurons a day. The app stops itself at 300 AI scans a day in total and 15 per hunter (`002_ai.sql`). Check the real cost per scan in the Cloudflare dashboard after the first scans and adjust the 300.

Gemini's free API was not used: its terms exclude apps likely to be used by people under 18, and it trains on free-tier photos.

## Add an item

Copy a line in `data/loot.json`, change it, and run `npm run assets`. It reports any mistake by item name. Example:

```json
{"id":"sony-psp","cls":"RETRO TECH","title":"Sony PSP","note":"Handheld console","rarity":"RARE","min":2500,"max":5000,"codes":["PSP-*","PLAYSTATION PORTABLE"]}
```

- `cls`: DIGICAMS, RETRO TECH, APPAREL, TOYS or BOOKS. `rarity`: COMMON, UNCOMMON, RARE or MYTHIC. `min` and `max` are pesos.
- `codes`: text printed on the item. `*` at the end means a model number follows.
- `weak` (optional): short text that only counts next to another word, such as `[["501",["LEVI","LEVIS"]]]`.
- `barcodes` (optional): first digits of the barcode.

Once the database is live, also run the new `supabase/seed.sql` in the SQL Editor and deploy the `identify` function again.

## How it fits together

- `data/loot.json` is the one place to edit items. `npm run assets` turns it into the public list (no prices) and `supabase/seed.sql`. Run the seed again after a change.
- Prices in it are rough estimates inside the ranges of the master plan. Check them against real sold listings before launch.
- The database decides XP, scan limits and prices. The browser cannot change them, but it does report which item it read, so a determined user could report an item they do not have. The daily limit bounds that.
- The AI only picks from the loot list. It never sets a price.
- The AI service does not keep photos, and only gets those the phone cannot read. Photos of finds a hunter keeps go to a private storage bucket that only that hunter can open.
