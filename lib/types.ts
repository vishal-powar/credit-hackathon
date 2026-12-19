export const PERSONAL_CATEGORIES = [
  "Food",
  "Travel",
  "Entertainment",
  "Lifestyle",
  "Bills",
  "Investment_Tax",
  "Salary_Income",
  "Other",
] as const;

export type PersonalCategory = (typeof PERSONAL_CATEGORIES)[number];

export const ITR_TAGS = [
  "80C",
  "80D",
  "HRA",
  "Business_Expense",
  "Dividend_Interest",
  "None",
] as const;

export type ItrTag = (typeof ITR_TAGS)[number];

export const TRANSACTION_TYPES = ["DEBIT", "CREDIT"] as const;

export type TransactionType = (typeof TRANSACTION_TYPES)[number];

export interface ParsedTransaction {
  id?: string;
  date: string;
  merchant: string;
  amount: number;
  type: TransactionType;
  personal_category: PersonalCategory;
  itr_tag: ItrTag;
  ref_no?: string;
  reasoning?: string;
}

export interface PdfStatementExtractionResult {
  is_bank_statement: boolean;
  rejection_reason?: string;
  transactions: ParsedTransaction[];
}
