import { Firestore } from "@google-cloud/firestore";

const globalForFirestore = globalThis as unknown as {
  __creditFirestore?: Firestore;
};

export function getFirestoreClient(): Firestore {
  if (!globalForFirestore.__creditFirestore) {
    const projectId = process.env.GOOGLE_CLOUD_PROJECT?.trim() || undefined;
    globalForFirestore.__creditFirestore = new Firestore({
      ...(projectId ? { projectId } : {}),
      ignoreUndefinedProperties: true,
    });
  }
  return globalForFirestore.__creditFirestore;
}

export function getUserTransactionsCollection(userEmail: string) {
  const db = getFirestoreClient();
  const normalizedEmail = userEmail.trim().toLowerCase();
  return db
    .collection("users")
    .doc(normalizedEmail)
    .collection("transactions");
}

export function toFirestoreDocId(rawId: string): string {
  const cleaned = rawId
    .trim()
    .replace(/\//g, "_")
    .replace(/^\.+$/, "_doc");
  return (cleaned || `tx_${Date.now()}`).slice(0, 1500);
}
