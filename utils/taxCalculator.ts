import type { ParsedTransaction } from "@/lib/types";

export interface RegimeBreakdown {
  regime: "NEW" | "OLD";
  label: string;
  standardDeduction: number;
  deduction80C: number;
  deduction80D: number;
  deductionHRA: number;
  totalDeductions: number;
  taxableIncome: number;
  rawSlabTax: number;
  rebate87A: number;
  marginalRelief: number;
  slabTax: number;
  cess: number;
  totalTax: number;
  effectiveRate: number;
}

export interface TaxSummaryResult {
  activeMonths: number;
  canAnnualize: boolean;
  isAnnualized: boolean;
  multiplier: number;
  salaryIncome: number;
  dividendInterestIncome: number;
  otherCreditIncome: number;
  grossIncome: number;
  businessExpenses: number;
  grossReceipts: number;
  raw80C: number;
  raw80D: number;
  rawHRA: number;
  newRegime: RegimeBreakdown;
  oldRegime: RegimeBreakdown;
  recommendedRegime: "NEW" | "OLD" | "TIE";
  savings: number;
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Math.round(safe));
}

export function formatINRExact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function getIndianFinancialYear(dateStr: string): string {
  const match = dateStr.match(/^(\d{4})-(\d{2})-\d{2}$/);
  if (!match) return "Unknown FY";
  const year = Number(match[1]);
  const month = Number(match[2]);
  const startYear = month >= 4 ? year : year - 1;
  const endShort = String((startYear + 1) % 100).padStart(2, "0");
  return `FY ${startYear}-${endShort}`;
}

export function getAvailableFinancialYears(
  transactions: ParsedTransaction[]
): string[] {
  const fySet = new Set<string>();
  for (const tx of transactions) {
    const fy = getIndianFinancialYear(tx.date);
    if (fy !== "Unknown FY") {
      fySet.add(fy);
    }
  }
  return Array.from(fySet).sort((a, b) => b.localeCompare(a));
}

export function filterTransactionsByFinancialYear<T extends ParsedTransaction>(
  transactions: T[],
  selectedFy: string
): T[] {
  if (selectedFy === "ALL") return transactions;
  return transactions.filter(
    (tx) => getIndianFinancialYear(tx.date) === selectedFy
  );
}

function computeProgressiveSlabTax(
  taxableIncome: number,
  slabs: ReadonlyArray<{ upto: number; rate: number }>
): number {
  let remaining = Math.max(0, taxableIncome);
  let prevCap = 0;
  let tax = 0;

  for (const slab of slabs) {
    if (remaining <= 0) break;
    const width =
      slab.upto === Infinity ? remaining : Math.max(0, slab.upto - prevCap);
    const taxableInSlab = Math.min(remaining, width);
    tax += taxableInSlab * slab.rate;
    remaining -= taxableInSlab;
    prevCap = slab.upto;
  }

  return Math.round(tax);
}

const NEW_REGIME_SLABS = [
  { upto: 400_000, rate: 0 },
  { upto: 800_000, rate: 0.05 },
  { upto: 1_200_000, rate: 0.1 },
  { upto: 1_600_000, rate: 0.15 },
  { upto: 2_000_000, rate: 0.2 },
  { upto: 2_400_000, rate: 0.25 },
  { upto: Infinity, rate: 0.3 },
] as const;

const OLD_REGIME_SLABS = [
  { upto: 250_000, rate: 0 },
  { upto: 500_000, rate: 0.05 },
  { upto: 1_000_000, rate: 0.2 },
  { upto: Infinity, rate: 0.3 },
] as const;

export function calculateTaxComparison(
  transactions: ParsedTransaction[],
  annualize: boolean
): TaxSummaryResult {
  const monthSet = new Set<string>();
  let baseSalary = 0;
  let baseDivInt = 0;
  let baseOtherCredit = 0;
  let baseBusinessExp = 0;
  let base80C = 0;
  let base80D = 0;
  let baseHRA = 0;

  for (const tx of transactions) {
    if (tx.date && tx.date.length >= 7) {
      monthSet.add(tx.date.slice(0, 7));
    }

    if (tx.type === "CREDIT") {
      if (tx.personal_category === "Salary_Income") {
        baseSalary += tx.amount;
      } else if (tx.itr_tag === "Dividend_Interest") {
        baseDivInt += tx.amount;
      } else {
        baseOtherCredit += tx.amount;
      }
    } else if (tx.type === "DEBIT") {
      if (tx.itr_tag === "80C") base80C += tx.amount;
      else if (tx.itr_tag === "80D") base80D += tx.amount;
      else if (tx.itr_tag === "HRA") baseHRA += tx.amount;
      else if (tx.itr_tag === "Business_Expense") baseBusinessExp += tx.amount;
    }
  }

  const activeMonths = monthSet.size;
  const canAnnualize = activeMonths >= 1 && activeMonths < 12;
  const isAnnualized = annualize && canAnnualize;
  const multiplier = isAnnualized ? 12 / activeMonths : 1;

  const salaryIncome = Math.round(baseSalary * multiplier);
  const dividendInterestIncome = Math.round(baseDivInt * multiplier);
  const otherCreditIncome = Math.round(baseOtherCredit * multiplier);
  const grossIncome =
    salaryIncome + dividendInterestIncome + otherCreditIncome;
  const businessExpenses = Math.round(baseBusinessExp * multiplier);
  const grossReceipts = Math.max(0, grossIncome - businessExpenses);

  const raw80C = Math.round(base80C * multiplier);
  const raw80D = Math.round(base80D * multiplier);
  const rawHRA = Math.round(baseHRA * multiplier);

  // --- New Regime (FY 2025-26 / 2026-27) ---
  const newStdDed = Math.min(salaryIncome, 75_000);
  const newTotalDed = newStdDed;
  const newTaxable = Math.max(0, grossReceipts - newTotalDed);
  const newRawSlabTax = computeProgressiveSlabTax(newTaxable, NEW_REGIME_SLABS);

  let newRebate87A = 0;
  let newMarginalRelief = 0;
  let newSlabTax = newRawSlabTax;

  if (newTaxable <= 1_200_000) {
    newRebate87A = Math.min(newRawSlabTax, 60_000);
    newSlabTax = Math.max(0, newRawSlabTax - newRebate87A);
  } else {
    const excessOver12L = newTaxable - 1_200_000;
    if (newRawSlabTax > excessOver12L) {
      newMarginalRelief = Math.round(newRawSlabTax - excessOver12L);
      newSlabTax = Math.round(excessOver12L);
    }
  }

  const newCess = Math.round(newSlabTax * 0.04);
  const newTotalTax = Math.round(newSlabTax + newCess);
  const newEffectiveRate =
    grossReceipts > 0 ? (newTotalTax / grossReceipts) * 100 : 0;

  const newRegime: RegimeBreakdown = {
    regime: "NEW",
    label: "New Regime (FY 2025-26 / 2026-27)",
    standardDeduction: newStdDed,
    deduction80C: 0,
    deduction80D: 0,
    deductionHRA: 0,
    totalDeductions: newTotalDed,
    taxableIncome: newTaxable,
    rawSlabTax: newRawSlabTax,
    rebate87A: newRebate87A,
    marginalRelief: newMarginalRelief,
    slabTax: newSlabTax,
    cess: newCess,
    totalTax: newTotalTax,
    effectiveRate: newEffectiveRate,
  };

  // --- Old Regime ---
  const oldStdDed = Math.min(salaryIncome, 50_000);
  const old80C = Math.min(raw80C, 150_000);
  const old80D = Math.min(raw80D, 25_000);
  const oldHRA =
    salaryIncome > 0
      ? Math.min(rawHRA, Math.round(salaryIncome * 0.5))
      : Math.min(rawHRA, 60_000);
  const oldTotalDed = oldStdDed + old80C + old80D + oldHRA;
  const oldTaxable = Math.max(0, grossReceipts - oldTotalDed);
  const oldRawSlabTax = computeProgressiveSlabTax(oldTaxable, OLD_REGIME_SLABS);

  let oldRebate87A = 0;
  let oldSlabTax = oldRawSlabTax;
  if (oldTaxable <= 500_000) {
    oldRebate87A = Math.min(oldRawSlabTax, 12_500);
    oldSlabTax = Math.max(0, oldRawSlabTax - oldRebate87A);
  }

  const oldCess = Math.round(oldSlabTax * 0.04);
  const oldTotalTax = Math.round(oldSlabTax + oldCess);
  const oldEffectiveRate =
    grossReceipts > 0 ? (oldTotalTax / grossReceipts) * 100 : 0;

  const oldRegime: RegimeBreakdown = {
    regime: "OLD",
    label: "Old Regime",
    standardDeduction: oldStdDed,
    deduction80C: old80C,
    deduction80D: old80D,
    deductionHRA: oldHRA,
    totalDeductions: oldTotalDed,
    taxableIncome: oldTaxable,
    rawSlabTax: oldRawSlabTax,
    rebate87A: oldRebate87A,
    marginalRelief: 0,
    slabTax: oldSlabTax,
    cess: oldCess,
    totalTax: oldTotalTax,
    effectiveRate: oldEffectiveRate,
  };

  let recommendedRegime: "NEW" | "OLD" | "TIE" = "TIE";
  let savings = 0;
  if (newTotalTax < oldTotalTax) {
    recommendedRegime = "NEW";
    savings = oldTotalTax - newTotalTax;
  } else if (oldTotalTax < newTotalTax) {
    recommendedRegime = "OLD";
    savings = newTotalTax - oldTotalTax;
  }

  return {
    activeMonths,
    canAnnualize,
    isAnnualized,
    multiplier,
    salaryIncome,
    dividendInterestIncome,
    otherCreditIncome,
    grossIncome,
    businessExpenses,
    grossReceipts,
    raw80C,
    raw80D,
    rawHRA,
    newRegime,
    oldRegime,
    recommendedRegime,
    savings,
  };
}

export function escapeCsvCell(
  value: string | number | undefined | null
): string {
  const raw = value === undefined || value === null ? "" : String(value);
  const safeFormula = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safeFormula)) {
    return `"${safeFormula.replace(/"/g, '""')}"`;
  }
  return safeFormula;
}

export function buildCaReadyCsv(
  transactions: ParsedTransaction[],
  summary: TaxSummaryResult,
  selectedFy: string
): string {
  const lines: string[] = [];
  const pushRow = (cells: Array<string | number | undefined | null>) => {
    lines.push(cells.map(escapeCsvCell).join(","));
  };

  pushRow(["CredIT — CA-Ready ITR Summary & Transaction Ledger"]);
  pushRow(["Financial Year Scope", selectedFy === "ALL" ? "All Loaded" : selectedFy]);
  pushRow([
    "Annualization",
    summary.isAnnualized
      ? `Scaled x${Number(summary.multiplier.toFixed(2))} (${summary.activeMonths} active months)`
      : `Actual (${summary.activeMonths} active months)`,
  ]);
  pushRow([]);

  pushRow(["ITR INCOME & DEDUCTION OVERVIEW", "Amount (INR)"]);
  pushRow(["Salary Income", summary.salaryIncome]);
  pushRow(["Freelance & Other Credits", summary.otherCreditIncome]);
  pushRow(["Dividend & Bank Interest", summary.dividendInterestIncome]);
  pushRow(["Gross Income", summary.grossIncome]);
  pushRow(["Less: Business Expenses", summary.businessExpenses]);
  pushRow(["Gross Receipts (Net of Business Exp.)", summary.grossReceipts]);
  pushRow(["Raw 80C Investments", summary.raw80C]);
  pushRow(["Raw 80D Health Insurance/Checkups", summary.raw80D]);
  pushRow(["Raw HRA Rent Paid", summary.rawHRA]);
  pushRow([]);

  pushRow(["TAX REGIME COMPARISON", "New Regime (INR)", "Old Regime (INR)"]);
  pushRow([
    "Standard Deduction",
    summary.newRegime.standardDeduction,
    summary.oldRegime.standardDeduction,
  ]);
  pushRow(["Section 80C (Capped)", 0, summary.oldRegime.deduction80C]);
  pushRow(["Section 80D (Capped)", 0, summary.oldRegime.deduction80D]);
  pushRow(["HRA Exemption (Capped)", 0, summary.oldRegime.deductionHRA]);
  pushRow([
    "Total Deductions",
    summary.newRegime.totalDeductions,
    summary.oldRegime.totalDeductions,
  ]);
  pushRow([
    "Net Taxable Income",
    summary.newRegime.taxableIncome,
    summary.oldRegime.taxableIncome,
  ]);
  pushRow([
    "Base Slab Tax (Before Rebate)",
    summary.newRegime.rawSlabTax,
    summary.oldRegime.rawSlabTax,
  ]);
  pushRow([
    "Section 87A Rebate",
    summary.newRegime.rebate87A,
    summary.oldRegime.rebate87A,
  ]);
  pushRow([
    "Marginal Relief",
    summary.newRegime.marginalRelief,
    summary.oldRegime.marginalRelief,
  ]);
  pushRow([
    "Tax After Rebate",
    summary.newRegime.slabTax,
    summary.oldRegime.slabTax,
  ]);
  pushRow([
    "Health & Education Cess (4%)",
    summary.newRegime.cess,
    summary.oldRegime.cess,
  ]);
  pushRow([
    "Total Payable Tax",
    summary.newRegime.totalTax,
    summary.oldRegime.totalTax,
  ]);
  pushRow([
    "Recommended Regime",
    summary.recommendedRegime === "TIE"
      ? "Tie"
      : `${summary.recommendedRegime} Regime (Saves INR ${summary.savings})`,
  ]);
  pushRow([]);

  pushRow([
    "Date",
    "Merchant",
    "Type",
    "Amount (INR)",
    "Personal Category",
    "ITR Tag",
    "Reference No.",
    "Reasoning",
  ]);
  for (const tx of transactions) {
    pushRow([
      tx.date,
      tx.merchant,
      tx.type,
      tx.amount.toFixed(2),
      tx.personal_category,
      tx.itr_tag,
      tx.ref_no ?? "",
      tx.reasoning ?? "",
    ]);
  }

  return `\uFEFF${lines.join("\r\n")}`;
}
