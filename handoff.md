# Project Handoff: CredIT — Zero-Effort Expense Tracker & ITR Regime Optimizer

## 1. Event Context & Constraints
* **Event:** Gemini 4 — Idea Sprints: Road to MVP (GDG Pune & GDG Cloud Pune)
* **Date & Venue:** Saturday, December 19, 2026 | 9:00 AM – 5:00 PM IST | Coditas, Nyati Tech Park, Wadgaon Sheri, Pune.
* **Track:** Finance
* **Builder Profile:** Web developer (React/Next.js/Node.js background).
* **Hackathon Rules & MVP Strategy:**
  * Must be a **live, working prototype** deployed on **Google Cloud Run** (static slides/mockups are disqualified).
  * Core AI logic, dashboard UI, persistence, and deployment must be built during the sprint hours in a fresh Git repository.
  * Include a clear UI disclaimer: *"Informational tool for expense tracking and tax regime comparison; not certified financial or tax advice."*

---

## 2. Verified Technical Architecture & Guardrails
All patterns below have been verified on **Node v24 + Next.js 16 + Tailwind CSS v4 + `@google/genai` + `next-auth@4`**:

1. **Dynamic Gemini JSON Parser (`/api/parse`) & Fallback Chain (`lib/gemini-parser.ts`):**
   * Accepts `{ transactionsText: string[] }` (capped at `<= 50` items, `<= 8,000` chars per item; returns `413` if exceeded) and batches all items into a **single** `@google/genai` request using strict Structured Outputs (`TRANSACTION_SCHEMA`, `maxOutputTokens: 8192`).
   * **3-Model Fallback:** Tries `process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"` -> `"gemini-3.6-flash"` -> `"gemini-3.1-flash-lite"` on HTTP `429`, `500`, `503`, or `504` with an 800ms backoff (`gemini-2.5-flash` returns `404` on new keys — do not use).
   * **Sanitization & Non-Transaction Filtering:** Both `/api/parse` and `/api/parse-pdf` wrap `JSON.parse` safely (`502` on malformed output) and pass results through `sanitizeParsedTransactions` (valid calendar `YYYY-MM-DD`, non-empty `merchant`, finite `amount > 0`, valid enums). Prompts explicitly ignore OTPs, security/login alerts, unpaid bill reminders, and failed/declined alerts.
   * **Canonical Merchant & ITR Tagging Rules:** Strip titles (`Mr.`, `Mrs.`, `M/s`, `Dr.`) and rail prefixes (`UPI-`, `NEFT-`, `IMPS-`, `ACH-`) from `merchant`, and normalize bank savings interest credits to `"Savings Bank Interest"`. Tag `80C` strictly for PPF/EPF/ELSS/LIC/NSC/tax-saver FD/NPS; `80D` strictly for health insurance or preventive health checkups (not routine pharmacy orders unless labeled checkup); `HRA` for house rent; `Business_Expense` for cloud/SaaS/work tools; `Dividend_Interest` for bank interest & dividends; `Salary_Income` strictly for employer salary credits (freelance/consulting client invoices use `personal_category: "Other"`).
   * `mock_emails.json` is kept strictly as an explicit client demo button (`Try Demo Alerts`), never hardcoded inside `/api/parse`.

2. **Secure Google OAuth + Live Gmail API Sync (`/api/gmail-sync`):**
   * Uses `next-auth@4` (pin v4) with `GOOGLE_CLIENT_ID ?? CLOUD_CLIENT_ID`, `GOOGLE_CLIENT_SECRET ?? CLOUD_CLIENT_SECRET`, and `NEXTAUTH_SECRET`.
   * Sets `scope: 'openid email profile https://www.googleapis.com/auth/gmail.readonly'`, `access_type: 'offline'`, and `prompt: 'consent'`.
   * **Auto-Refresh & Server-Only Token Security:** Stores `accessToken`, `refreshToken`, and `expiresAt` in the encrypted server-side NextAuth `JWT`, refreshing expired tokens automatically via `https://oauth2.googleapis.com/token` in `callbacks.jwt` and passing credentials to `new google.auth.OAuth2(clientId, clientSecret)` via `getToken({ req })` in `/api/gmail-sync` — **never** exposing raw OAuth tokens on the browser `session` object.
   * **Gmail Query:** Uses `q: 'subject:(Alert OR Transaction OR Debited OR Credited OR UPI OR Spent OR Statement)'`, **`includeSpamTrash: true`** (mandatory so seeded/test bank alerts in Spam are retrieved), and `maxResults: 25`.

3. **Bank Statement PDF Upload & Validation (`/api/parse-pdf`):**
   * **Strict PDF File Validation:** Both client (`validatePdfFile`) and server (`/api/parse-pdf`) enforce `.pdf` extension, allowed MIME type (`application/pdf` / `application/x-pdf`), size (`64 B`–`20 MB`), and `%PDF-` magic header bytes in the first 1024 bytes.
   * **Statement vs. Garbage PDF Detection:** Uses `PDF_STATEMENT_SCHEMA` (`{ is_bank_statement, rejection_reason, transactions }`) + `sanitizeParsedTransactions` to reject resumes, articles, blank pages, or encrypted/unreadable PDFs with HTTP `422`, returning `ParsedTransaction[]` on `200 OK`.

4. **Smart Overlap Deduplication & Stable IDs (`lib/transactions.ts`):**
   * **Canonical Base Fingerprint:** `date|amount.toFixed(2)|type|normalizeMerchantKey(merchant)` where `normalizeMerchantKey` lowercases, removes standalone titles/banking prefixes (`mr`, `mrs`, `ms`, `dr`, `shri`, `m/s`, `upi`, `neft`, `imps`, `rtgs`, `ach`, `ecs`, `pos`, `billpay`, `intpd`, `int`, `cr`, `dr`), strips non-alphanumerics, and slices the first 6 characters (ensuring `"Mr. Rajesh Kulkarni"` from Gmail and `"NEFT DR-MR RAJESH KULKARNI"` from PDF match identically).
   * **Smart `ref_no` Disambiguation:** Matching base fingerprints are deduplicated **unless** both transactions carry non-empty `ref_no` strings that differ after alphanumeric normalization (preserving genuine same-day repeat rides/orders with distinct UPI/UTR references while still deduplicating Email-vs-PDF overlaps where only one source has `ref_no`).
   * Assigns every stored transaction a stable `id: string`, supports a shared `'Merge' | 'New History'` import mode across Demo, Gmail, and PDF imports, and includes a **`Clear All Data`** header button.

5. **Two-Tier Persistence & Deployment Safeguards:**
   * **Tier 1 — Baseline (`localStorage`, Zero Billing Required):** User-scoped `localStorage` (`credit_tx_${session?.user?.email || "guest"}`) hydrated safely after NextAuth `status !== "loading"`.
   * **Tier 2 — Optional Firestore Upgrade (Only If Ahead of Schedule & Billing Active):** Server-side `@google-cloud/firestore` (`/api/transactions` under `users/{userEmail}/transactions/{docId}`).
   * **Cloud Run & Next.js 16 Safeguards:** Include `.gitignore`, `.dockerignore`, and `.gcloudignore` at the project root (excluding `.env*`, `node_modules/`, `.next/`, `out/`, `build/`) plus a `node:24-slim` `Dockerfile` (`PORT=8080`, `CMD ["npm", "start"]`). Keep local system font stacks in `app/globals.css` (no `next/font/google`) and avoid `export const dynamic = "force-dynamic"` if `cacheComponents: true` is enabled in `next.config.ts`.

---

## 3. Core Product Architecture & Feature Scope
**CredIT** performs single-pass **dual-tagging** on every transaction to power a responsive Light/Dark dashboard (`#090d16` midnight-slate dark theme, `ThemeToggle`, production title `"CredIT — Zero-Effort Expense Tracker & ITR Regime Optimizer"`, 3-step empty-state guide, and collapsible `Raw JSON` debugger):

1. **Tab 1 — Expense Sheet (`components/ExpenseSheetTab.tsx`):**
   * Summary cards: `Total Income`, `Total Expenses`, and `Net Savings` in INR.
   * `Period` selector (`All Months` + derived `YYYY-MM` months) + **pure Tailwind & inline SVG Donut Chart + Distribution Bar + interactive legend** + 8-category breakdown (`Food`, `Travel`, `Entertainment`, `Lifestyle`, `Bills`, `Investment_Tax`, `Salary_Income`, `Other`).
   * Full-dataset search/category/type filters, **inline editable `<select>` dropdowns** (`personal_category` and `itr_tag`) keyed by `tx.id`, a **1-click Delete Row button** (`onDeleteTransaction(tx.id)`), **10-row pagination**, and responsive mobile cards (`md:hidden`) + desktop table (`hidden md:block`).

2. **Tab 2 — ITR & Tax Regime (`components/ItrSummaryTab.tsx` & `utils/taxCalculator.ts`):**
   * **Financial Year Filter:** Selector for `All Loaded` or derived Indian Financial Years (e.g., `FY 2026-27` = `2026-04-01`..`2027-03-31`, defaulting to latest FY).
   * **Reconciled Overview Grid:** Displays `Salary`, `Freelance & Other` (`otherCreditIncome`), `Interest & Div.`, `Business Exp.`, `80C`, `80D`, and `HRA` so top-level figures reconcile cleanly to `Gross Receipts`.
   * **Smart Annualize (`12 / activeMonths`):** Scales income and raw deductions by `12 / activeMonths` when `1 <= activeMonths <= 11` (e.g., `×12` for 1-month statement, `×4` for 3-month Q1 data) and locks at `×1` (`Full Year (12m)`) when `>= 12` months are present.
   * **Deterministic Indian Tax Math (Never LLM):**
     * **Statutory Caps:** Standard Deduction capped at `min(salaryIncome, ₹75,000)` (New) and `min(salaryIncome, ₹50,000)` (Old). Under Old Regime: `80C` capped at `₹1,50,000`; `80D` capped at `₹25,000`; `HRA` capped at `salaryIncome > 0 ? min(rawHRA, 50% of salaryIncome) : min(rawHRA, ₹60,000)` (Sec 10(13A) / 80GG sanity cap).
     * **New Regime (FY 2025-26 / 2026-27):** Slabs `0–4L 0%`, `4–8L 5%`, `8–12L 10%`, `12–16L 15%`, `16–20L 20%`, `20–24L 25%`, `>24L 30%`. **Sec. 87A Rebate:** `₹0` slab tax if `taxableIncome <= ₹12,00,000` (up to `₹60,000` rebate), plus marginal relief `min(rawSlabTax, taxableIncome - 12,00,000)` above `₹12L`, + `4%` Cess.
     * **Old Regime:** Slabs `0–2.5L 0%`, `2.5–5L 5%`, `5–10L 20%`, `>10L 30%`. **Sec. 87A Rebate:** `₹0` slab tax if `taxableIncome <= ₹5,00,000` (up to `₹12,500` rebate), + `4%` Cess.
   * **Visuals & Formula-Safe CSV Export:** Pure SVG `PayableTaxComparisonChart` (`Slab Tax` + `4% Cess` bars + `Taxable Income vs. Deductions` split bars), `Recommended Regime` banner, side-by-side breakdown cards (itemizing `Sec. 87A Rebate` when applicable), **`Export CSV`** (UTF-8 BOM, prefixing cells starting with `=`, `+`, `-`, `@`, `\t`, `\r` with `'` to prevent CSV formula injection), and the required tax disclaimer footer.

---

## 4. Target JSON Schemas for Gemini Structured Output
Use `TRANSACTION_SCHEMA` (`Array<ParsedTransaction>`) in `/api/parse`, and `PDF_STATEMENT_SCHEMA` (`{ is_bank_statement, rejection_reason, transactions }`) in `/api/parse-pdf`:

```json
{
  "type": "ARRAY",
  "items": {
    "type": "OBJECT",
    "properties": {
      "date": { "type": "STRING", "description": "YYYY-MM-DD format" },
      "merchant": {
        "type": "STRING",
        "description": "Clean canonical merchant/payee name without titles (Mr./Mrs./M/s) or rail prefixes (UPI-/NEFT-/ACH-); use 'Savings Bank Interest' for savings account interest credits"
      },
      "amount": { "type": "NUMBER", "description": "Positive transaction amount in INR" },
      "type": { "type": "STRING", "enum": ["DEBIT", "CREDIT"] },
      "personal_category": {
        "type": "STRING",
        "enum": ["Food", "Travel", "Entertainment", "Lifestyle", "Bills", "Investment_Tax", "Salary_Income", "Other"]
      },
      "itr_tag": {
        "type": "STRING",
        "enum": ["80C", "80D", "HRA", "Business_Expense", "Dividend_Interest", "None"]
      },
      "ref_no": {
        "type": "STRING",
        "description": "Optional UPI Ref, UTR, or bank reference number if present"
      },
      "reasoning": { "type": "STRING", "description": "Brief 5-word reason for tags" }
    },
    "required": ["date", "merchant", "amount", "type", "personal_category", "itr_tag"]
  }
}
```

*(For `/api/parse-pdf`, wrap the array above inside `{ "type": "OBJECT", "properties": { "is_bank_statement": { "type": "BOOLEAN" }, "rejection_reason": { "type": "STRING" }, "transactions": <TRANSACTION_SCHEMA> }, "required": ["is_bank_statement", "transactions"] }` and return sanitized `transactions` directly on `200 OK` or `{ "error": rejection_reason }` with `422` when invalid. Client-side stored `ParsedTransaction` adds a stable `id: string` during merge/import.)*
