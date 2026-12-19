"use client";

import { useMemo, useState } from "react";
import type { StoredTransaction } from "@/lib/transactions";
import {
  buildCaReadyCsv,
  calculateTaxComparison,
  filterTransactionsByFinancialYear,
  formatINR,
  getAvailableFinancialYears,
  type RegimeBreakdown,
} from "@/utils/taxCalculator";

interface ItrSummaryTabProps {
  transactions: StoredTransaction[];
}

function formatCompactINR(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 100_000) {
    return `₹${(amount / 100_000).toFixed(abs >= 1_000_000 ? 1 : 2).replace(/\.00$/, "")}L`;
  }
  if (abs >= 1_000) {
    return `₹${(amount / 1_000).toFixed(abs >= 10_000 ? 0 : 1).replace(/\.0$/, "")}k`;
  }
  return `₹${Math.round(amount)}`;
}

function PayableTaxComparisonChart({
  grossReceipts,
  newRegime,
  oldRegime,
  recommendedRegime,
  savings,
}: {
  grossReceipts: number;
  newRegime: RegimeBreakdown;
  oldRegime: RegimeBreakdown;
  recommendedRegime: "NEW" | "OLD" | "TIE";
  savings: number;
}) {
  const rawMax = Math.max(newRegime.totalTax, oldRegime.totalTax);
  const scaleStep = rawMax <= 10_000 ? 2_500 : rawMax <= 100_000 ? 25_000 : 50_000;
  const maxScale =
    rawMax <= 0 ? 10_000 : Math.ceil(rawMax / scaleStep) * scaleStep;

  const chartTop = 26;
  const chartBottom = 178;
  const chartHeight = chartBottom - chartTop;
  const ticks = [0, 0.33, 0.67, 1];

  const bars = [
    {
      key: "NEW" as const,
      title: "New Regime",
      x: 112,
      breakdown: newRegime,
      slabFill: "#3b82f6",
      cessFill: "#93c5fd",
      isLowest: recommendedRegime === "NEW",
    },
    {
      key: "OLD" as const,
      title: "Old Regime",
      x: 236,
      breakdown: oldRegime,
      slabFill: "#10b981",
      cessFill: "#6ee7b7",
      isLowest: recommendedRegime === "OLD",
    },
  ];

  const splitRows = [
    {
      label: "New Regime",
      breakdown: newRegime,
      taxableColor: "bg-blue-500",
      deductionColor: "bg-emerald-500",
    },
    {
      label: "Old Regime",
      breakdown: oldRegime,
      taxableColor: "bg-indigo-500",
      deductionColor: "bg-emerald-500",
    },
  ];

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-zinc-700/90 dark:bg-zinc-900">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Left: SVG Stacked Vertical Bars */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
                Payable Tax Comparison
              </h3>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Slab Tax stacked with 4% Health &amp; Education Cess
              </p>
            </div>
            <div className="flex items-center gap-3 text-xs text-slate-600 dark:text-zinc-300">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-500" />
                Slab Tax
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-xs bg-blue-300" />
                4% Cess
              </span>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-zinc-800 dark:bg-zinc-800/55">
            <svg
              viewBox="0 0 360 238"
              className="h-60 w-full"
              role="img"
              aria-label="Payable tax comparison bar chart between New and Old tax regimes"
            >
              {/* Dashed Horizontal Gridlines */}
              {ticks.map((ratio, idx) => {
                const y = chartBottom - ratio * chartHeight;
                const val = maxScale * ratio;
                return (
                  <g key={idx}>
                    <line
                      x1="56"
                      y1={y}
                      x2="344"
                      y2={y}
                      className="stroke-slate-300 dark:stroke-zinc-700"
                      strokeDasharray={ratio === 0 ? undefined : "4 4"}
                      strokeWidth="1"
                    />
                    <text
                      x="50"
                      y={y + 4}
                      textAnchor="end"
                      className="fill-slate-500 text-[10px] dark:fill-zinc-400"
                    >
                      {formatCompactINR(val)}
                    </text>
                  </g>
                );
              })}

              {/* Stacked Bars */}
              {bars.map((bar) => {
                const barWidth = 56;
                const totalHeight =
                  maxScale > 0
                    ? (bar.breakdown.totalTax / maxScale) * chartHeight
                    : 0;
                const slabHeight =
                  maxScale > 0
                    ? (bar.breakdown.slabTax / maxScale) * chartHeight
                    : 0;
                const cessHeight = Math.max(0, totalHeight - slabHeight);

                const slabY = chartBottom - slabHeight;
                const cessY = slabY - cessHeight;
                const topY = Math.min(slabY, cessY);

                return (
                  <g key={bar.key}>
                    {slabHeight > 0 && (
                      <rect
                        x={bar.x}
                        y={slabY}
                        width={barWidth}
                        height={slabHeight}
                        rx="3"
                        fill={bar.slabFill}
                      />
                    )}
                    {cessHeight > 0 && (
                      <rect
                        x={bar.x}
                        y={cessY}
                        width={barWidth}
                        height={cessHeight}
                        rx="3"
                        fill={bar.cessFill}
                      />
                    )}
                    {bar.breakdown.totalTax === 0 && (
                      <rect
                        x={bar.x}
                        y={chartBottom - 3}
                        width={barWidth}
                        height="3"
                        rx="1.5"
                        fill={bar.slabFill}
                      />
                    )}

                    {/* Value Label Above Bar */}
                    <text
                      x={bar.x + barWidth / 2}
                      y={Math.max(14, topY - 7)}
                      textAnchor="middle"
                      className="fill-slate-900 text-[11px] font-bold dark:fill-zinc-100"
                    >
                      {formatINR(bar.breakdown.totalTax)}
                    </text>

                    {/* Regime Name + Effective Rate */}
                    <text
                      x={bar.x + barWidth / 2}
                      y={chartBottom + 18}
                      textAnchor="middle"
                      className="fill-slate-800 text-[11px] font-semibold dark:fill-zinc-100"
                    >
                      {bar.title}
                    </text>
                    <text
                      x={bar.x + barWidth / 2}
                      y={chartBottom + 33}
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px] dark:fill-zinc-400"
                    >
                      Eff. {bar.breakdown.effectiveRate.toFixed(1)}%
                    </text>

                    {bar.isLowest && (
                      <g>
                        <rect
                          x={bar.x - 6}
                          y={chartBottom + 38}
                          width={barWidth + 12}
                          height="17"
                          rx="8.5"
                          className="fill-emerald-600 dark:fill-emerald-400"
                        />
                        <text
                          x={bar.x + barWidth / 2}
                          y={chartBottom + 50}
                          textAnchor="middle"
                          className="fill-white text-[9.5px] font-extrabold dark:fill-slate-950"
                        >
                          Lowest Tax
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Right: Taxable Income vs. Deductions Split Bars */}
        <div className="flex flex-col justify-between">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
              Taxable Income vs. Deductions
            </h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              How deductions reduce Gross Receipts ({formatINR(grossReceipts)}) under each regime
            </p>

            <div className="mt-5 space-y-5">
              {splitRows.map((row) => {
                const base = Math.max(grossReceipts, 1);
                const dedPct = Math.min(
                  100,
                  (row.breakdown.totalDeductions / base) * 100
                );
                const taxPct = Math.min(
                  100 - dedPct,
                  (row.breakdown.taxableIncome / base) * 100
                );

                return (
                  <div
                    key={row.label}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 dark:border-zinc-800 dark:bg-zinc-800/55"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="font-semibold text-slate-900 dark:text-zinc-100">
                        {row.label}
                      </span>
                      <span className="text-xs text-slate-600 dark:text-zinc-300">
                        Taxable:{" "}
                        <strong className="text-slate-900 dark:text-zinc-100">
                          {formatINR(row.breakdown.taxableIncome)}
                        </strong>
                      </span>
                    </div>

                    <div className="mt-2.5 flex h-4 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-700">
                      {dedPct > 0 && (
                        <div
                          className={`${row.deductionColor} h-full transition-all`}
                          style={{ width: `${dedPct}%` }}
                          title={`Deductions: ${formatINR(row.breakdown.totalDeductions)} (${dedPct.toFixed(1)}%)`}
                        />
                      )}
                      {taxPct > 0 && (
                        <div
                          className={`${row.taxableColor} h-full transition-all`}
                          style={{ width: `${taxPct}%` }}
                          title={`Taxable Income: ${formatINR(row.breakdown.taxableIncome)} (${taxPct.toFixed(1)}%)`}
                        />
                      )}
                    </div>

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                        Deductions: {formatINR(row.breakdown.totalDeductions)} (
                        {dedPct.toFixed(1)}%)
                      </span>
                      <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-zinc-300">
                        <span
                          className={`h-2 w-2 rounded-full ${row.taxableColor}`}
                        />
                        Taxable: {taxPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700 dark:border-zinc-700/80 dark:bg-zinc-800/70 dark:text-zinc-300">
            {recommendedRegime === "NEW"
              ? `New Regime wins by ${formatINR(savings)}: wider slab brackets${newRegime.rebate87A > 0 ? " and Sec. 87A rebate" : ""} outweigh Old Regime's ${formatINR(oldRegime.totalDeductions)} in deductions.`
              : recommendedRegime === "OLD"
                ? `Old Regime wins by ${formatINR(savings)}: ${formatINR(oldRegime.totalDeductions)} in total deductions (Std. Ded + 80C + 80D + HRA) lowers taxable income enough to beat New Regime slabs.`
                : "Both regimes produce the exact same tax liability for the current transactions."}
          </p>
        </div>
      </div>
    </section>
  );
}

function RegimeCard({
  breakdown,
  isRecommended,
}: {
  breakdown: RegimeBreakdown;
  isRecommended: boolean;
}) {
  return (
    <div
      className={`rounded-2xl border p-5 shadow-xs transition ${
        isRecommended
          ? "border-emerald-500 bg-emerald-50/50 ring-1 ring-emerald-500/30 dark:border-emerald-400/90 dark:bg-emerald-950/35 dark:ring-1 dark:ring-emerald-400/40"
          : "border-slate-200 bg-white dark:border-zinc-700/90 dark:bg-zinc-900"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
          {breakdown.label}
        </h3>
        {isRecommended && (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-600 px-3 py-1 text-xs font-bold text-white shadow-xs dark:bg-emerald-400 dark:text-slate-950">
            ★ Recommended
          </span>
        )}
      </div>

      <dl className="mt-4 space-y-2 text-sm">
        <div className="flex justify-between gap-2">
          <dt className="text-slate-600 dark:text-zinc-300">
            Standard Deduction
          </dt>
          <dd className="font-medium text-slate-900 dark:text-zinc-100">
            {formatINR(breakdown.standardDeduction)}
          </dd>
        </div>

        {breakdown.regime === "OLD" && (
          <>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-zinc-300">
                Section 80C (max ₹1.5L)
              </dt>
              <dd className="font-medium text-slate-900 dark:text-zinc-100">
                {formatINR(breakdown.deduction80C)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-zinc-300">
                Section 80D (max ₹25k)
              </dt>
              <dd className="font-medium text-slate-900 dark:text-zinc-100">
                {formatINR(breakdown.deduction80D)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-zinc-300">
                HRA Exemption (capped)
              </dt>
              <dd className="font-medium text-slate-900 dark:text-zinc-100">
                {formatINR(breakdown.deductionHRA)}
              </dd>
            </div>
          </>
        )}

        <div className="flex justify-between gap-2 border-t border-slate-200 pt-2 dark:border-zinc-700/80">
          <dt className="font-medium text-slate-700 dark:text-zinc-200">
            Total Deductions
          </dt>
          <dd className="font-semibold text-slate-900 dark:text-zinc-100">
            {formatINR(breakdown.totalDeductions)}
          </dd>
        </div>

        <div className="flex justify-between gap-2">
          <dt className="font-medium text-slate-700 dark:text-zinc-200">
            Net Taxable Income
          </dt>
          <dd className="font-semibold text-slate-900 dark:text-zinc-100">
            {formatINR(breakdown.taxableIncome)}
          </dd>
        </div>

        <div className="flex justify-between gap-2">
          <dt className="text-slate-600 dark:text-zinc-300">Base Slab Tax</dt>
          <dd className="font-medium text-slate-900 dark:text-zinc-100">
            {formatINR(breakdown.rawSlabTax)}
          </dd>
        </div>

        {breakdown.rebate87A > 0 && (
          <div className="flex justify-between gap-2 text-emerald-700 dark:text-emerald-400">
            <dt className="font-medium">Sec. 87A Rebate</dt>
            <dd className="font-semibold">-{formatINR(breakdown.rebate87A)}</dd>
          </div>
        )}

        {breakdown.marginalRelief > 0 && (
          <div className="flex justify-between gap-2 text-emerald-700 dark:text-emerald-400">
            <dt className="font-medium">Marginal Relief</dt>
            <dd className="font-semibold">
              -{formatINR(breakdown.marginalRelief)}
            </dd>
          </div>
        )}

        <div className="flex justify-between gap-2">
          <dt className="text-slate-600 dark:text-zinc-300">
            Health &amp; Ed. Cess (4%)
          </dt>
          <dd className="font-medium text-slate-900 dark:text-zinc-100">
            {formatINR(breakdown.cess)}
          </dd>
        </div>

        <div className="flex items-baseline justify-between gap-2 border-t border-slate-200 pt-3 dark:border-zinc-700">
          <dt className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            Total Payable Tax
          </dt>
          <dd className="text-right">
            <span className="text-xl font-bold text-slate-900 dark:text-white">
              {formatINR(breakdown.totalTax)}
            </span>
            <span className="block text-xs text-slate-500 dark:text-zinc-400">
              Effective rate: {breakdown.effectiveRate.toFixed(1)}%
            </span>
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function ItrSummaryTab({ transactions }: ItrSummaryTabProps) {
  const availableFys = useMemo(
    () => getAvailableFinancialYears(transactions),
    [transactions]
  );

  // Default to latest FY when multiple FYs exist, or ALL when <= 1 FY.
  const [selectedFy, setSelectedFy] = useState<string>("AUTO");
  const [annualize, setAnnualize] = useState<boolean>(true);

  const effectiveFy = useMemo(() => {
    if (selectedFy === "ALL") return "ALL";
    if (selectedFy !== "AUTO" && availableFys.includes(selectedFy)) {
      return selectedFy;
    }
    return availableFys.length > 1 ? availableFys[0] : "ALL";
  }, [selectedFy, availableFys]);

  const fyTransactions = useMemo(
    () => filterTransactionsByFinancialYear(transactions, effectiveFy),
    [transactions, effectiveFy]
  );

  const summary = useMemo(
    () => calculateTaxComparison(fyTransactions, annualize),
    [fyTransactions, annualize]
  );

  function handleExportCsv() {
    const csvContent = buildCaReadyCsv(fyTransactions, summary, effectiveFy);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const slug =
      effectiveFy === "ALL"
        ? "all"
        : effectiveFy.toLowerCase().replace(/\s+/g, "_");
    link.href = url;
    link.download = `credit_itr_summary_${slug}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const multiplierLabel = summary.canAnnualize
    ? `Annualize (×${Number((12 / summary.activeMonths).toFixed(1))})`
    : "Full Year (12m)";

  return (
    <div className="space-y-6">
      {/* Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">
            ITR &amp; Tax Regime Optimizer
          </h2>
          <p className="text-sm text-slate-600 dark:text-zinc-300">
            Deterministic FY 2025-26 / 2026-27 Old vs. New Regime comparison with Sec. 87A rebate.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700 dark:text-zinc-200">
            <span>FY</span>
            <select
              value={effectiveFy}
              onChange={(e) => setSelectedFy(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500/30 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              <option value="ALL">All Loaded</option>
              {availableFys.map((fy) => (
                <option key={fy} value={fy}>
                  {fy}
                </option>
              ))}
            </select>
          </label>

          <button
            type="button"
            role="switch"
            aria-checked={summary.isAnnualized}
            disabled={!summary.canAnnualize}
            onClick={() => setAnnualize((prev) => !prev)}
            className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition ${
              !summary.canAnnualize
                ? "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400"
                : summary.isAnnualized
                  ? "border-blue-500 bg-blue-50 text-blue-800 dark:border-blue-500 dark:bg-blue-950/60 dark:text-blue-200"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
            }`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                summary.isAnnualized
                  ? "bg-blue-600 dark:bg-blue-400"
                  : "bg-slate-400 dark:bg-zinc-500"
              }`}
            />
            <span>{multiplierLabel}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-500"
          >
            Export CSV
          </button>
        </div>
      </div>

      {/* Recommended Regime Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-emerald-500/40 bg-gradient-to-r from-emerald-600 via-emerald-600 to-teal-600 p-6 text-white shadow-md dark:border-emerald-400/70 dark:from-emerald-950 dark:via-teal-950/90 dark:to-slate-900 dark:ring-1 dark:ring-emerald-400/40">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold tracking-wide text-emerald-800 uppercase shadow-xs dark:bg-emerald-400 dark:text-slate-950">
              ★ Recommended Regime
            </span>
            {summary.recommendedRegime === "TIE" ? (
              <p className="mt-3 text-xl font-bold tracking-tight text-white">
                Both regimes result in identical payable tax ({formatINR(summary.newRegime.totalTax)}).
              </p>
            ) : (
              <p className="mt-3 text-xl font-bold tracking-tight text-white">
                {summary.recommendedRegime === "NEW"
                  ? "New Tax Regime"
                  : "Old Tax Regime"}{" "}
                saves you{" "}
                <span className="underline decoration-emerald-200 decoration-2 underline-offset-4 dark:text-emerald-300 dark:decoration-emerald-400">
                  {formatINR(summary.savings)}
                </span>{" "}
                in estimated annual tax
              </p>
            )}
            <p className="mt-1.5 text-xs text-emerald-50 dark:text-zinc-300">
              Based on {fyTransactions.length} transactions across{" "}
              {summary.activeMonths} active month
              {summary.activeMonths === 1 ? "" : "s"}
              {summary.isAnnualized
                ? ` (annualized ×${Number(summary.multiplier.toFixed(2))} before statutory caps)`
                : " (actual figures)"}
              .
            </p>
          </div>

          {summary.recommendedRegime !== "TIE" && (
            <div className="rounded-xl border border-white/25 bg-white/15 px-4 py-3 text-right backdrop-blur-xs dark:border-emerald-400/50 dark:bg-emerald-400/15">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-50 dark:text-emerald-200">
                Estimated Savings
              </p>
              <p className="mt-0.5 text-2xl font-extrabold tabular-nums text-white dark:text-emerald-300">
                {formatINR(summary.savings)}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Reconciled Income & Deduction Overview Grid */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-zinc-700/90 dark:bg-zinc-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            Income &amp; Deductions Overview
          </h3>
          <span className="text-sm font-semibold text-slate-800 dark:text-zinc-200">
            Gross Receipts: {formatINR(summary.grossReceipts)}
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-zinc-700/70 dark:bg-zinc-800/55">
            <p className="text-xs text-slate-500 dark:text-zinc-400">Salary</p>
            <p className="mt-1 text-sm font-bold text-slate-900 dark:text-zinc-100">
              {formatINR(summary.salaryIncome)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-zinc-700/70 dark:bg-zinc-800/55">
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Freelance &amp; Other
            </p>
            <p className="mt-1 text-sm font-bold text-slate-900 dark:text-zinc-100">
              {formatINR(summary.otherCreditIncome)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-zinc-700/70 dark:bg-zinc-800/55">
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Interest &amp; Div.
            </p>
            <p className="mt-1 text-sm font-bold text-slate-900 dark:text-zinc-100">
              {formatINR(summary.dividendInterestIncome)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-zinc-700/70 dark:bg-zinc-800/55">
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              Business Exp.
            </p>
            <p className="mt-1 text-sm font-bold text-rose-600 dark:text-rose-400">
              -{formatINR(summary.businessExpenses)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-zinc-700/70 dark:bg-zinc-800/55">
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              80C (Raw)
            </p>
            <p className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-400">
              {formatINR(summary.raw80C)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-zinc-700/70 dark:bg-zinc-800/55">
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              80D (Raw)
            </p>
            <p className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-400">
              {formatINR(summary.raw80D)}
            </p>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/80 p-3 dark:border-zinc-700/70 dark:bg-zinc-800/55">
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              HRA (Raw)
            </p>
            <p className="mt-1 text-sm font-bold text-emerald-700 dark:text-emerald-400">
              {formatINR(summary.rawHRA)}
            </p>
          </div>
        </div>
      </section>

      {/* Pure SVG Payable Tax Comparison Chart */}
      <PayableTaxComparisonChart
        grossReceipts={summary.grossReceipts}
        newRegime={summary.newRegime}
        oldRegime={summary.oldRegime}
        recommendedRegime={summary.recommendedRegime}
        savings={summary.savings}
      />

      {/* Side-by-Side Regime Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <RegimeCard
          breakdown={summary.newRegime}
          isRecommended={summary.recommendedRegime === "NEW"}
        />
        <RegimeCard
          breakdown={summary.oldRegime}
          isRecommended={summary.recommendedRegime === "OLD"}
        />
      </div>

      {/* Mandatory Disclaimer Footer */}
      <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-400">
        Disclaimer: Informational tool for expense tracking and tax regime
        comparison; not certified financial or tax advice. Verify final tax
        filings with a Chartered Accountant.
      </p>
    </div>
  );
}
