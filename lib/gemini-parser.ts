import { GoogleGenAI, Type, type Schema } from "@google/genai";
import {
  ITR_TAGS,
  PERSONAL_CATEGORIES,
  TRANSACTION_TYPES,
  type ItrTag,
  type ParsedTransaction,
  type PersonalCategory,
  type PdfStatementExtractionResult,
  type TransactionType,
} from "./types";

const DEFAULT_MODEL_PRIORITY = [
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.1-flash-lite",
] as const;

const TRANSIENT_STATUS_CODES = new Set([429, 500, 503, 504]);
const FALLBACK_DELAY_MS = 800;
const MAX_OUTPUT_TOKENS = 8192;

export class GeminiParseError extends Error {
  status: number;

  constructor(message: string, status = 502) {
    super(message);
    this.name = "GeminiParseError";
    this.status = status;
  }
}

export const TRANSACTION_ITEM_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    date: {
      type: Type.STRING,
      description: "Transaction date in strict YYYY-MM-DD format",
    },
    merchant: {
      type: Type.STRING,
      description:
        "Clean canonical merchant/payee name without honorifics (Mr./Mrs./Ms./M/s/Dr.) or banking rail prefixes (UPI-/NEFT-/IMPS-/RTGS-/ACH-); always use 'Savings Bank Interest' for savings account interest credits",
    },
    amount: {
      type: Type.NUMBER,
      description: "Positive numeric transaction amount in INR",
    },
    type: {
      type: Type.STRING,
      enum: [...TRANSACTION_TYPES],
    },
    personal_category: {
      type: Type.STRING,
      enum: [...PERSONAL_CATEGORIES],
    },
    itr_tag: {
      type: Type.STRING,
      enum: [...ITR_TAGS],
    },
    ref_no: {
      type: Type.STRING,
      description:
        "Optional UPI Ref, UTR, NEFT/IMPS reference, or bank transaction reference number if present",
    },
    reasoning: {
      type: Type.STRING,
      description: "Brief 5-word reason for personal_category and itr_tag",
    },
  },
  required: [
    "date",
    "merchant",
    "amount",
    "type",
    "personal_category",
    "itr_tag",
  ],
};

export const TRANSACTION_SCHEMA: Schema = {
  type: Type.ARRAY,
  items: TRANSACTION_ITEM_SCHEMA,
};

export const PDF_STATEMENT_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    is_bank_statement: {
      type: Type.BOOLEAN,
      description:
        "True only if the PDF is a real bank account statement, credit card statement, or financial transaction ledger.",
    },
    rejection_reason: {
      type: Type.STRING,
      description:
        "Short user-friendly explanation when is_bank_statement is false (e.g., resume, article, blank/unreadable, or password-protected PDF).",
    },
    transactions: TRANSACTION_SCHEMA,
  },
  required: ["is_bank_statement", "transactions"],
};

const DOMAIN_TAGGING_RULES = `
You are an expert Indian personal finance and Income Tax (ITR) transaction parser.
Follow these strict rules for every extracted transaction:
1. IGNORE non-transactions completely: skip OTPs, login/security alerts, credit-card bill due reminders, promotional messages, balance inquiries, and failed/declined/reversed transactions. If no valid completed financial transactions exist, return an empty array [].
2. DATE: Convert every transaction date into strict YYYY-MM-DD format.
3. MERCHANT NORMALIZATION:
   - Strip honorifics/titles (Mr., Mrs., Ms., Dr., Shri, M/s) and banking rail prefixes (UPI-, NEFT-, IMPS-, RTGS-, ACH-, ECS-, POS-, BILLPAY-).
   - Keep the merchant/payee name clean and human-readable (e.g., "Swiggy", "Rajesh Kulkarni", "LIC of India", "TechVista Solutions Pvt Ltd").
   - ALWAYS name savings bank account interest credits exactly "Savings Bank Interest".
4. REFERENCE NUMBER (ref_no): Extract any UPI Ref, UTR, IMPS/NEFT reference, policy/bill ref, or bank reference number if present. Omit or leave empty if none is present.
5. PERSONAL CATEGORY (personal_category):
   - "Salary_Income": ONLY for employer salary credits. Freelance, consulting, or client invoice credits MUST use "Other".
   - "Investment_Tax": PPF, EPF, ELSS, LIC, NSC, NPS, mutual funds, tax-saver FDs, health/life insurance, or advance tax payments.
   - "Food", "Travel", "Entertainment", "Lifestyle", "Bills", "Other": assign the most accurate personal category.
6. INDIAN ITR TAG (itr_tag):
   - "80C": ONLY for PPF, EPF, ELSS, LIC, NSC, tax-saver FD, or NPS contributions.
   - "80D": ONLY for health insurance premiums (e.g., Star Health, HDFC Ergo, Niva Bupa) or explicitly labeled preventive health checkups. Do NOT tag routine pharmacy/medicine orders (e.g., Apollo Pharmacy) as 80D unless explicitly labeled as a preventive health checkup.
   - "HRA": House rent payments to a landlord.
   - "Business_Expense": Cloud hosting, SaaS, software subscriptions, domains, API charges, or work tools (e.g., AWS, Figma, GitHub, Google Workspace).
   - "Dividend_Interest": Savings bank interest, FD interest, or stock/mutual fund dividend credits.
   - "None": All other personal expenses, salary credits, and freelance income credits.
7. AMOUNT: Always return a positive number in INR (never negative, no currency symbols or commas).
`.trim();

function getModelPriorityList(): string[] {
  const envModel = process.env.GEMINI_MODEL?.trim();
  const models: string[] = [];
  if (envModel) {
    models.push(envModel);
  }
  for (const model of DEFAULT_MODEL_PRIORITY) {
    if (!models.includes(model)) {
      models.push(model);
    }
  }
  return models;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiParseError(
      "GEMINI_API_KEY is not configured on the server.",
      500
    );
  }
  return new GoogleGenAI({ apiKey });
}

function extractHttpStatus(err: unknown): number | null {
  if (!err || typeof err !== "object") return null;
  const record = err as Record<string, unknown>;

  const directStatus = record.status ?? record.statusCode ?? record.code;
  if (typeof directStatus === "number" && Number.isInteger(directStatus)) {
    return directStatus;
  }

  const nestedError = record.error;
  if (nestedError && typeof nestedError === "object") {
    const nestedCode = (nestedError as Record<string, unknown>).code ??
      (nestedError as Record<string, unknown>).status;
    if (typeof nestedCode === "number" && Number.isInteger(nestedCode)) {
      return nestedCode;
    }
  }

  const message =
    typeof record.message === "string" ? record.message : String(err);
  const match = message.match(/\b(429|500|503|504)\b/);
  if (match) {
    return Number(match[1]);
  }
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface GenerateFallbackParams {
  contents: Parameters<GoogleGenAI["models"]["generateContent"]>[0]["contents"];
  responseSchema: Schema;
  systemInstruction?: string;
}

export async function generateWithFallback(
  params: GenerateFallbackParams
): Promise<string> {
  const ai = getGeminiClient();
  const models = getModelPriorityList();
  let lastError: unknown = null;

  for (let i = 0; i < models.length; i++) {
    const model = models[i];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: params.contents,
        config: {
          responseMimeType: "application/json",
          responseSchema: params.responseSchema,
          maxOutputTokens: MAX_OUTPUT_TOKENS,
          ...(params.systemInstruction
            ? { systemInstruction: params.systemInstruction }
            : {}),
        },
      });

      const text = response.text?.trim();
      if (!text) {
        throw new GeminiParseError(
          `Model ${model} returned an empty response.`,
          502
        );
      }
      return text;
    } catch (err) {
      lastError = err;
      const status = extractHttpStatus(err);
      const isTransient = status !== null && TRANSIENT_STATUS_CODES.has(status);
      const nextModel = models[i + 1];

      if (isTransient && nextModel) {
        console.warn(
          `[Gemini Fallback] ${model} failed with ${status}, switching to ${nextModel}...`
        );
        await sleep(FALLBACK_DELAY_MS);
        continue;
      }

      throw err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new GeminiParseError("All Gemini fallback models failed.", 502);
}

function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split("-").map(Number);
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

const VALID_TYPES = new Set<string>(TRANSACTION_TYPES);
const VALID_CATEGORIES = new Set<string>(PERSONAL_CATEGORIES);
const VALID_ITR_TAGS = new Set<string>(ITR_TAGS);

export function sanitizeParsedTransactions(raw: unknown): ParsedTransaction[] {
  if (!Array.isArray(raw)) return [];

  const sanitized: ParsedTransaction[] = [];

  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;

    const date = typeof rec.date === "string" ? rec.date.trim() : "";
    if (!isValidCalendarDate(date)) continue;

    const merchant =
      typeof rec.merchant === "string"
        ? rec.merchant.replace(/\s+/g, " ").trim()
        : "";
    if (!merchant) continue;

    const rawAmount =
      typeof rec.amount === "number"
        ? rec.amount
        : typeof rec.amount === "string"
          ? Number(rec.amount.replace(/,/g, "").trim())
          : NaN;
    if (!Number.isFinite(rawAmount) || rawAmount <= 0) continue;
    const amount = Math.round(rawAmount * 100) / 100;

    const type = typeof rec.type === "string" ? rec.type.trim().toUpperCase() : "";
    if (!VALID_TYPES.has(type)) continue;

    const personal_category =
      typeof rec.personal_category === "string"
        ? rec.personal_category.trim()
        : "";
    if (!VALID_CATEGORIES.has(personal_category)) continue;

    const itr_tag =
      typeof rec.itr_tag === "string" ? rec.itr_tag.trim() : "";
    if (!VALID_ITR_TAGS.has(itr_tag)) continue;

    const ref_no =
      typeof rec.ref_no === "string" && rec.ref_no.trim().length > 0
        ? rec.ref_no.trim()
        : undefined;

    const reasoning =
      typeof rec.reasoning === "string" && rec.reasoning.trim().length > 0
        ? rec.reasoning.trim()
        : undefined;

    sanitized.push({
      date,
      merchant,
      amount,
      type: type as TransactionType,
      personal_category: personal_category as PersonalCategory,
      itr_tag: itr_tag as ItrTag,
      ...(ref_no ? { ref_no } : {}),
      ...(reasoning ? { reasoning } : {}),
    });
  }

  return sanitized;
}

function safeJsonParse(rawText: string): unknown {
  try {
    return JSON.parse(rawText);
  } catch {
    throw new GeminiParseError(
      "Gemini returned malformed or truncated JSON output. Please retry.",
      502
    );
  }
}

export async function parseTransactionsFromTexts(
  transactionsText: string[]
): Promise<ParsedTransaction[]> {
  const numberedBatch = transactionsText
    .map((text, idx) => `--- MESSAGE ${idx + 1} ---\n${text}`)
    .join("\n\n");

  const prompt = `${DOMAIN_TAGGING_RULES}

Extract all valid completed financial transactions from the following batch of Indian bank/card alert messages. Return ONLY a JSON array matching the schema.

${numberedBatch}`;

  const rawText = await generateWithFallback({
    contents: prompt,
    responseSchema: TRANSACTION_SCHEMA,
  });

  const parsed = safeJsonParse(rawText);
  return sanitizeParsedTransactions(parsed);
}

export async function parseTransactionsFromPdf(
  pdfBase64: string
): Promise<PdfStatementExtractionResult> {
  const prompt = `${DOMAIN_TAGGING_RULES}

Inspect the attached PDF document carefully:
- Set "is_bank_statement" to true ONLY if this is a real bank account statement, credit card statement, or financial transaction ledger containing financial transactions.
- Set "is_bank_statement" to false if this is a resume, article, invoice, pitch deck, blank page, unreadable scan, or password-protected/encrypted document, and provide a clear "rejection_reason" (explicitly mentioning if the PDF appears password-protected or unreadable).
- When "is_bank_statement" is true, extract every completed transaction row into "transactions" following all normalization and ITR tagging rules above.`;

  const rawText = await generateWithFallback({
    contents: [
      {
        inlineData: {
          mimeType: "application/pdf",
          data: pdfBase64,
        },
      },
      prompt,
    ],
    responseSchema: PDF_STATEMENT_SCHEMA,
  });

  const parsed = safeJsonParse(rawText);
  if (!parsed || typeof parsed !== "object") {
    throw new GeminiParseError("Unexpected PDF extraction payload from Gemini.", 502);
  }

  const record = parsed as Record<string, unknown>;
  const isBankStatement = record.is_bank_statement === true;
  const rejectionReason =
    typeof record.rejection_reason === "string" &&
    record.rejection_reason.trim().length > 0
      ? record.rejection_reason.trim()
      : undefined;

  const transactions = sanitizeParsedTransactions(record.transactions);

  return {
    is_bank_statement: isBankStatement,
    ...(rejectionReason ? { rejection_reason: rejectionReason } : {}),
    transactions,
  };
}
