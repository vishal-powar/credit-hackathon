"use client";

import { useEffect, useState } from "react";
import { signIn, signOut, useSession } from "next-auth/react";
import type { ParsedTransaction } from "@/lib/types";
import {
  clearStoredTransactions,
  ensureTransactionIds,
  getTransactionsStorageKey,
  loadStoredTransactions,
  mergeAndDedupeTransactions,
  saveStoredTransactions,
  sortTransactionsNewestFirst,
  type StoredTransaction,
} from "@/lib/transactions";
import {
  PdfDropzoneCard,
  type ImportMode,
} from "@/components/PdfDropzoneCard";
import { ExpenseSheetTab } from "@/components/ExpenseSheetTab";
import { ItrSummaryTab } from "@/components/ItrSummaryTab";
import { ThemeToggle } from "@/components/ThemeToggle";
import mockEmails from "@/testing-docs/mock_emails.json";

type DashboardTab = "expenses" | "itr";

export default function HomePage() {
  const { data: session, status } = useSession();
  const [transactions, setTransactions] = useState<StoredTransaction[]>([]);
  const [hydratedKey, setHydratedKey] = useState<string | null>(null);
  const [importMode, setImportMode] = useState<ImportMode>("replace");
  const [activeTab, setActiveTab] = useState<DashboardTab>("expenses");
  const [showRawJson, setShowRawJson] = useState<boolean>(false);
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [cloudStatus, setCloudStatus] = useState<
    "idle" | "syncing" | "synced" | "offline"
  >("idle");
  const [statusToast, setStatusToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const storageKey = getTransactionsStorageKey(session?.user?.email);
  const isAuthenticated = status === "authenticated";
  const hasExistingTransactions = transactions.length > 0;
  const effectiveImportMode: ImportMode = hasExistingTransactions
    ? importMode
    : "replace";

  // Hydrate user-scoped localStorage immediately, then sync with Firestore when authenticated.
  useEffect(() => {
    if (status === "loading") return;
    let cancelled = false;

    async function hydrate() {
      const localLoaded = loadStoredTransactions(storageKey);
      if (cancelled) return;
      setTransactions(localLoaded);
      setImportMode(localLoaded.length > 0 ? "merge" : "replace");
      setHydratedKey(storageKey);

      if (!isAuthenticated) {
        setCloudStatus("idle");
        return;
      }

      setCloudStatus("syncing");
      try {
        const res = await fetch("/api/transactions", { method: "GET" });
        if (!res.ok) {
          throw new Error("Firestore fetch failed");
        }
        const data = (await res.json()) as {
          transactions?: ParsedTransaction[];
        };
        if (cancelled) return;

        const remote = sortTransactionsNewestFirst(
          ensureTransactionIds(
            Array.isArray(data.transactions) ? data.transactions : []
          )
        );

        if (remote.length > 0) {
          setTransactions(remote);
          setImportMode("merge");
          saveStoredTransactions(storageKey, remote);
        } else if (localLoaded.length > 0) {
          // Seed Firestore with existing local cache for this user on first cloud sync.
          void fetch("/api/transactions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ transactions: localLoaded }),
          });
        }
        setCloudStatus("synced");
      } catch {
        if (!cancelled) {
          setCloudStatus("offline");
        }
      }
    }

    void hydrate();

    return () => {
      cancelled = true;
    };
  }, [status, isAuthenticated, storageKey]);

  // Persist updates to localStorage only after the current storageKey has hydrated.
  useEffect(() => {
    if (status === "loading" || hydratedKey !== storageKey) return;
    saveStoredTransactions(storageKey, transactions);
  }, [status, hydratedKey, storageKey, transactions]);

  // Auto-dismiss status toast after 6 seconds.
  useEffect(() => {
    if (!statusToast) return;
    const timer = window.setTimeout(() => {
      setStatusToast(null);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [statusToast]);

  function syncTransactionsToCloud(
    txs: StoredTransaction[],
    replace = false
  ) {
    if (!isAuthenticated) return;
    setCloudStatus("syncing");
    void fetch("/api/transactions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transactions: txs, replace }),
    })
      .then((res) => {
        setCloudStatus(res.ok ? "synced" : "offline");
      })
      .catch(() => {
        setCloudStatus("offline");
      });
  }

  function applyImportedTransactions(incoming: ParsedTransaction[]) {
    const isReplace = effectiveImportMode === "replace";
    const base = isReplace ? [] : transactions;
    const { merged, addedCount, skippedCount } = mergeAndDedupeTransactions(
      base,
      incoming
    );
    setTransactions(merged);
    if (merged.length > 0) {
      setImportMode("merge");
    }
    syncTransactionsToCloud(merged, isReplace);
    setStatusToast(
      `Added ${addedCount} new transaction${addedCount === 1 ? "" : "s"}, skipped ${skippedCount} duplicate${skippedCount === 1 ? "" : "s"}`
    );
  }

  async function parseTexts(texts: string[]) {
    const parseRes = await fetch("/api/parse", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ transactionsText: texts }),
    });
    const payload = await parseRes.json();
    if (!parseRes.ok) {
      throw new Error(payload?.error || "Failed to parse transactions.");
    }
    applyImportedTransactions(Array.isArray(payload) ? payload : []);
  }

  async function handleSyncGmail() {
    setError(null);
    setStatusToast(null);
    setLoadingAction("gmail");
    try {
      const syncRes = await fetch("/api/gmail-sync", { method: "POST" });
      const syncData = await syncRes.json();
      if (!syncRes.ok) {
        throw new Error(syncData?.error || "Failed to sync Gmail messages.");
      }

      const texts: string[] = Array.isArray(syncData?.transactionsText)
        ? syncData.transactionsText
        : [];

      if (texts.length === 0) {
        setError("No matching bank alert emails found in Gmail.");
        return;
      }

      await parseTexts(texts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gmail sync failed.");
    } finally {
      setLoadingAction(null);
    }
  }

  async function handleTryDemoAlerts() {
    setError(null);
    setStatusToast(null);
    setLoadingAction("demo");
    try {
      const texts = mockEmails.map(
        (m) =>
          `From: ${m.sender}\nDate: ${m.date}\nSubject: ${m.subject}\nBody: ${m.body}`
      );
      await parseTexts(texts);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo parse failed.");
    } finally {
      setLoadingAction(null);
    }
  }

  async function handlePdfUpload(file: File) {
    setError(null);
    setStatusToast(null);
    setLoadingAction("pdf");
    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/parse-pdf", {
        method: "POST",
        body: formData,
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload?.error || "Failed to parse bank statement PDF.");
      }
      applyImportedTransactions(Array.isArray(payload) ? payload : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "PDF upload failed.");
    } finally {
      setLoadingAction(null);
    }
  }

  function handleUpdateTransaction(
    id: string,
    patch: Partial<Pick<StoredTransaction, "personal_category" | "itr_tag">>
  ) {
    const existing = transactions.find((tx) => tx.id === id);
    if (!existing) return;
    const updatedRow: StoredTransaction = { ...existing, ...patch };
    setTransactions((prev) =>
      prev.map((tx) => (tx.id === id ? updatedRow : tx))
    );
    syncTransactionsToCloud([updatedRow], false);
  }

  function handleDeleteTransaction(id: string) {
    setTransactions((prev) => {
      const next = prev.filter((tx) => tx.id !== id);
      if (next.length === 0) {
        setImportMode("replace");
      }
      return next;
    });
    if (isAuthenticated) {
      setCloudStatus("syncing");
      void fetch(`/api/transactions?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      })
        .then((res) => setCloudStatus(res.ok ? "synced" : "offline"))
        .catch(() => setCloudStatus("offline"));
    }
  }

  function handleClearAllData() {
    clearStoredTransactions(storageKey);
    setTransactions([]);
    setImportMode("replace");
    setError(null);
    setStatusToast("Cleared all saved transactions.");
    if (isAuthenticated) {
      setCloudStatus("syncing");
      void fetch("/api/transactions", { method: "DELETE" })
        .then((res) => setCloudStatus(res.ok ? "synced" : "offline"))
        .catch(() => setCloudStatus("offline"));
    }
  }

  function handleSignOut() {
    setTransactions([]);
    setError(null);
    setStatusToast(null);
    setHydratedKey(null);
    setCloudStatus("idle");
    void signOut();
  }

  return (
    <div className="min-h-screen">
      {/* Sticky Frosted-Glass Fintech Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/80 backdrop-blur-md dark:border-zinc-800/90 dark:bg-[#090d16]/85">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3.5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-emerald-500 text-white shadow-sm">
              <svg
                className="h-5 w-5"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  Cred<span className="text-blue-600 dark:text-blue-400">IT</span>
                </h1>
                <span className="hidden rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[11px] font-semibold text-blue-700 sm:inline-flex dark:border-blue-800/80 dark:bg-blue-950/60 dark:text-blue-300">
                  Gemini AI · FY 26-27
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Zero-Effort Expense Tracker &amp; ITR Regime Optimizer
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {status === "authenticated" ? (
              <>
                <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800 md:inline-flex dark:border-emerald-800/70 dark:bg-emerald-950/50 dark:text-emerald-300">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      cloudStatus === "syncing"
                        ? "animate-pulse bg-amber-500"
                        : cloudStatus === "offline"
                          ? "bg-slate-400"
                          : "bg-emerald-500"
                    }`}
                  />
                  <span>{session.user?.email}</span>
                  {cloudStatus === "synced" && (
                    <span className="ml-1 rounded bg-emerald-600/15 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-400/20 dark:text-emerald-300">
                      Cloud Synced
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  Sign Out
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => signIn("google")}
                disabled={status === "loading"}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:from-blue-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-300 disabled:text-slate-600 dark:disabled:from-zinc-800 dark:disabled:to-zinc-800 dark:disabled:text-zinc-400"
              >
                Connect Google
              </button>
            )}

            <button
              type="button"
              onClick={handleClearAllData}
              disabled={loadingAction !== null || !hasExistingTransactions}
              className="rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 dark:border-rose-800/70 dark:bg-zinc-900 dark:text-rose-300 dark:hover:bg-rose-950/50 dark:disabled:border-zinc-800 dark:disabled:bg-zinc-800/60 dark:disabled:text-zinc-500"
            >
              Clear All Data
            </button>
            <ThemeToggle />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-7">
        {/* Session / Toast / Error / AI Loading Banners */}
        {session?.error === "RefreshAccessTokenError" && (
          <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            Your Google session expired. Please Sign Out and reconnect Google.
          </div>
        )}

        {loadingAction && (
          <div className="mb-4 flex items-center gap-3 rounded-xl border border-blue-200 bg-blue-50/90 px-4 py-3 text-sm font-medium text-blue-900 shadow-xs dark:border-blue-800/80 dark:bg-blue-950/50 dark:text-blue-200">
            <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-blue-600/30 border-t-blue-600 dark:border-blue-400/30 dark:border-t-blue-400" />
            <span>
              {loadingAction === "gmail"
                ? "Fetching bank alerts from Gmail and dual-tagging with Gemini AI..."
                : loadingAction === "pdf"
                  ? "Validating bank statement PDF and extracting transactions with Gemini AI..."
                  : "Dual-tagging 15 demo bank alerts with Gemini AI..."}
            </span>
          </div>
        )}

        {statusToast && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50/95 px-4 py-3 text-sm font-medium text-emerald-900 shadow-xs dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
            <div className="flex items-center gap-2">
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-xs text-white">
                ✓
              </span>
              <span>{statusToast}</span>
            </div>
            <button
              type="button"
              onClick={() => setStatusToast(null)}
              className="rounded-lg px-2 py-1 text-xs font-semibold hover:bg-emerald-200/70 dark:hover:bg-emerald-900"
              aria-label="Dismiss status message"
            >
              Dismiss
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 shadow-xs dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="rounded-lg px-2 py-1 text-xs font-semibold hover:bg-rose-200/60 dark:hover:bg-rose-900"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Bento Import Hub */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left Card: Email Sync & Instant Demo */}
          <section className="flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-sm backdrop-blur-xs lg:col-span-5 dark:border-zinc-700/90 dark:bg-zinc-900/90">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Zero-Manual-Entry Ingestion
              </span>
              <h2 className="mt-3 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                Turn Bank Alerts into an ITR-Ready Ledger
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-zinc-300">
                Sync live Gmail transaction alerts or test instantly with 15 realistic Q1 Indian bank alerts.
              </p>
            </div>

            <div className="mt-5 flex flex-col gap-2.5 sm:flex-row lg:flex-col">
              {status === "authenticated" ? (
                <button
                  type="button"
                  onClick={handleSyncGmail}
                  disabled={loadingAction !== null}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:from-emerald-700 hover:to-teal-700 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-300 disabled:text-slate-600 dark:disabled:from-zinc-800 dark:disabled:to-zinc-800 dark:disabled:text-zinc-400"
                >
                  {loadingAction === "gmail" ? "Syncing..." : "Sync Bank Emails"}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => signIn("google")}
                  disabled={status === "loading" || loadingAction !== null}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:from-blue-700 hover:to-indigo-700 disabled:cursor-not-allowed disabled:from-slate-300 disabled:to-slate-300 disabled:text-slate-600 dark:disabled:from-zinc-800 dark:disabled:to-zinc-800 dark:disabled:text-zinc-400"
                >
                  Connect Google for Live Gmail Sync
                </button>
              )}

              <button
                type="button"
                onClick={handleTryDemoAlerts}
                disabled={loadingAction !== null}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm font-semibold text-slate-800 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400 dark:border-zinc-700 dark:bg-zinc-800/80 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:disabled:text-zinc-500"
              >
                {loadingAction === "demo" ? "Parsing..." : "Try Demo Alerts"}
              </button>
            </div>
          </section>

          {/* Right Card: Bank Statement PDF Dropzone */}
          <div className="lg:col-span-7">
            <PdfDropzoneCard
              importMode={importMode}
              onImportModeChange={setImportMode}
              hasExistingTransactions={hasExistingTransactions}
              isBusy={loadingAction !== null}
              isUploadingPdf={loadingAction === "pdf"}
              onValidPdfSelected={handlePdfUpload}
              onValidationError={(msg) => {
                setStatusToast(null);
                setError(msg);
              }}
            />
          </div>
        </div>

        {/* Empty State Onboarding OR Main Dual-Tab Dashboard */}
        {!hasExistingTransactions ? (
          <section className="mt-6 rounded-2xl border border-slate-200/90 bg-white/95 p-6 shadow-sm dark:border-zinc-700/90 dark:bg-zinc-900/90">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
                  How CredIT Works
                </h2>
                <p className="mt-0.5 text-sm text-slate-600 dark:text-zinc-300">
                  Three automated steps from messy bank alerts to a CA-ready ITR report.
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                100% Deterministic Tax Math
              </span>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="rounded-xl border border-slate-200/80 bg-gradient-to-b from-slate-50 to-white p-5 transition hover:-translate-y-0.5 hover:shadow-sm dark:border-zinc-700/80 dark:from-zinc-800/70 dark:to-zinc-900">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100 text-sm font-bold text-blue-700 dark:bg-blue-950/80 dark:text-blue-300">
                  1
                </div>
                <h3 className="mt-3.5 text-sm font-bold text-slate-900 dark:text-zinc-100">
                  1. Import
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                  Sync Gmail bank alerts or drop monthly/annual PDF statements with automatic Email-vs-PDF overlap deduplication.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-gradient-to-b from-slate-50 to-white p-5 transition hover:-translate-y-0.5 hover:shadow-sm dark:border-zinc-700/80 dark:from-zinc-800/70 dark:to-zinc-900">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-sm font-bold text-emerald-700 dark:bg-emerald-950/80 dark:text-emerald-300">
                  2
                </div>
                <h3 className="mt-3.5 text-sm font-bold text-slate-900 dark:text-zinc-100">
                  2. Analyze
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                  Gemini AI dual-tags every row for personal budgeting and Indian ITR sections (80C, 80D, HRA, Business, Dividends).
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-gradient-to-b from-slate-50 to-white p-5 transition hover:-translate-y-0.5 hover:shadow-sm dark:border-zinc-700/80 dark:from-zinc-800/70 dark:to-zinc-900">
                <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-100 text-sm font-bold text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300">
                  3
                </div>
                <h3 className="mt-3.5 text-sm font-bold text-slate-900 dark:text-zinc-100">
                  3. Optimize
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-zinc-300">
                  Compare FY 2025-26 / 2026-27 Old vs. New Tax Regimes (with Sec. 87A rebate) and export a formula-safe CA CSV.
                </p>
              </div>
            </div>
          </section>
        ) : (
          <section className="mt-7 space-y-6">
            {/* Segmented Tab Bar + Transaction Counter */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div
                className="inline-flex rounded-xl border border-slate-200/90 bg-white/90 p-1 shadow-xs dark:border-zinc-700/90 dark:bg-zinc-900"
                role="tablist"
                aria-label="Dashboard sections"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "expenses"}
                  onClick={() => setActiveTab("expenses")}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    activeTab === "expenses"
                      ? "bg-slate-900 text-white shadow-xs dark:bg-blue-600 dark:text-white"
                      : "text-slate-600 hover:text-slate-900 dark:text-zinc-300 dark:hover:text-white"
                  }`}
                >
                  Expense Sheet
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === "itr"}
                  onClick={() => setActiveTab("itr")}
                  className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                    activeTab === "itr"
                      ? "bg-slate-900 text-white shadow-xs dark:bg-blue-600 dark:text-white"
                      : "text-slate-600 hover:text-slate-900 dark:text-zinc-300 dark:hover:text-white"
                  }`}
                >
                  ITR &amp; Tax Regime
                </button>
              </div>

              <span className="rounded-full border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-600 shadow-2xs dark:border-zinc-700/90 dark:bg-zinc-900 dark:text-zinc-300">
                {transactions.length} synced transaction
                {transactions.length === 1 ? "" : "s"}
              </span>
            </div>

            {activeTab === "expenses" ? (
              <ExpenseSheetTab
                transactions={transactions}
                onUpdateTransaction={handleUpdateTransaction}
                onDeleteTransaction={handleDeleteTransaction}
              />
            ) : (
              <ItrSummaryTab transactions={transactions} />
            )}

            {/* Collapsible Raw JSON Debugger */}
            <div className="border-t border-slate-200/80 pt-4 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => setShowRawJson((prev) => !prev)}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                {showRawJson ? "Hide JSON" : "Raw JSON"}
              </button>
              {showRawJson && (
                <pre className="mt-3 max-h-96 overflow-auto rounded-2xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-100 shadow-inner">
                  {JSON.stringify(transactions, null, 2)}
                </pre>
              )}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
