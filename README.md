# FadLab — standalone public build

A self-contained, deployable copy of **FadLab** (fadlab.vip): a dark-neon viral AI
photo-tools web app. It has **no dependency on Muse / Muse artifacts** — deploy
this folder to Vercel (or any host that serves static files + Node serverless
functions) and it runs on its own.

**The tools (18):** AI Pro Headshot · AI Action Figure · Hug My Younger Self ·
AI Baby Generator · 90s Yearbook · Pixar Me · Old Money Portrait · Magazine
Cover Star · Mini-Me · AI Thumbnail Maker · Anime Hero · Cartoon Me · Chibi
Avatar · Movie Poster · AI Roast Me · AI Hug Video · AI Baby Dance Video ·
AI Voice (Text to Audio). A visitor uploads one photo (two for Hug My Younger
Self / Baby Generator), the AI recreates them in the style. Free creations
carry a FadLab watermark and are downscaled; paid HD no-watermark unlocks are
sold through PayPal. Video tools render free at 480p / HD at 720p
(`wan-video/wan-2.5-i2v`, ~$0.25 / ~$0.50 per 5s clip). Two-photo tools route
to a multi-image model (`google/nano-banana`, `image_input` array) because
the default image model accepts a single input image. The Thumbnail Maker
never asks the image model for text — the user's exact title is composited
onto the result in the browser (canvas). AI Voice uses
`minimax/speech-02-turbo` (free up to 500 characters, credits/Pro up to
5,000).

**Pricing (PayPal, USD only):**

| Plan | USD | What it grants |
|---|---|---|
| Single HD Unlock | 2.99 | 1 HD unlock credit |
| 20 Credits Pack | 7.99 | 20 HD unlock credits |
| Pro — 30 days | 9.99 | Unlimited unlocks for 30 days |

(Historical note: pricing was originally AED 9 / 29 / 39 with a USD fallback;
the owner switched to USD-only pricing above in December 2026.)

New visitors get **3 free creations**. Credits/unlock state is stored in the
visitor's browser (`localStorage`) — there is no account system in this build.

---

## Folder structure

```
fadlab-public/
├── index.html            # App shell: hero, pricing modal, sticky action bar
├── styles.css            # Dark-neon design system
├── app.js                # All frontend logic: tools, upload, watermark
│                         # canvas, credits state, PayPal Smart Buttons
├── manifest.webmanifest  # PWA manifest (installable)
├── assets/icon.svg       # App icon
├── api/
│   ├── generate.js       # POST /api/generate — server-side AI generation.
│   │                     # Reads the AI key from an ENV VAR (never the client).
│   └── verify-paypal.js  # POST /api/verify-paypal — PayPal server-side order
│                         # verification (built, but PENDING activation — see below)
├── server.js             # LOCAL DEV ONLY — static server + /api shim (npm run dev)
├── vercel.json           # Vercel config (function timeouts, security headers)
├── .env.example          # Every env var, documented. Copy → .env.local for dev
└── package.json          # No dependencies. Node >= 18.
```

---

## Run it locally

```bash
cd fadlab-public
npm run dev            # → http://localhost:3000
```

No build step and no `npm install` are needed (zero dependencies). Without an
AI key set, the site runs fully except generation: the Create button returns
the honest **"AI engine not configured yet"** state and refunds the credit.

To test real generation locally, export the var in your shell before
starting (the dev server reads the process environment):

```bash
REPLICATE_API_TOKEN=... npm run dev
# optional model override: REPLICATE_MODEL=black-forest-labs/flux-kontext-pro
# or
OPENAI_API_KEY=... npm run dev
```

---

## Environment variables (set on the HOST, never in code)

| Variable | Required | Purpose |
|---|---|---|
| `REPLICATE_API_TOKEN` | One of the two providers | Replicate API token (preferred for image tools) |
| `REPLICATE_MODEL` | No | Replicate official model slug whose inputs accept `{ input_image, prompt }`. Defaults to `black-forest-labs/flux-kontext-pro`; no version hash needed (official-model endpoint) |
| `OPENAI_API_KEY` | One of the two providers | OpenAI key — image edits (`gpt-image-1`) + Roast Me text (`gpt-4o-mini`) |
| `OPENAI_IMAGE_MODEL` / `OPENAI_TEXT_MODEL` | No | Model overrides |
| `PAYPAL_CLIENT_ID` | For verification step | Same public Client ID already used in `app.js` |
| `PAYPAL_SECRET` | For verification step | PayPal app **secret** — server-only, see pending step below |

Notes:

- If **neither** AI key is set, `/api/generate` returns
  `503 { code: "AI_NOT_CONFIGURED" }` and the UI shows "AI engine not
  configured yet" — it never fakes a result.
- **Roast Me** needs a text/vision provider: with only Replicate configured it
  returns an explicit 501 for that one tool unless your Replicate model is a
  vision-language model. Setting `OPENAI_API_KEY` covers all six tools.
- The PayPal **Client ID** in `app.js` is a *public* identifier (it appears in
  every PayPal checkout page) — safe in client code. The **Secret** is not,
  and appears nowhere in this repo.

---

## Deploy to Vercel (step by step)

1. **Put this folder in a Git repo** (GitHub/GitLab/Bitbucket), or keep it
   local and use the Vercel CLI (`npm i -g vercel`).
2. Go to **vercel.com → Add New → Project → Import** the repo
   (CLI alternative: run `vercel` inside this folder).
3. Framework preset: **Other**. Build command: *none*. Output directory:
   *leave default (root)*. The static files are served as-is and everything
   under `api/` becomes a serverless function automatically.
4. **Settings → Environment Variables** — add your AI provider vars from the
   table above (Production environment). Add `PAYPAL_CLIENT_ID` /
   `PAYPAL_SECRET` too if you're activating verification (below).
5. **Deploy.** You get a `*.vercel.app` URL. Test: upload a photo, create,
   run a small real PayPal payment, unlock.
6. Every later `git push` (or `vercel --prod`) redeploys. Env var changes
   need a redeploy to take effect.

**Netlify-style alternative:** the static frontend works as-is; move the two
files in `api/` into `netlify/functions/` (same `(req, res)`-style handlers
need the standard Netlify handler signature adapted) and set the same env
vars in Site settings → Environment variables.

---

## Point fadlab.vip at the deployed app (Porkbun)

fadlab.vip is currently a **Porkbun URL forward** to a Muse-hosted copy.
Replace that forward with real hosting DNS:

1. In Vercel: **Project → Settings → Domains → Add** `fadlab.vip` and
   `www.fadlab.vip`. Vercel shows the exact DNS records to create
   (typically: an **A record** for the root `@` pointing to Vercel's IP it
   displays, and a **CNAME** for `www` pointing to `cname.vercel-dns.com` —
   **use the exact values Vercel shows you**, they are authoritative).
2. In **Porkbun → Domain Management → fadlab.vip**:
   - Open **URL Forwarding** and **delete the existing forward** (it conflicts
     with DNS hosting).
   - Open **DNS Records** and add the A and CNAME records from step 1.
   - Don't touch nameservers, email/MX records, or anything else.
3. Wait for propagation (Porkbun/Vercel usually verify within minutes; allow
   up to a few hours). Vercel auto-issues the HTTPS certificate once DNS
   verifies — the Domains screen shows when it's live.
4. Visit `https://fadlab.vip` and run the full test: free create → watermark
   visible → PayPal unlock → clean HD download.

---

## PayPal secret verification — STILL PENDING ⚠️

**Current state (soft-launch acceptable, not scale-proof):** PayPal Smart
Buttons capture the payment in the visitor's browser, and the frontend
grants the credits/unlock on PayPal's in-browser capture confirmation
(`app.js → renderPayPalButtons → onApprove`). Amounts are fixed in code and
each plan is explicit — but a technical user could invoke the client-side
grant without a real payment. **Do not drive serious paid traffic until
verification below is on.**

**The fix is already built** — `api/verify-paypal.js` performs the full
server-side check (OAuth with the app secret → fetch the order from
`api-m.paypal.com` → require status `COMPLETED` + a `COMPLETED` capture and
return the captured amount/currency for price comparison). It activates the
moment the owner-only secret is in place:

1. **developer.paypal.com → Apps & Credentials → Live → app "FadLab"** →
   copy the **Secret**. (Owner only. Never paste it into chat, git, or any
   file in this repo.)
2. **Vercel → Project → Settings → Environment Variables** → add
   `PAYPAL_CLIENT_ID` (same public ID as in `app.js`) and `PAYPAL_SECRET`,
   then **redeploy**.
3. **Frontend hook (one small edit in `app.js`):** in `onApprove`, after
   `actions.order.capture()`, `POST { orderId: details.id }` to
   `/api/verify-paypal`; only call `applyPaidPlan(...)` when the response is
   `verified: true` **and** the returned `amount.value` / `currency_code`
   match the plan sold. The exact hook point is marked with a `NOTE` comment
   in `renderPayPalButtons`.
4. Until the env vars exist, `/api/verify-paypal` deliberately returns
   `501 { code: "VERIFY_NOT_CONFIGURED" }` so nothing can silently depend
   on an unconfigured check.

Also still to verify with a real first live payment: that PayPal captures
and settles the USD amounts in the pricing table as expected.

---

## Ads

Three tasteful ad slots are designed into the layout — no popups, no
interstitials, nothing over the tools or the upload flow:

| Slot | Location |
|---|---|
| `home` | Landing page, below the hero / before-after slider |
| `result` | Result screen, below the share row — appears only after a creation completes, never blocking the result or the unlock button |
| `footer` | Landing page, in the footer area above the footer text |

**Config:** everything is driven by the single `ADS` object at the top of
`app.js` (search for "Ads config"). It has two modes:

- **`house` (default, active now):** the slots show **house ads** — styled
  cards promoting the owner's own channels: **BloopGamerX** (YouTube,
  eFootball), **German in Real Life** (YouTube) and **The Trade Gap**
  (Facebook, trading lessons). Free promotion from day one.
  ⚠️ The channel links in `ADS.house` are `"#"` placeholders — **paste the
  real channel URLs there** (the `href` of each entry in `ADS.house` in
  `app.js`) before driving traffic.
- **`adsense`:** the slots render Google AdSense units. In this mode each
  filled slot is labelled "Advertisement" in small muted text, and the
  AdSense script is loaded **only** when mode is `adsense` **and** a
  publisher ID is set. A slot whose unit ID is left empty collapses (no
  empty box), and with no publisher ID the slots fall back to house ads —
  an unconfigured slot can never break the layout.

**How to switch to AdSense (after the site is live on fadlab.vip):**

1. Apply at **google.com/adsense** with the live fadlab.vip site and wait
   for approval — **ads activate only after AdSense approves the site**;
   until then, keep mode on `house`.
2. In AdSense, create one ad unit per slot (Display ads, responsive) and
   note each unit's slot ID, plus your publisher ID (`ca-pub-…`).
3. In `app.js` → `ADS.adsense`: paste `publisherId` and the three unit IDs
   (`slots.home`, `slots.result`, `slots.footer`), then set
   `ADS.mode = "adsense"`.
4. Redeploy. Verify each slot fills; AdSense may show blank/PSA ads for
   the first hours after approval.

---

## Honest limitations of this build

- **No accounts / no database.** Credits and Pro live in `localStorage` —
  clearing browser data resets them, and they don't follow a user across
  devices. Add a real backend (DB + auth) before heavy marketing.
- **Generation cost is yours.** Every Create call bills against the AI
  provider key configured on the server. The 3-free-creations allowance is
  per browser, not per person.
- **Uploads are processed in-memory** by the serverless function (max ~6 MB
  image). Nothing is stored server-side after the request completes.
