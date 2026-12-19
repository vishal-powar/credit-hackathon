import type { ParsedTransaction } from "./types";

export interface StoredTransaction extends ParsedTransaction {
  id: string;
}

export interface MergeTransactionsResult {
  merged: StoredTransaction[];
  addedCount: number;
  skippedCount: number;
}

const STRIP_MERCHANT_TOKENS = new Set([
  "mr",
  "mrs",
  "ms",
  "dr",
  "shri",
  "upi",
  "neft",
  "imps",
  "rtgs",
  "ach",
  "ecs",
  "pos",
  "billpay",
  "intpd",
  "int",
  "cr",
]);

export function normalizeMerchantKey(merchant: string): string {
  const lowered = merchant.toLowerCase().replace(/\bm\/s\b/g, " ");
  const tokens = lowered
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter((token) => token.length > 0 && !STRIP_MERCHANT_TOKENS.has(token));

  const joined = tokens.join("");
  if (joined.length > 0) {
    return joined.slice(0, 6);
  }

  return merchant
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 6);
}

export function normalizeRefNo(refNo?: string): string {
  if (!refNo) return "";
  return refNo.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function getTransactionFingerprint(tx: ParsedTransaction): string {
  const amountKey = Number.isFinite(tx.amount) ? tx.amount.toFixed(2) : "0.00";
  const merchantKey = normalizeMerchantKey(tx.merchant);
  return `${tx.date}|${amountKey}|${tx.type}|${merchantKey}`;
}

function createStableId(
  tx: ParsedTransaction,
  usedIds: Set<string>
): string {
  const fp = getTransactionFingerprint(tx);
  const normRef = normalizeRefNo(tx.ref_no);
  const base = normRef ? `${fp}|${normRef}` : fp;
  const safeBase = base.replace(/[^a-zA-Z0-9._|-]/g, "_");

  if (!usedIds.has(safeBase)) {
    usedIds.add(safeBase);
    return safeBase;
  }

  let suffix = 2;
  while (usedIds.has(`${safeBase}#${suffix}`)) {
    suffix++;
  }
  const uniqueId = `${safeBase}#${suffix}`;
  usedIds.add(uniqueId);
  return uniqueId;
}

export function ensureTransactionIds(
  transactions: ParsedTransaction[]
): StoredTransaction[] {
  const usedIds = new Set<string>();
  return transactions.map((tx) => {
    const existingId =
      typeof tx.id === "string" && tx.id.trim().length > 0
        ? tx.id.trim()
        : null;
    if (existingId && !usedIds.has(existingId)) {
      usedIds.add(existingId);
      return { ...tx, id: existingId };
    }
    return { ...tx, id: createStableId(tx, usedIds) };
  });
}

export function sortTransactionsNewestFirst<T extends ParsedTransaction>(
  transactions: T[]
): T[] {
  return [...transactions].sort((a, b) => {
    const dateCmp = b.date.localeCompare(a.date);
    if (dateCmp !== 0) return dateCmp;
    const amountCmp = b.amount - a.amount;
    if (amountCmp !== 0) return amountCmp;
    return a.merchant.localeCompare(b.merchant);
  });
}

export function mergeAndDedupeTransactions(
  existing: ParsedTransaction[],
  incoming: ParsedTransaction[]
): MergeTransactionsResult {
  const normalizedExisting = ensureTransactionIds(existing);
  const usedIds = new Set<string>(normalizedExisting.map((t) => t.id));
  const seenByFingerprint = new Map<string, StoredTransaction[]>();

  for (const tx of normalizedExisting) {
    const fp = getTransactionFingerprint(tx);
    const bucket = seenByFingerprint.get(fp) ?? [];
    bucket.push(tx);
    seenByFingerprint.set(fp, bucket);
  }

  const merged: StoredTransaction[] = [...normalizedExisting];
  let addedCount = 0;
  let skippedCount = 0;

  for (const tx of incoming) {
    const fp = getTransactionFingerprint(tx);
    const incomingRef = normalizeRefNo(tx.ref_no);
    const bucket = seenByFingerprint.get(fp) ?? [];

    const isDuplicate = bucket.some((prev) => {
      const prevRef = normalizeRefNo(prev.ref_no);
      // Preserve distinct same-day repeat transactions when BOTH have different non-empty ref_no values.
      if (prevRef && incomingRef && prevRef !== incomingRef) {
        return false;
      }
      return true;
    });

    if (isDuplicate) {
      skippedCount++;
      continue;
    }

    const stored: StoredTransaction = {
      ...tx,
      id:
        typeof tx.id === "string" &&
        tx.id.trim().length > 0 &&
        !usedIds.has(tx.id.trim())
          ? (() => {
              const id = tx.id!.trim();
              usedIds.add(id);
              return id;
            })()
          : createStableId(tx, usedIds),
    };

    bucket.push(stored);
    seenByFingerprint.set(fp, bucket);
    merged.push(stored);
    addedCount++;
  }

  return {
    merged: sortTransactionsNewestFirst(merged),
    addedCount,
    skippedCount,
  };
}

export function getTransactionsStorageKey(email?: string | null): string {
  const normalized = email?.trim().toLowerCase() || "guest";
  return `credit_tx_${normalized}`;
}

export function loadStoredTransactions(storageKey: string): StoredTransaction[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return sortTransactionsNewestFirst(
      ensureTransactionIds(parsed as ParsedTransaction[])
    );
  } catch {
    return [];
  }
}

export function saveStoredTransactions(
  storageKey: string,
  transactions: StoredTransaction[]
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(transactions));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearStoredTransactions(storageKey: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(storageKey);
  } catch {
    // Ignore storage errors gracefully
  }
}
