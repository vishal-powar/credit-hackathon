import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import {
  getFirestoreClient,
  getUserTransactionsCollection,
  toFirestoreDocId,
} from "@/lib/firestore";
import {
  ensureTransactionIds,
  sortTransactionsNewestFirst,
  type StoredTransaction,
} from "@/lib/transactions";
import type { ParsedTransaction } from "@/lib/types";

const FIRESTORE_BATCH_LIMIT = 400;

async function getAuthenticatedEmail(
  request: NextRequest
): Promise<string | null> {
  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET,
  });
  const email = typeof token?.email === "string" ? token.email.trim() : "";
  return email ? email.toLowerCase() : null;
}

async function deleteAllUserDocs(userEmail: string): Promise<number> {
  const db = getFirestoreClient();
  const col = getUserTransactionsCollection(userEmail);
  const snapshot = await col.listDocuments();

  let deleted = 0;
  for (let i = 0; i < snapshot.length; i += FIRESTORE_BATCH_LIMIT) {
    const chunk = snapshot.slice(i, i + FIRESTORE_BATCH_LIMIT);
    const batch = db.batch();
    for (const docRef of chunk) {
      batch.delete(docRef);
    }
    await batch.commit();
    deleted += chunk.length;
  }

  return deleted;
}

export async function GET(request: NextRequest) {
  const userEmail = await getAuthenticatedEmail(request);
  if (!userEmail) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  try {
    const col = getUserTransactionsCollection(userEmail);
    const snapshot = await col.get();

    const rawDocs: ParsedTransaction[] = snapshot.docs.map((doc) => {
      const data = doc.data() as ParsedTransaction;
      return {
        ...data,
        id: data.id || doc.id,
      };
    });

    const transactions = sortTransactionsNewestFirst(
      ensureTransactionIds(rawDocs)
    );

    return NextResponse.json({ transactions }, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to load transactions from Firestore.";
    console.error("[GET /api/transactions] Error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const userEmail = await getAuthenticatedEmail(request);
  if (!userEmail) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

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
    !Array.isArray((body as Record<string, unknown>).transactions)
  ) {
    return NextResponse.json(
      { error: "Request body must include a transactions array." },
      { status: 400 }
    );
  }

  const record = body as {
    transactions: ParsedTransaction[];
    replace?: boolean;
  };

  try {
    const db = getFirestoreClient();
    const col = getUserTransactionsCollection(userEmail);

    if (record.replace === true) {
      await deleteAllUserDocs(userEmail);
    }

    const normalized: StoredTransaction[] = ensureTransactionIds(
      record.transactions
    );

    for (let i = 0; i < normalized.length; i += FIRESTORE_BATCH_LIMIT) {
      const chunk = normalized.slice(i, i + FIRESTORE_BATCH_LIMIT);
      const batch = db.batch();
      for (const tx of chunk) {
        const docId = toFirestoreDocId(tx.id);
        const docRef = col.doc(docId);
        batch.set(
          docRef,
          {
            ...tx,
            id: tx.id,
          },
          { merge: true }
        );
      }
      await batch.commit();
    }

    return NextResponse.json(
      { saved: normalized.length },
      { status: 200 }
    );
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to save transactions to Firestore.";
    console.error("[POST /api/transactions] Error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const userEmail = await getAuthenticatedEmail(request);
  if (!userEmail) {
    return NextResponse.json(
      { error: "Authentication required." },
      { status: 401 }
    );
  }

  try {
    const singleId = request.nextUrl.searchParams.get("id")?.trim();
    if (singleId) {
      const col = getUserTransactionsCollection(userEmail);
      await col.doc(toFirestoreDocId(singleId)).delete();
      return NextResponse.json({ deleted: 1 }, { status: 200 });
    }

    const deleted = await deleteAllUserDocs(userEmail);
    return NextResponse.json({ deleted }, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "Failed to delete transactions from Firestore.";
    console.error("[DELETE /api/transactions] Error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
