import { NextRequest, NextResponse } from "next/server";
import { getToken } from "next-auth/jwt";
import { google, type gmail_v1 } from "googleapis";
import { getGoogleOAuthCredentials } from "@/lib/auth";

const GMAIL_QUERY =
  "subject:(Alert OR Transaction OR Debited OR Credited OR UPI OR Spent OR Statement)";
const MAX_GMAIL_RESULTS = 25;

function decodeBase64Url(data?: string | null): string {
  if (!data) return "";
  const normalized = data.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf-8");
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|tr|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim();
}

function extractBodyFromPart(part?: gmail_v1.Schema$MessagePart): {
  plain: string;
  html: string;
} {
  if (!part) return { plain: "", html: "" };

  let plain = "";
  let html = "";

  const mime = (part.mimeType ?? "").toLowerCase();
  if (mime === "text/plain" && part.body?.data) {
    plain += decodeBase64Url(part.body.data);
  } else if (mime === "text/html" && part.body?.data) {
    html += decodeBase64Url(part.body.data);
  }

  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const nested = extractBodyFromPart(child);
      if (nested.plain) {
        plain = plain ? `${plain}\n${nested.plain}` : nested.plain;
      }
      if (nested.html) {
        html = html ? `${html}\n${nested.html}` : nested.html;
      }
    }
  }

  return { plain, html };
}

function getHeader(
  headers: gmail_v1.Schema$MessagePartHeader[] | undefined,
  name: string
): string {
  if (!headers) return "";
  const match = headers.find(
    (h) => h.name?.toLowerCase() === name.toLowerCase()
  );
  return match?.value?.trim() ?? "";
}

export async function POST(request: NextRequest) {
  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET ?? process.env.AUTH_SECRET,
  });

  if (!token || (!token.accessToken && !token.refreshToken)) {
    return NextResponse.json(
      { error: "Not authenticated with Google. Please connect Google first." },
      { status: 401 }
    );
  }

  if (token.error === "RefreshAccessTokenError") {
    return NextResponse.json(
      {
        error:
          "Google session expired. Please sign out and reconnect your Google account.",
      },
      { status: 401 }
    );
  }

  const { clientId, clientSecret } = getGoogleOAuthCredentials();
  const oauth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oauth2Client.setCredentials({
    access_token: token.accessToken,
    refresh_token: token.refreshToken,
    expiry_date: token.expiresAt ? token.expiresAt * 1000 : undefined,
  });

  const gmail = google.gmail({ version: "v1", auth: oauth2Client });

  try {
    const listRes = await gmail.users.messages.list({
      userId: "me",
      q: GMAIL_QUERY,
      includeSpamTrash: true,
      maxResults: MAX_GMAIL_RESULTS,
    });

    const messages = listRes.data.messages ?? [];
    if (messages.length === 0) {
      return NextResponse.json(
        { transactionsText: [], count: 0 },
        { status: 200 }
      );
    }

    const fetched = await Promise.all(
      messages
        .filter((m): m is { id: string } => typeof m.id === "string")
        .map(async (m) => {
          const msgRes = await gmail.users.messages.get({
            userId: "me",
            id: m.id,
            format: "full",
          });

          const payload = msgRes.data.payload;
          const headers = payload?.headers;
          const from = getHeader(headers, "From");
          const date = getHeader(headers, "Date");
          const subject = getHeader(headers, "Subject");

          const { plain, html } = extractBodyFromPart(payload);
          const bodyText = (
            plain.trim() ||
            (html ? stripHtml(html) : "") ||
            msgRes.data.snippet ||
            ""
          ).trim();

          if (!bodyText && !subject) return null;

          return [
            `From: ${from}`,
            `Date: ${date}`,
            `Subject: ${subject}`,
            `Body: ${bodyText}`,
          ].join("\n");
        })
    );

    const transactionsText = fetched.filter(
      (item): item is string => typeof item === "string" && item.length > 0
    );

    return NextResponse.json(
      { transactionsText, count: transactionsText.length },
      { status: 200 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to sync Gmail messages.";
    console.error("[/api/gmail-sync] Error:", message);

    const isInsufficientScope =
      message.toLowerCase().includes("insufficient") ||
      message.toLowerCase().includes("invalid_grant") ||
      message.toLowerCase().includes("unauthorized");

    return NextResponse.json(
      {
        error: isInsufficientScope
          ? "Gmail read permission was not granted or expired. Please sign out, reconnect Google, and tick 'View your email messages and settings'."
          : message,
      },
      { status: isInsufficientScope ? 403 : 500 }
    );
  }
}
