"use client";

import { useMemo, useState } from "react";
import {
  ITR_TAGS,
  PERSONAL_CATEGORIES,
  type ItrTag,
  type PersonalCategory,
} from "@/lib/types";
import type { StoredTransaction } from "@/lib/transactions";
import { formatINR, formatINRExact } from "@/utils/taxCalculator";

interface ExpenseSheetTabProps {
  transactions: StoredTransaction[];
  onUpdateTransaction: (
    id: string,
    patch: Partial<Pick<StoredTransaction, "personal_category" | "itr_tag">>
  ) => void;
  onDeleteTransaction: (id: string) => void;
}

const CATEGORY_COLORS: Record<PersonalCategory, string> = {
  Food: "bg-orange-500",
  Travel: "bg-sky-500",
  Entertainment: "bg-fuchsia-500",
  Lifestyle: "bg-pink-500",
  Bills: "bg-amber-500",
  Investment_Tax: "bg-emerald-500",
  Salary_Income: "bg-indigo-500",
  Other: "bg-slate-500",
};

const CATEGORY_HEX: Record<PersonalCategory, string> = {
  Food: "#f97316",
  Travel: "#0ea5e9",
  Entertainment: "#d946ef",
  Lifestyle: "#ec4899",
  Bills: "#f59e0b",
  Investment_Tax: "#10b981",
  Salary_Income: "#6366f1",
  Other: "#64748b",
};

function formatCategoryLabel(category: string): string {
  return category.replace(/_/g, " ");
}

interface CategoryBreakdownItem {
  category: PersonalCategory;
  amount: number;
  share: number;
}

function SpendingVisualization({
  items,
  totalDebits,
}: {
  items: CategoryBreakdownItem[];
  totalDebits: number;
}) {
  const [activeCategory, setActiveCategory] = useState<PersonalCategory | null>(
    null
  );

  const nonZeroItems = useMemo(
    () => items.filter((item) => item.amount > 0),
    [items]
  );

  const activeItem =
    nonZeroItems.find((item) => item.category === activeCategory) ?? null;

  const radius = 76;
  const circumference = 2 * Math.PI * radius;

  const slices = useMemo(() => {
    const result: Array<
      CategoryBreakdownItem & { length: number; offset: number }
    > = [];
    let runningOffset = 0;
    for (const item of nonZeroItems) {
      const length =
        totalDebits > 0 ? (item.amount / totalDebits) * circumference : 0;
      result.push({
        ...item,
        length,
        offset: runningOffset,
      });
      runningOffset += length;
    }
    return result;
  }, [nonZeroItems, totalDebits, circumference]);

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-zinc-700/90 dark:bg-zinc-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            Spending Distribution
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            Hover or focus any slice or category to inspect its share of debits
          </p>
        </div>
        <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">
          {nonZeroItems.length} active categor
          {nonZeroItems.length === 1 ? "y" : "ies"}
        </span>
      </div>

      {totalDebits <= 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500 dark:border-zinc-700 dark:text-zinc-400">
          No debit transactions in this period to visualize.
        </p>
      ) : (
        <div className="mt-5 grid grid-cols-1 items-center gap-6 lg:grid-cols-12">
          {/* SVG Donut Chart */}
          <div className="flex justify-center lg:col-span-5">
            <div className="relative h-56 w-56">
              <svg
                viewBox="0 0 220 220"
                className="h-full w-full"
                role="img"
                aria-label="Spending distribution donut chart"
              >
                <circle
                  cx="110"
                  cy="110"
                  r={radius}
                  fill="none"
                  className="stroke-slate-200 dark:stroke-zinc-800"
                  strokeWidth="24"
                />
                <g transform="rotate(-90 110 110)">
                  {slices.map((slice) => {
                    const isActive = activeCategory === slice.category;
                    const isDimmed =
                      activeCategory !== null &&
                      activeCategory !== slice.category;
                    return (
                      <circle
                        key={slice.category}
                        cx="110"
                        cy="110"
                        r={radius}
                        fill="none"
                        stroke={CATEGORY_HEX[slice.category]}
                        strokeWidth={isActive ? 29 : 24}
                        strokeDasharray={`${slice.length} ${Math.max(0, circumference - slice.length)}`}
                        strokeDashoffset={-slice.offset}
                        opacity={isDimmed ? 0.32 : 1}
                        tabIndex={0}
                        aria-label={`${formatCategoryLabel(slice.category)}: ${formatINR(slice.amount)} (${slice.share.toFixed(1)}%)`}
                        onMouseEnter={() => setActiveCategory(slice.category)}
                        onMouseLeave={() => setActiveCategory(null)}
                        onFocus={() => setActiveCategory(slice.category)}
                        onBlur={() => setActiveCategory(null)}
                        className="cursor-pointer transition-all duration-150 focus:outline-none"
                      />
                    );
                  })}
                </g>
              </svg>

              {/* Center Readout */}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
                <span className="max-w-full truncate text-xs font-medium text-slate-500 dark:text-zinc-400">
                  {activeItem
                    ? formatCategoryLabel(activeItem.category)
                    : "Total Debits"}
                </span>
                <span className="mt-0.5 text-lg font-bold text-slate-900 dark:text-zinc-100">
                  {formatINR(activeItem ? activeItem.amount : totalDebits)}
                </span>
                <span className="mt-0.5 text-xs font-semibold text-blue-600 dark:text-blue-400">
                  {activeItem
                    ? `${activeItem.share.toFixed(1)}% of spend`
                    : "100%"}
                </span>
              </div>
            </div>
          </div>

          {/* Horizontal Stacked Distribution Bar & Interactive Legend */}
          <div className="space-y-4 lg:col-span-7">
            <div>
              <div className="mb-1.5 flex items-center justify-between text-xs text-slate-500 dark:text-zinc-400">
                <span>Proportional Spend Bar</span>
                <span>{formatINR(totalDebits)}</span>
              </div>
              <div className="flex h-4 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-800">
                {nonZeroItems.map((item) => {
                  const isDimmed =
                    activeCategory !== null && activeCategory !== item.category;
                  return (
                    <button
                      key={item.category}
                      type="button"
                      style={{
                        width: `${item.share}%`,
                        backgroundColor: CATEGORY_HEX[item.category],
                        opacity: isDimmed ? 0.35 : 1,
                      }}
                      title={`${formatCategoryLabel(item.category)}: ${formatINR(item.amount)} (${item.share.toFixed(1)}%)`}
                      aria-label={`${formatCategoryLabel(item.category)} ${item.share.toFixed(1)}%`}
                      onMouseEnter={() => setActiveCategory(item.category)}
                      onMouseLeave={() => setActiveCategory(null)}
                      onFocus={() => setActiveCategory(item.category)}
                      onBlur={() => setActiveCategory(null)}
                      className="h-full transition-opacity duration-150 focus:outline-none"
                    />
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {nonZeroItems.map((item) => {
                const isActive = activeCategory === item.category;
                return (
                  <button
                    key={item.category}
                    type="button"
                    onMouseEnter={() => setActiveCategory(item.category)}
                    onMouseLeave={() => setActiveCategory(null)}
                    onFocus={() => setActiveCategory(item.category)}
                    onBlur={() => setActiveCategory(null)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${
                      isActive
                        ? "border-blue-500 bg-blue-50/70 dark:border-blue-400 dark:bg-blue-950/40"
                        : "border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-zinc-700/80 dark:bg-zinc-800/55 dark:hover:border-zinc-600"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: CATEGORY_HEX[item.category] }}
                      />
                      <span className="truncate font-medium text-slate-800 dark:text-zinc-100">
                        {formatCategoryLabel(item.category)}
                      </span>
                    </span>
                    <span className="shrink-0 font-semibold text-slate-900 dark:text-zinc-100">
                      {formatINR(item.amount)}{" "}
                      <span className="font-normal text-slate-500 dark:text-zinc-400">
                        ({item.share.toFixed(1)}%)
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

const PAGE_SIZE = 10;

function getPaginationTokens(
  currentPage: number,
  totalPages: number
): Array<number | "ellipsis"> {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const tokens: Array<number | "ellipsis"> = [1];
  const start = Math.max(2, currentPage - 1);
  const end = Math.min(totalPages - 1, currentPage + 1);

  if (start > 2) tokens.push("ellipsis");
  for (let p = start; p <= end; p++) {
    tokens.push(p);
  }
  if (end < totalPages - 1) tokens.push("ellipsis");
  tokens.push(totalPages);

  return tokens;
}

export function ExpenseSheetTab({
  transactions,
  onUpdateTransaction,
  onDeleteTransaction,
}: ExpenseSheetTabProps) {
  const [selectedPeriod, setSelectedPeriod] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");
  const [typeFilter, setTypeFilter] = useState<string>("ALL");
  const [currentPage, setCurrentPage] = useState<number>(1);

  const availablePeriods = useMemo(() => {
    const months = new Set<string>();
    for (const tx of transactions) {
      if (tx.date && tx.date.length >= 7) {
        months.add(tx.date.slice(0, 7));
      }
    }
    return Array.from(months).sort((a, b) => b.localeCompare(a));
  }, [transactions]);

  const effectivePeriod =
    selectedPeriod === "ALL" || availablePeriods.includes(selectedPeriod)
      ? selectedPeriod
      : "ALL";

  const periodTransactions = useMemo(() => {
    if (effectivePeriod === "ALL") return transactions;
    return transactions.filter((tx) => tx.date.startsWith(effectivePeriod));
  }, [transactions, effectivePeriod]);

  const kpis = useMemo(() => {
    let totalIncome = 0;
    let totalExpenses = 0;
    for (const tx of periodTransactions) {
      if (tx.type === "CREDIT") totalIncome += tx.amount;
      else totalExpenses += tx.amount;
    }
    return {
      totalIncome,
      totalExpenses,
      netSavings: totalIncome - totalExpenses,
    };
  }, [periodTransactions]);

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<PersonalCategory, number>();
    for (const cat of PERSONAL_CATEGORIES) {
      totals.set(cat, 0);
    }

    let totalDebits = 0;
    for (const tx of periodTransactions) {
      if (tx.type === "DEBIT") {
        totals.set(
          tx.personal_category,
          (totals.get(tx.personal_category) ?? 0) + tx.amount
        );
        totalDebits += tx.amount;
      }
    }

    return PERSONAL_CATEGORIES.map((category) => {
      const amount = totals.get(category) ?? 0;
      const share = totalDebits > 0 ? (amount / totalDebits) * 100 : 0;
      return { category, amount, share };
    }).sort((a, b) => b.amount - a.amount);
  }, [periodTransactions]);

  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return periodTransactions.filter((tx) => {
      if (categoryFilter !== "ALL" && tx.personal_category !== categoryFilter) {
        return false;
      }
      if (typeFilter !== "ALL" && tx.type !== typeFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          tx.merchant,
          tx.date,
          tx.personal_category,
          tx.itr_tag,
          tx.ref_no ?? "",
          tx.reasoning ?? "",
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [periodTransactions, searchQuery, categoryFilter, typeFilter]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredTransactions.length / PAGE_SIZE)
  );
  const safePage = Math.min(currentPage, totalPages);
  const startIndex = (safePage - 1) * PAGE_SIZE;
  const endIndex = Math.min(startIndex + PAGE_SIZE, filteredTransactions.length);
  const paginatedTransactions = filteredTransactions.slice(
    startIndex,
    endIndex
  );
  const paginationTokens = getPaginationTokens(safePage, totalPages);

  return (
    <div className="space-y-6">
      {/* Period Selector & KPI Summary Cards */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
            Personal Expense Sheet
          </h2>
          <p className="text-sm text-slate-600 dark:text-zinc-300">
            Review inflows, spending by category, and adjust tags inline in real time.
          </p>
        </div>

        <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-zinc-200">
          <span>Period</span>
          <select
            value={effectivePeriod}
            onChange={(e) => {
              setSelectedPeriod(e.target.value);
              setCurrentPage(1);
            }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            <option value="ALL">All Months ({availablePeriods.length})</option>
            {availablePeriods.map((month) => (
              <option key={month} value={month}>
                {month}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-sm dark:border-zinc-700/90 dark:bg-zinc-900/90">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Total Income
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/70 dark:text-emerald-400">
              ↗
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-emerald-600 dark:text-emerald-400">
            {formatINR(kpis.totalIncome)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            All credit inflows in period
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-sm dark:border-zinc-700/90 dark:bg-zinc-900/90">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Total Expenses
            </p>
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-50 text-rose-600 dark:bg-rose-950/70 dark:text-rose-400">
              ↘
            </span>
          </div>
          <p className="mt-2.5 text-2xl font-bold tracking-tight tabular-nums text-rose-600 dark:text-rose-400">
            {formatINR(kpis.totalExpenses)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            All debit outflows in period
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 bg-white/95 p-5 shadow-sm dark:border-zinc-700/90 dark:bg-zinc-900/90">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-zinc-400">
              Net Savings
            </p>
            <span className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-semibold tabular-nums text-blue-700 dark:bg-blue-950/70 dark:text-blue-300">
              {kpis.totalIncome > 0
                ? `${Math.max(0, Math.round((kpis.netSavings / kpis.totalIncome) * 100))}% saved`
                : "0% saved"}
            </span>
          </div>
          <p
            className={`mt-2.5 text-2xl font-bold tracking-tight tabular-nums ${
              kpis.netSavings >= 0
                ? "text-blue-600 dark:text-blue-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {formatINR(kpis.netSavings)}
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Income minus expenses
          </p>
        </div>
      </div>

      {/* Pure SVG Spending Visualization */}
      <SpendingVisualization
        items={categoryBreakdown}
        totalDebits={kpis.totalExpenses}
      />

      {/* Spending by Category */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-zinc-700/90 dark:bg-zinc-900">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            Spending by Category
          </h3>
          <span className="text-xs text-slate-500 dark:text-zinc-400">
            Debits only ({formatINR(kpis.totalExpenses)})
          </span>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {categoryBreakdown.map(({ category, amount, share }) => (
            <div
              key={category}
              className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-zinc-700/70 dark:bg-zinc-800/55"
            >
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="font-medium text-slate-800 dark:text-zinc-100">
                  {formatCategoryLabel(category)}
                </span>
                <span className="font-semibold text-slate-900 dark:text-zinc-100">
                  {formatINR(amount)}{" "}
                  <span className="text-xs font-normal text-slate-500 dark:text-zinc-400">
                    ({share.toFixed(1)}%)
                  </span>
                </span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-700">
                <div
                  className={`h-full rounded-full transition-all ${CATEGORY_COLORS[category]}`}
                  style={{ width: `${Math.min(100, Math.max(0, share))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Filterable Transactions Table */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-zinc-700/90 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            Transactions ({filteredTransactions.length})
          </h3>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setCurrentPage(1);
              }}
              placeholder="Search merchant, ref, note..."
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 sm:w-52 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-400"
            />
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
            >
              <option value="ALL">All Categories</option>
              {PERSONAL_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {formatCategoryLabel(cat)}
                </option>
              ))}
            </select>
            <select
              aria-label="Filter by type"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setCurrentPage(1);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
            >
              <option value="ALL">All Types</option>
              <option value="DEBIT">Debit</option>
              <option value="CREDIT">Credit</option>
            </select>
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <p className="mt-6 rounded-xl border border-dashed border-slate-300 py-8 text-center text-sm text-slate-500 dark:border-zinc-700 dark:text-zinc-400">
            No transactions match the current filters.
          </p>
        ) : (
          <>
            {/* Mobile Card List (< md) */}
            <div className="mt-4 space-y-3 md:hidden">
              {paginatedTransactions.map((tx) => (
                <div
                  key={tx.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-zinc-700/80 dark:bg-zinc-800/55"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900 dark:text-zinc-100">
                        {tx.merchant}
                      </p>
                      <p className="mt-0.5 font-mono text-xs text-slate-500 dark:text-zinc-400">
                        {tx.date}
                        {tx.ref_no ? ` · Ref: ${tx.ref_no}` : ""}
                      </p>
                    </div>
                    <p
                      className={`shrink-0 text-sm font-bold ${
                        tx.type === "CREDIT"
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-slate-900 dark:text-zinc-100"
                      }`}
                    >
                      {tx.type === "CREDIT" ? "+" : "-"}
                      {formatINRExact(tx.amount)}
                    </p>
                  </div>

                  {tx.reasoning && (
                    <p className="mt-1.5 text-xs text-slate-600 dark:text-zinc-300">
                      {tx.reasoning}
                    </p>
                  )}

                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                        Category
                      </span>
                      <select
                        aria-label={`Category for ${tx.merchant}`}
                        value={tx.personal_category}
                        onChange={(e) =>
                          onUpdateTransaction(tx.id, {
                            personal_category: e.target
                              .value as PersonalCategory,
                          })
                        }
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      >
                        {PERSONAL_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>
                            {formatCategoryLabel(cat)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block">
                      <span className="mb-1 block text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                        ITR Tag
                      </span>
                      <select
                        aria-label={`ITR tag for ${tx.merchant}`}
                        value={tx.itr_tag}
                        onChange={(e) =>
                          onUpdateTransaction(tx.id, {
                            itr_tag: e.target.value as ItrTag,
                          })
                        }
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs font-medium text-slate-800 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                      >
                        {ITR_TAGS.map((tag) => (
                          <option key={tag} value={tag}>
                            {formatCategoryLabel(tag)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => onDeleteTransaction(tx.id)}
                      className="rounded-md border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800/80 dark:text-rose-300 dark:hover:bg-rose-950/50"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop & Tablet Table (>= md) */}
            <div className="mt-4 hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:border-zinc-700 dark:text-zinc-400">
                    <th className="py-2.5 pr-3">Date</th>
                    <th className="py-2.5 pr-3">Merchant</th>
                    <th className="py-2.5 pr-3 text-right">Amount</th>
                    <th className="py-2.5 pr-3">Category</th>
                    <th className="py-2.5 pr-3">ITR Tag</th>
                    <th className="py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-zinc-800">
                  {paginatedTransactions.map((tx) => (
                    <tr
                      key={tx.id}
                      className="hover:bg-slate-50/80 dark:hover:bg-zinc-800/40"
                    >
                      <td className="whitespace-nowrap py-3 pr-3 font-mono text-xs text-slate-600 dark:text-zinc-300">
                        {tx.date}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-slate-900 dark:text-zinc-100">
                          {tx.merchant}
                        </div>
                        {(tx.reasoning || tx.ref_no) && (
                          <div className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                            {tx.reasoning}
                            {tx.ref_no ? ` · Ref: ${tx.ref_no}` : ""}
                          </div>
                        )}
                      </td>
                      <td
                        className={`whitespace-nowrap py-3 pr-3 text-right font-semibold ${
                          tx.type === "CREDIT"
                            ? "text-emerald-600 dark:text-emerald-400"
                            : "text-slate-900 dark:text-zinc-100"
                        }`}
                      >
                        {tx.type === "CREDIT" ? "+" : "-"}
                        {formatINRExact(tx.amount)}
                      </td>
                      <td className="py-3 pr-3">
                        <select
                          aria-label={`Category for ${tx.merchant}`}
                          value={tx.personal_category}
                          onChange={(e) =>
                            onUpdateTransaction(tx.id, {
                              personal_category: e.target
                                .value as PersonalCategory,
                            })
                          }
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:border-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500"
                        >
                          {PERSONAL_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {formatCategoryLabel(cat)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 pr-3">
                        <select
                          aria-label={`ITR tag for ${tx.merchant}`}
                          value={tx.itr_tag}
                          onChange={(e) =>
                            onUpdateTransaction(tx.id, {
                              itr_tag: e.target.value as ItrTag,
                            })
                          }
                          className="rounded-md border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:border-slate-400 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:border-zinc-500"
                        >
                          {ITR_TAGS.map((tag) => (
                            <option key={tag} value={tag}>
                              {formatCategoryLabel(tag)}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="whitespace-nowrap py-3 text-right">
                        <button
                          type="button"
                          onClick={() => onDeleteTransaction(tx.id)}
                          title="Remove transaction"
                          className="rounded-md border border-rose-200 px-2 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800/80 dark:text-rose-300 dark:hover:bg-rose-950/50"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination Footer */}
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-4 text-sm dark:border-zinc-800">
              <p className="text-xs font-medium text-slate-600 dark:text-zinc-300">
                Showing {startIndex + 1}–{endIndex} of{" "}
                {filteredTransactions.length}
              </p>

              <nav
                className="flex flex-wrap items-center gap-1.5"
                aria-label="Transaction pagination"
              >
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:disabled:border-zinc-800 dark:disabled:bg-zinc-800/60 dark:disabled:text-zinc-500"
                >
                  Prev
                </button>

                {paginationTokens.map((token, idx) =>
                  token === "ellipsis" ? (
                    <span
                      key={`ellipsis-${idx}`}
                      className="px-1.5 text-xs text-slate-400 dark:text-zinc-500"
                    >
                      …
                    </span>
                  ) : (
                    <button
                      key={token}
                      type="button"
                      onClick={() => setCurrentPage(token)}
                      aria-current={token === safePage ? "page" : undefined}
                      className={`min-w-8 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                        token === safePage
                          ? "bg-slate-900 text-white dark:bg-blue-600 dark:text-white"
                          : "border border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      }`}
                    >
                      {token}
                    </button>
                  )
                )}

                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800 dark:disabled:border-zinc-800 dark:disabled:bg-zinc-800/60 dark:disabled:text-zinc-500"
                >
                  Next
                </button>
              </nav>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
