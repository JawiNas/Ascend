# ASCEND — Hosting on Vercel

Your project in Vercel's format:

```
ascend-vercel/
├── public/
│   └── index.html      ← the entire ASCEND app (what visitors see)
├── api/
│   ├── generate.js     ← serverless function: proxies AI calls, hides your key
│   └── health.js       ← lets the app detect it's on your site (hides key box)
├── vercel.json         ← gives the AI function 60 seconds to finish
└── package.json
```

Vercel automatically serves everything in `public/` as your website and turns
each file in `api/` into an endpoint (`/api/generate`, `/api/health`).
Visitors never see your API key — it lives only in Vercel's environment
variables on the server side.

---

## Step 0 — Get your API key (once)

1. Go to **console.anthropic.com** → sign up (pay-as-you-go, no subscription).
2. Left menu → **API Keys** → **Create Key** → copy it (starts with `sk-ant-`).
3. Add a few dollars of credit under **Billing**. One full generation
   (CV + cover letter + message) costs a few cents.

---

## Option A — Deploy via GitHub (recommended, ~10 minutes)

1. Create a free **GitHub** account (github.com) if you don't have one.
2. GitHub → **New repository** → name it `ascend` → Create.
3. Click **uploading an existing file** and drag in, keeping the folder
   structure intact:
   - the `public` folder (with `index.html` inside it)
   - the `api` folder (with both `.js` files inside it)
   - `vercel.json`
   - `package.json`
   Commit changes.
4. Go to **vercel.com** → sign up **with GitHub**.
5. Click **Add New… → Project** → your `ascend` repo appears → **Import**.
6. Before deploying, open **Environment Variables** on that screen and add:
   - **Name:** `ANTHROPIC_API_KEY`
   - **Value:** `sk-ant-YOUR-KEY-HERE`
   (leave it enabled for Production, Preview, and Development)
7. Leave every other setting on its default (Framework Preset: **Other**)
   and click **Deploy**.
8. ~1 minute later you get your live link, like
   `https://ascend-yourname.vercel.app`. Open it — the API-key box on the
   page disappears by itself, which confirms the server key is working.

From now on, any file you change in the GitHub repo redeploys automatically.

## Option B — Deploy from your computer with the Vercel CLI (no GitHub)

1. Install **Node.js LTS** from nodejs.org.
2. Open a terminal inside the unzipped `ascend-vercel` folder and run:
   ```
   npx vercel
   ```
   Log in when prompted, accept the defaults (just press Enter at each
   question).
3. Add your key, then deploy to production:
   ```
   npx vercel env add ANTHROPIC_API_KEY
   ```
   (paste your key when asked, select all environments)
   ```
   npx vercel --prod
   ```
4. The command prints your live URL.

---

## After it's live

- **Custom domain:** Vercel dashboard → your project → **Settings →
  Domains** → add `www.yourdomain.com` and follow the DNS instructions.
- **Spending protection:** the built-in limit allows ~15 generations per
  visitor per hour. To change it, edit `MAX_PER_WINDOW` at the top of
  `api/generate.js`. Also set a monthly spend cap at console.anthropic.com
  → Billing for full peace of mind.
- **Changed your key?** Update the environment variable in Vercel →
  Settings → Environment Variables, then **Redeploy** (Deployments tab →
  ⋯ → Redeploy).

---

## Good to know about Vercel

- The free (Hobby) plan is fine for this app. `vercel.json` already grants
  the AI call up to 60 seconds, which long CVs need — don't delete it.
- Uploaded CV photos are compressed in the visitor's browser before being
  sent, so they fit comfortably under Vercel's request size limit.
- Vercel Hobby is for personal, non-commercial use. If Ascend becomes a
  paid service for others, move to Vercel Pro.

## Safety notes

- **Never** paste your API key into `index.html` or commit it to GitHub —
  it belongs only in the environment variable.
- If a key ever leaks, delete it at console.anthropic.com and create a new one.
