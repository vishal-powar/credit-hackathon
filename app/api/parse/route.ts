import { NextRequest, NextResponse } from "next/server";
import {
  GeminiParseError,
  parseTransactionsFromTexts,
} from "@/lib/gemini-parser";

const MAX_ITEMS = 50;
const MAX_ITEM_CHARS = 8000;

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    !Array.isArray((body as Record<string, unknown>).transactionsText)
  ) {
    return NextResponse.json(
      { error: "Request body must include a transactionsText string array." },
      { status: 400 }
    );
  }

  const rawItems = (body as { transactionsText: unknown[] }).transactionsText;

  if (rawItems.length === 0) {
    return NextResponse.json([], { status: 200 });
  }

  if (rawItems.length > MAX_ITEMS) {
    return NextResponse.json(
      {
        error: `Payload too large. Maximum ${MAX_ITEMS} messages allowed per batch.`,
      },
      { status: 413 }
    );
  }

  const cleanedTexts = rawItems
    .filter((item): item is string => typeof item === "string")
    .map((text) => text.trim().slice(0, MAX_ITEM_CHARS))
    .filter((text) => text.length > 0);

  if (cleanedTexts.length === 0) {
    return NextResponse.json([], { status: 200 });
  }

  try {
    const transactions = await parseTransactionsFromTexts(cleanedTexts);
    return NextResponse.json(transactions, { status: 200 });
  } catch (err) {
    if (err instanceof GeminiParseError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message =
      err instanceof Error ? err.message : "Failed to parse transactions.";
    console.error("[/api/parse] Error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
