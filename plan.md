# CredIT — Pre-Event Setup & Event-Day Execution Plan

## 1. Event Overview
* **Event:** Gemini 4 — Idea Sprints: Road to MVP (GDG Pune & GDG Cloud Pune)
* **Date & Time:** Saturday, December 19, 2026 | 9:00 AM – 5:00 PM IST
* **Venue:** Coditas, Nyati Tech Park, Digambar Nagar, Wadgaon Sheri, Pune
* **Track:** Finance
* **Core Goal:** Build and deploy a live, working Next.js prototype on **Google Cloud Run** that ingests bank transaction alert emails (via Gmail API) or bank statement PDFs, validates real financial statements, performs dual-tagging via **Gemini API** (`gemini-3.5-flash-lite` / `GEMINI_MODEL`), persists deduplicated transactions across refreshes/sessions, and outputs both a **Personal Monthly/Yearly Expense Sheet** and an **Anytime CA-Ready ITR Summary (Accurate FY 2025-26 / 2026-27 Old vs. New Regime Comparison with Sec. 87A Rebate + Smart Annualization + Visual Charts + Formula-Safe CSV Export)**.

---

## 2. Pre-Event Preparation & Environment Checklist (Completed)
1. **Local Tools Installed & Verified:**
   * **Node.js (v24 LTS)**, **Git**, **Google Antigravity**, and **Google Cloud CLI (`gcloud`)**.
   * `gcloud auth login` and `gcloud config set project YOUR_EXACT_PROJECT_ID` configured.
   * For local Firestore ADC authentication (optional): `gcloud auth application-default login` and `GOOGLE_CLOUD_PROJECT=your-exact-project-id` in `.env`.
   * *Windows / Network Tip:* Use `npm.cmd` / `npx.cmd` in PowerShell (execution policy blocks `.ps1` shims). If a custom `.npmrc` registry hits `ECONNRESET`, run `npm.cmd ci --registry=https://registry.npmjs.org --no-audit`.
2. **Google AI Studio (`aistudio.google.com`):**
   * `GEMINI_API_KEY` generated and Structured Output JSON schema verified (note: `gemini-2.5-flash` returned `404` for new keys; use `process.env.GEMINI_MODEL ?? "gemini-3.5-flash-lite"`).
3. **Google Cloud Console (`console.cloud.google.com/apis/dashboard`):**
   * **Gmail API** enabled.
   * **Google Auth Platform (OAuth Consent Screen)** set to **External (Testing mode)** with `https://www.googleapis.com/auth/gmail.readonly` scope and both main + demo Gmail (`credit.demo.pune@gmail.com`) listed under **Test users**.
   * **Web application OAuth Client ID** created with `http://localhost:3000/api/auth/callback/google` in Authorized Redirect URIs.
4. **Reference & Test Kit Ready in Clean Repo:**
   * `.env` (`GEMINI_API_KEY`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`)
   * `handoff.md` & `plan.md`
   * `mock_emails.json` (15 realistic Indian bank alerts across Q1: Apr–Jun 2026)
   * `sample_bank_statement.pdf` (1-month statement: Nov 2026)
   * `hdfc_q1_statement_with_overlap.pdf` (3-month statement: Apr–Jun 2026 with deliberate overlap against `mock_emails.json`)
   * `annual_bank_statement_fy26_27.pdf` (full 12-month FY 2026-27 statement with 47 transactions)

### Quick Recovery: Fresh Gemini API Key & Google Cloud OAuth Setup (If Asked to Recreate)
* **Create a New Gemini API Key (Google AI Studio):**
  * Go to `https://aistudio.google.com/apikey` and sign in with your Google account.
  * Click **Create API key** → select an existing Google Cloud project (or create a new one) → copy the key into `.env` as `GEMINI_API_KEY=...`.
  * Set `GEMINI_MODEL=gemini-3.5-flash-lite` in `.env` (fallback if `gemini-2.5-flash` returns HTTP `404` on a new key).
  * *Structured JSON note:* You do **not** configure the JSON schema inside AI Studio or the API key — the app sends `responseSchema` dynamically on every API call from `lib/gemini-parser.ts` (backed by `PERSONAL_CATEGORIES` & `ITR_TAGS` in `lib/types.ts`).
* **Create/Select Google Cloud Project & Enable Gmail API:**
  * Go to `https://console.cloud.google.com` → Project Picker → **New Project** (e.g., `credit-mvp`) → select it.
  * Run `gcloud config set project YOUR_EXACT_PROJECT_ID` (and `gcloud auth application-default login` only if using Firestore).
  * Open **APIs & Services → Library** → search **Gmail API** → click **Enable**.
* **Configure OAuth Consent Screen (Google Auth Platform):**
  * Go to **Google Auth Platform → Overview → Get Started** (or **APIs & Services → OAuth consent screen**).
  * Enter App name (`CredIT`), pick your support email, choose Audience **External**, add developer contact email, and finish.
  * Open **Data Access → Add or remove scopes** → add `https://www.googleapis.com/auth/gmail.readonly` → **Update → Save**.
  * Open **Audience → Test users → Add users** → add your main Gmail and demo Gmail (`credit.demo.pune@gmail.com`) while in **Testing** mode.
* **Create Web OAuth Client ID & Wire `.env`:**
  * Go to **Clients → Create Client** (or **Credentials → Create Credentials → OAuth client ID**).
  * Select **Web application** and name it (e.g., `CredIT Web`).
  * Under **Authorized redirect URIs**, add `http://localhost:3000/api/auth/callback/google` *(add `https://YOUR_CLOUD_RUN_URL/api/auth/callback/google` after deploying)*.
  * Click **Create**, then copy **Client ID** and **Client Secret** into `.env` as `GOOGLE_CLIENT_ID=...` and `GOOGLE_CLIENT_SECRET=...`.
  * Generate `NEXTAUTH_SECRET` locally (e.g., `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`) and add `NEXTAUTH_SECRET=...` and `NEXTAUTH_URL=http://localhost:3000` to `.env`.

---

## 3. Verified Antigravity Build Prompts (Run Sequentially in Clean Repo)

### Prompt 1: Project Init, Hardened Gemini Parser (`/api/parse` & `/api/parse-pdf`) + Deploy Safeguards
> *"Read `handoff.md` and `mock_emails.json`. Initialize a Next.js (App Router, TypeScript, Tailwind CSS) project in this repository while preserving existing `.env`, markdown docs, JSON, and PDF test files. Set up the core AI parsing layer and deployment safeguards:*
> *1. **Deployment & Secret Safeguards:** Ensure `.gitignore`, `.dockerignore`, and `.gcloudignore` exist at the project root and exclude `.env*`, `node_modules/`, `.next/`, `out/`, and `build/` so secrets are never uploaded during `gcloud run deploy --source .`. Also create a clean `Dockerfile` using `node:24-slim` (`npm ci`, `npm run build`, `ENV NODE_ENV=production PORT=8080`, `EXPOSE 8080`, `CMD ["npm", "start"]` — do not set `output: 'standalone'` unless `CMD` runs `.next/standalone/server.js`). In `app/globals.css`, use local system font stacks instead of `next/font/google` so offline/container builds never fail.*
> *2. **Gemini Fallback & Safe JSON Parsing (`lib/gemini-parser.ts`):** Use `@google/genai` with a server-side `generateWithFallback(params)` helper trying models in exact priority order: `gemini-3.5-flash-lite` (primary) -> `gemini-3.6-flash` (secondary) -> `gemini-3.1-flash-lite` (tertiary), allowing `process.env.GEMINI_MODEL` as the initial override. Pass `maxOutputTokens: 8192` alongside `responseMimeType: 'application/json'` and `responseSchema`. On HTTP `429`, `500`, `503`, or `504` transient errors, log `[Gemini Fallback] <model> failed with <status>, switching to <next_model>...`, wait 800ms, and retry on the next model. Wrap `JSON.parse(response.text)` in `try/catch` (returning a clean `502` JSON error if truncated/malformed) and run `sanitizeParsedTransactions` on **both** `/api/parse` and `/api/parse-pdf` outputs (enforcing valid calendar `YYYY-MM-DD`, non-empty merchant, finite `amount > 0`, valid `DEBIT`/`CREDIT`, valid `PERSONAL_CATEGORIES` & `ITR_TAGS`, and optional trimmed `ref_no` and `reasoning`).*
> *3. **Email/Alert Batch Endpoint (`/api/parse`):** Accept `{ transactionsText: string[] }` (do not hardcode `mock_emails.json` inside `/api/parse`). Enforce payload caps (`<= 50` items, truncating each item to `8,000` chars; return `413` if `> 50` items) to prevent quota abuse. Batch all items into a **single** Gemini API request using `TRANSACTION_SCHEMA` from `handoff.md`. Instruct Gemini to: (a) **ignore** OTPs, login/security alerts, credit-card bill due reminders, balance inquiries, and failed/declined transactions (returning `[]` if none are valid completed transactions); (b) normalize `merchant` names by stripping honorifics (`Mr.`, `Mrs.`, `M/s`, `Dr.`) and banking rail prefixes (`UPI-`, `NEFT-`, `IMPS-`, `ACH-`), and always name bank savings interest credits `'Savings Bank Interest'`; (c) extract `ref_no` (UPI Ref / UTR / Reference No.) whenever present; and (d) follow strict Indian ITR tagging rules (`80C` only for PPF/EPF/ELSS/LIC/NSC/tax-saver FD/NPS; `80D` only for health insurance or preventive health checkups, not routine pharmacy meds unless labeled checkup; `HRA` for house rent; `Business_Expense` for cloud/SaaS/work tools; `Dividend_Interest` for bank interest & dividends; `Salary_Income` category strictly for employer salary credits, while freelance/consulting invoices use `personal_category: 'Other'`).*
> *4. **PDF Statement Endpoint (`/api/parse-pdf`):** Accept `multipart/form-data` (`file` or `pdf`, max 20 MB), pass as inline base64 (`application/pdf`) via the same fallback helper and domain tagging/normalization rules, and return structured `ParsedTransaction[]`."*

### Prompt 2: Secure Google OAuth (Auto-Refresh, Server-Only Token) & Live Gmail Sync (`/api/gmail-sync`)
> *"Add Google OAuth login using `next-auth@4` (pin v4, not v5/Auth.js) with `GOOGLE_CLIENT_ID` (fallback `CLOUD_CLIENT_ID`), `GOOGLE_CLIENT_SECRET` (fallback `CLOUD_CLIENT_SECRET`), and `NEXTAUTH_SECRET` from `.env`:*
> *1. **Secure OAuth & Token Refresh (`lib/auth.ts`):** Configure GoogleProvider with `scope: 'openid email profile https://www.googleapis.com/auth/gmail.readonly'`, `access_type: 'offline'`, and `prompt: 'consent'`. Store `accessToken`, `refreshToken`, and `expiresAt` inside the server-side NextAuth `JWT` (`callbacks.jwt`). In `callbacks.jwt`, if `token.expiresAt && Date.now() >= (token.expiresAt - 60) * 1000 && token.refreshToken`, automatically refresh the expired access token via `https://oauth2.googleapis.com/token` (`grant_type: 'refresh_token'`). Do **not** expose raw `accessToken` or `refreshToken` to the browser `session` object (`callbacks.session` should only pass safe user info and an optional `error: 'RefreshAccessTokenError'` flag).*
> *2. **Gmail Inbox Sync (`/api/gmail-sync`):** In `POST(request: NextRequest)`, read the encrypted server-side JWT via `getToken({ req: request, secret: process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET })` from `next-auth/jwt` (returning `401` if missing). Initialize `new google.auth.OAuth2(clientId, clientSecret)` with `{ access_token, refresh_token, expiry_date }` so `googleapis` also handles token refresh seamlessly. Call `gmail.users.messages.list` with `userId: 'me'`, `q: 'subject:(Alert OR Transaction OR Debited OR Credited OR UPI OR Spent OR Statement)'`, **`includeSpamTrash: true`** (mandatory so test bank alerts in Spam are retrieved), and `maxResults: 25`. Extract `From`, `Date`, `Subject`, and plain-text (or stripped HTML) bodies, return `{ transactionsText }` to the frontend, and have the frontend automatically forward `{ transactionsText }` to `/api/parse`."*

* **Verified OAuth & Gmail Tips:**
  * Tick the **"View your email messages and settings"** checkbox on the Google consent screen during login to prevent `"Request had insufficient authentication scopes"`.
  * `includeSpamTrash: true` ensures seeded or forwarded demo alerts in Spam are never missed.

### Prompt 3: Smart Overlap Deduplication, Stable IDs & User-Scoped `localStorage` Persistence
> *"Create `lib/transactions.ts` and wire smart merge, deduplication, and `localStorage` persistence in `app/page.tsx`:*
> *1. **Canonical Merchant & Smart `ref_no` Deduplication (`lib/transactions.ts`):** Create `normalizeMerchantKey(merchant)` that lowercases, strips standalone honorifics and banking prefixes (`mr`, `mrs`, `ms`, `dr`, `shri`, `m/s`, `upi`, `neft`, `imps`, `rtgs`, `ach`, `ecs`, `pos`, `billpay`, `intpd`, `int`, `cr`, `dr`), removes non-alphanumerics, and takes the first 6 chars (so `'Mr. Rajesh Kulkarni'` and `'NEFT DR-MR RAJESH KULKARNI'` produce the exact same key `'rajesh'`). Compute base fingerprint `date|amount.toFixed(2)|type|normalizeMerchantKey(merchant)`. In `mergeAndDedupeTransactions(existing, incoming)`, treat two transactions with the same base fingerprint as duplicates **unless** both have non-empty `ref_no` values that differ after alphanumeric normalization (preserving legitimate same-day repeat rides/orders with distinct UPI/UTR references while still deduplicating Email-vs-PDF overlaps where only one source has `ref_no`). Ensure every stored `ParsedTransaction` gets a stable `id: string` and sort newest-first (`sortTransactionsNewestFirst`).*
> *2. **Shared Import Mode & Persistence (`app/page.tsx`):** Add a `'Merge' | 'New History'` import mode toggle (locked to `'New History'` when no transactions exist, defaulting to `'Merge'` once transactions exist) that applies consistently across Gmail Sync, Demo Alerts (`mock_emails.json`), and PDF uploads, displaying a dismissible status banner (`'Added X new transactions, skipped Y duplicates'`). Persist transactions in `localStorage` under `credit_tx_${session?.user?.email || 'guest'}` (wait until NextAuth `status !== 'loading'` before hydrating inside `useEffect`). Add a `'Clear All Data'` header button, and ensure clicking `'Sign Out'` clears transient UI state cleanly before signing out."*

### Prompt 4: Strict PDF Validation, Garbage Detection & Redesigned Dropzone
> *"Harden PDF upload validation on both client and server, and polish the Bank Statement PDF dropzone:*
> *1. **Strict PDF Validation:** On both the client (`validatePdfFile` before upload) and server (`/api/parse-pdf`), enforce `.pdf` extension, allowed MIME type (`application/pdf` or `application/x-pdf`), size (`>= 64 B` and `<= 20 MB`), and `%PDF-` magic header bytes in the first 1024 bytes so renamed images or non-PDF files are rejected immediately.*
> *2. **Statement vs. Garbage PDF Detection:** In `lib/gemini-parser.ts`, wrap `/api/parse-pdf` output in `PDF_STATEMENT_SCHEMA` (`{ is_bank_statement: boolean, rejection_reason?: string, transactions: ParsedTransaction[] }`) instructing Gemini to reject resumes, articles, blank pages, or unreadable/encrypted PDFs (mentioning if the PDF appears password-protected/unreadable in `rejection_reason`). Sanitize extracted rows via `sanitizeParsedTransactions` and return HTTP `422` with `{ error: rejection_reason }` when `is_bank_statement` is false or zero valid transactions remain, while returning `ParsedTransaction[]` on `200 OK`.*
> *3. **Redesigned PDF Dropzone Card:** Render a styled drag-and-drop + click-to-browse PDF card (`Choose PDF`) paired with the `'Merge' | 'New History'` segmented toggle."*

### Prompt 5: Dual-Tab Dashboard, Accurate FY 25-26/26-27 Tax Engine (Sec. 87A + Smart Annualize) & Formula-Safe CSV
> *"Build a two-tab financial dashboard from the parsed transactions (with a collapsible `'Raw JSON'` / `'Hide JSON'` toggle at the bottom):*
> *1. **Tab 1 — Expense Sheet (`components/ExpenseSheetTab.tsx`):** Render 3 INR KPI cards (`Total Income`, `Total Expenses`, `Net Savings`), a `Period` dropdown (`All Months` + derived `YYYY-MM` months), a `Spending by Category` breakdown across all 8 categories (`Food`, `Travel`, `Entertainment`, `Lifestyle`, `Bills`, `Investment_Tax`, `Salary_Income`, `Other`) with totals, percentage shares, and progress bars, and a filterable transaction list (search + category + type). Each row's `personal_category` and `itr_tag` must be interactive inline `<select>` dropdowns keyed by `tx.id`, plus a compact **Delete** button (`onDeleteTransaction(tx.id)`) on each row so misparsed or unwanted items can be removed in one click. Edits and deletions must immediately update React state, persist to `localStorage`, and recalculate KPIs, charts, CSV export, and the ITR engine in real time.*
> *2. **Tab 2 — Deterministic ITR & Tax Regime Engine (`utils/taxCalculator.ts` & `components/ItrSummaryTab.tsx`):** Never use an LLM for tax math. Add a Financial Year selector (`All Loaded` or derived Indian FYs like `FY 2026-27` = `2026-04-01`..`2027-03-31`, defaulting to the latest FY when multiple FYs exist). Implement accurate Indian tax rules:*
>    - **Income & Overview Reconciliation:** Separate `CREDIT` rows into `salaryIncome` (`personal_category === 'Salary_Income'`), `dividendInterestIncome` (`itr_tag === 'Dividend_Interest'`), and `otherCreditIncome` (freelance/consulting & other credits), and display **all three** alongside `Business Exp.`, `80C`, `80D`, and `HRA` in the overview grid so top-level cards visibly reconcile to `Gross Receipts` (`max(0, grossIncome - businessExpenses)`).*
>    - **Smart Annualize (`12 / activeMonths`):** Count distinct `YYYY-MM` months (`activeMonths`) in the filtered dataset. When the Annualize toggle is ON and `activeMonths` is between `1` and `11`, scale income and raw deductions by `12 / activeMonths` (e.g., `×12` for 1-month data, `×4` for 3-month Q1 data) before applying annual statutory caps; when `activeMonths >= 12`, lock the multiplier to `×1` and label the switch `'Full Year (12m)'` so annual statements are never multiplied by 12.*
>    - **Statutory Deduction Caps:** Cap Standard Deduction at `min(salaryIncome, 75_000)` in New Regime and `min(salaryIncome, 50_000)` in Old Regime (so non-salaried income does not falsely claim Sec 16 standard deduction). Under Old Regime, cap `80C` at `₹1,50,000`, `80D` at `₹25,000`, and `HRA` at `salaryIncome > 0 ? min(rawHRA, Math.round(salaryIncome * 0.5)) : Math.min(rawHRA, 60_000)` (Sec 10(13A) / 80GG sanity cap).*
>    - **Slabs, Sec. 87A Rebate, Marginal Relief & 4% Cess:**
>      - **New Regime (FY 2025-26 / 2026-27):** Slabs `0–4L (0%)`, `4–8L (5%)`, `8–12L (10%)`, `12–16L (15%)`, `16–20L (20%)`, `20–24L (25%)`, `>24L (30%)`. Apply **Section 87A rebate**: if `taxableIncome <= 1_200_000`, `slabTax = 0` (saving up to `₹60,000`); if `taxableIncome > 1_200_000`, apply marginal relief `slabTax = Math.min(rawSlabTax, taxableIncome - 1_200_000)`. Add `4%` Health & Education Cess.*
>      - **Old Regime:** Slabs `0–2.5L (0%)`, `2.5–5L (5%)`, `5–10L (20%)`, `>10L (30%)`. Apply **Section 87A rebate**: if `taxableIncome <= 500_000`, `slabTax = 0` (saving up to `₹12,500`). Add `4%` Cess. Display `Sec. 87A Rebate` on the Regime Cards whenever `rebate87A > 0`.*
>    - **Formula-Safe CSV Export:** Render `'Export CSV'` generating a UTF-8 BOM CA-ready `.csv` where `escapeCsvCell` prefixes any string starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with a leading single quote (`'`) to prevent spreadsheet formula injection, plus the informational tax disclaimer footer."*

### Prompt 6: Pure Tailwind + Lightweight SVG Data Visualizations (Zero Chart Dependencies)
> *"Add clean visualizations using only pure Tailwind CSS and lightweight inline SVG (no external chart libraries):*
> *1. **Tab 1 (`ExpenseSheetTab.tsx`):** Add a `SpendingVisualization` panel featuring an SVG donut chart (`strokeDasharray` / `strokeDashoffset`) with interactive hover/focus slice highlighting and a center readout (total debits or active category amount + `%`), paired with a proportional horizontal stacked distribution bar and interactive category legend.*
> *2. **Tab 2 (`ItrSummaryTab.tsx`):** Add a `PayableTaxComparisonChart` panel above the regime cards with a 2-column desktop layout: on the left, side-by-side SVG stacked vertical bars comparing `New Regime` vs. `Old Regime` payable tax (`Slab Tax` stacked with `4% Cess`), dashed Y-axis scale gridlines, effective tax rates, and a `'Lowest Tax'` badge; on the right, a `'Taxable Income vs. Deductions'` horizontal split-bar panel showing why one regime saves more."*

### Prompt 7: Production Metadata, High-Contrast Dark Mode, Mobile/Tablet & 10-Row Pagination
> *"Polish the UI theme, metadata, responsiveness, and table pagination:*
> *1. **Production Metadata (`app/layout.tsx`):** Set page `title` to `'CredIT — Zero-Effort Expense Tracker & ITR Regime Optimizer'` and `description` to `'Auto-categorize Indian bank alerts and statement PDFs with Gemini AI and compare Old vs. New Tax Regimes.'` (remove any 'Dry Run' placeholder text).*
> *2. **Light/Dark Theme & High-Contrast Dark Mode:** Configure Tailwind v4 class-based dark mode (`@custom-variant dark (&:where(.dark, .dark *));`) in `globals.css` with a deep midnight-slate dark canvas (`#090d16`), `#f1f5f9` foreground, an SSR-safe head init script in `layout.tsx` (`credit-theme` in `localStorage` + `prefers-color-scheme` fallback), and a `ThemeToggle` component (`useSyncExternalStore`) in the header. Use crisp `dark:border-zinc-700/90` card borders, elevated `dark:bg-zinc-800/55` nested panels, `dark:text-zinc-300` secondary labels, and explicit high-contrast disabled button styles.*
> *3. **Concise UX, Mobile Cards & 10-Row Pagination:** Keep buttons/tabs concise (`Connect Google`, `Sync Bank Emails`, `Try Demo Alerts`, `Expense Sheet`, `ITR & Tax Regime`, `Export CSV`, `Raw JSON`, `Clear All Data`), show a 3-step (`1. Import` → `2. Analyze` → `3. Optimize`) overview card when empty, provide a dedicated mobile card list (`md:hidden`) alongside the desktop table (`hidden md:block`)—both supporting inline category/ITR `<select>` edits and row deletion—and paginate at **10 items per page** (`Prev`, numbered pages with ellipsis, `Next`, `'Showing X–Y of Z'`) while running filters across the full dataset and resetting to page 1 on filter change."*

### Prompt 8: Optional Cloud Firestore Persistence Upgrade (ONLY If Ahead of Schedule Before 2:45 PM & Billing Active)
* **Decision Rule on Event Day:**
  * **No Billing Account / Past 2:45 PM:** **Skip Prompt 8.** Prompts 1–7 already persist deduplicated transactions per logged-in user in `localStorage` (`credit_tx_${session?.user?.email || 'guest'}`), which survives refreshes cleanly for your live Cloud Run demo with zero Firestore IAM risk.
  * **If Ahead of Schedule & Cloud Credits Active:** Follow the GCP Console setup below first, then run the Antigravity Prompt.

* **Step-by-Step Google Cloud Platform / Console Configuration Guide:**
  1. **Activate Billing with Event Credits:**
     * Open **Google Cloud Console → Billing** (`console.cloud.google.com/billing`), redeem the event credits code, and link that billing account to your project (`YOUR_EXACT_PROJECT_ID`).
  2. **Enable the Firestore API:**
     * Go to **APIs & Services → Library** → search **Cloud Firestore API** → click **Enable** (or via CLI: `gcloud services enable firestore.googleapis.com`).
  3. **Create the Firestore Database:**
     * Go to **Firestore** in the left navigation → click **Create Database**.
     * Choose **Native Mode** *(not Datastore Mode)* in **`asia-south1 (Mumbai)`** and **Production mode**.
  4. **Configure Local Authentication & `.env`:**
     * Add `GOOGLE_CLOUD_PROJECT=your-exact-project-id` to `.env` and run `gcloud auth application-default login`.
  5. **Verify Cloud Run Service Account Permissions (Before Deploy):**
     * In **IAM & Admin → IAM**, verify `PROJECT_NUMBER-compute@developer.gserviceaccount.com` has **`Cloud Datastore User`** (`roles/datastore.user`), and pass `GOOGLE_CLOUD_PROJECT` in Cloud Run env vars.

* **Antigravity Prompt (Run Only After Steps 1–4 Above):**
> *"Integrate Google Cloud Firestore using `@google-cloud/firestore` to persist user transactions across sessions and devices, while keeping `localStorage` as a fast local cache and guest fallback:*
> *1. Install `@google-cloud/firestore` and create `lib/firestore.ts` initializing `new Firestore({ projectId: process.env.GOOGLE_CLOUD_PROJECT })`.*
> *2. Create `/api/transactions` authenticating via `getToken` (`401` if unauthenticated) supporting `GET` (fetches `users/{userEmail}/transactions` sorted newest-first), `POST` (upserts `{ transactions: ParsedTransaction[] }` in batches of `<= 400` using sanitized `tx.id` without `/` as doc ID), and `DELETE` (deletes a single `?id=...` doc on row delete or clears all docs in `users/{userEmail}/transactions` on Clear All Data).*
> *3. Update the frontend to hydrate from `GET /api/transactions` on login, sync merges/inline edits via `POST /api/transactions`, and sync row/full deletes via `DELETE /api/transactions`."*

---

## 4. Event-Day Execution Schedule (Afternoon Sprint Timeline — Dec 19, 2026)

| Time | Phase | Exact Action Items |
| :--- | :--- | :--- |
| **12:30 – 12:45** | **Clean Repo Prep** | Copy updated `plan.md`, `handoff.md`, `.env`, `mock_emails.json`, and the 3 sample PDFs into clean `credit-mvp` folder (`git init`). Open in **Google Antigravity**. |
| **12:45 – 02:00** | **Ingestion, Auth, Merge & PDF (Prompts 1–4)** | Run Prompts 1–4 sequentially: Next.js + `Dockerfile`/ignore files + hardened Gemini parser, secure auto-refreshing OAuth + Gmail sync (`includeSpamTrash: true`), smart overlap deduplication, and PDF validation/dropzone. |
| **02:00 – 03:00** | **Dashboard, Tax Engine, Charts & UX (Prompts 5–7)** | Run Prompts 5–7: Expense Sheet (inline edits + row delete + 10-row pagination), ITR Tax Engine (Sec. 87A + Smart Annualize + FY filter + safe CSV), SVG charts, Light/Dark theme, and production metadata. |
| **03:00 – 03:30** | **Local Verification** | Run `npm.cmd run lint` and `npm.cmd run build`. Test: (1) `Try Demo Alerts` (`3m -> ×4`) + merge `hdfc_q1_statement_with_overlap.pdf` (verify rent & interest dedupe cleanly!), (2) `New History` with `annual_bank_statement_fy26_27.pdf` (`12m -> ×1`), (3) garbage PDF `422` rejection, (4) live Gmail sync. *(Skip Prompt 8 unless already done before 2:45 PM.)* |
| **03:30 – 04:20** | **Deploy to Cloud Run** | Follow **Section 5** below (enable Cloud Run APIs, deploy with `--source .`, set env vars, update OAuth Authorized Redirect URIs + `NEXTAUTH_URL`). |
| **04:20 – 05:00** | **Incognito Smoke Test & Pitch Rehearsal** | Test live Cloud Run URL in Incognito with demo Gmail. Rehearse 2-minute live walkthrough highlighting dual-tagging, overlap deduplication, Sec. 87A regime comparison, and CA CSV export. |

---

## 5. Step-by-Step Google Cloud Run Deployment Guide (PowerShell-Friendly)

Use this runbook once Google Cloud billing / event credits are linked.

1. **Redeem Event Credits & Link Billing Account**
   * Open **Google Cloud Console → Billing** (`https://console.cloud.google.com/billing`), redeem the hackathon credit coupon, and link that billing account to `YOUR_EXACT_PROJECT_ID`.

2. **Point `gcloud` to the Right Project & Enable Required APIs**
   * Run in PowerShell (single-line commands):
     ```powershell
     gcloud auth login
     gcloud config set project YOUR_EXACT_PROJECT_ID
     gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com gmail.googleapis.com
     ```

3. **Pre-Flight Check Before Deploying**
   * Confirm `npm.cmd run build` passes locally with zero errors.
   * Confirm `.gitignore`, `.dockerignore`, and `.gcloudignore` exist in your project root and ignore `.env*`, `node_modules/`, and `.next/` (never bake `.env` into the image — pass secrets via Cloud Run env vars in Step 5).
   * Confirm `Dockerfile` (`node:24-slim`) is present in the project root so Cloud Build uses Node 24 reliably for Next.js 16.

4. **First Deploy to Cloud Run (`asia-south1`, Mumbai)**
   * From inside your project root (`credit-mvp`):
     ```powershell
     gcloud run deploy credit-mvp --source . --region asia-south1 --allow-unauthenticated
     ```
   * When prompted to create an Artifact Registry repository (`cloud-run-source-deploy`), type `y` and press Enter.
   * Copy the live **`Service URL`**: `https://credit-mvp-xxxxxxxxxx-el.a.run.app` (no trailing slash).

5. **Set Production Environment Variables on Cloud Run**
   * Either paste them in **Cloud Run Console → `credit-mvp` → Edit & Deploy New Revision → Variables & Secrets**, or run (replace values with your real ones — **never** include spaces around commas):
     ```powershell
     gcloud run services update credit-mvp --region asia-south1 --update-env-vars "GEMINI_API_KEY=YOUR_KEY,GEMINI_MODEL=gemini-3.5-flash-lite,GOOGLE_CLIENT_ID=YOUR_CLIENT_ID,GOOGLE_CLIENT_SECRET=YOUR_CLIENT_SECRET,NEXTAUTH_SECRET=YOUR_NEXTAUTH_SECRET,NEXTAUTH_URL=https://YOUR_CLOUD_RUN_URL"
     ```
   * *(If Prompt 8 Firestore is enabled, also append `,GOOGLE_CLOUD_PROJECT=YOUR_EXACT_PROJECT_ID`.)*
   * **Important:** `NEXTAUTH_URL` **must** match the exact `https://...run.app` URL — otherwise Google OAuth redirects back to `localhost:3000`.

6. **Add the Live Callback URL in Google OAuth Console**
   * Open **Google Cloud Console → Google Auth Platform → Clients** (or **APIs & Services → Credentials**) → click your Web OAuth Client.
   * Under **Authorized redirect URIs**, add:
     `https://YOUR_CLOUD_RUN_URL/api/auth/callback/google`
   * Click **Save** *(wait ~30–60 seconds for Google OAuth propagation)*, and confirm your demo Gmail is listed under **Audience → Test users**.

7. **Live Smoke Test (Incognito Window)**
   * Open `https://YOUR_CLOUD_RUN_URL` in **Incognito**.
   * Verify browser tab title reads **CredIT — Zero-Effort Expense Tracker & ITR Regime Optimizer**.
   * Verify **Try Demo Alerts** loads 15 Q1 alerts (`×4` smart annualize) and merging `hdfc_q1_statement_with_overlap.pdf` skips overlapping rent/interest/UPI transactions cleanly.
   * Verify **New History** with `annual_bank_statement_fy26_27.pdf` locks Annualize at `Full Year (12m)` (`×1`), displays accurate New vs. Old Regime tax with Sec. 87A support, and rejects a non-statement PDF (`422`).
   * Verify **Connect Google → Sync Bank Emails** (tick *"View your email messages and settings"* on consent screen) and **Export CSV**.

8. **Quick Troubleshooting Command (If Anything Fails on Cloud Run)**
   ```powershell
   gcloud run services logs read credit-mvp --region asia-south1 --limit 50
   ```
   * **OAuth `redirect_uri_mismatch`:** Double-check exact `https://` URL, no trailing slash, and matching `NEXTAUTH_URL`.
   * **HTTP `429` / `503` from Gemini:** Check logs for `[Gemini Fallback] ... switching to ...` confirming the 3-model fallback kicked in.
   * **Stage backup:** If OAuth has a surprise hiccup during pitching, **Try Demo Alerts** + **PDF upload** + **ITR & Tax Regime** + **Export CSV** run live on Cloud Run with zero OAuth needed.
