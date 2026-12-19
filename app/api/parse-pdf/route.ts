import { NextRequest, NextResponse } from "next/server";
import {
  GeminiParseError,
  parseTransactionsFromPdf,
} from "@/lib/gemini-parser";
import {
  hasPdfMagicHeaderBytes,
  validatePdfMetadata,
} from "@/lib/pdf-validation";

export async function POST(request: NextRequest) {
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data with a PDF file." },
      { status: 400 }
    );
  }

  const candidate = formData.get("file") ?? formData.get("pdf");
  if (!(candidate instanceof File)) {
    return NextResponse.json(
      { error: "No PDF file uploaded. Provide a 'file' or 'pdf' field." },
      { status: 400 }
    );
  }

  const metaCheck = validatePdfMetadata(candidate);
  if (!metaCheck.valid) {
    return NextResponse.json(
      { error: metaCheck.error },
      { status: metaCheck.status }
    );
  }

  const buffer = Buffer.from(await candidate.arrayBuffer());
  if (!hasPdfMagicHeaderBytes(buffer)) {
    return NextResponse.json(
      {
        error:
          "File does not appear to be a valid PDF (missing %PDF- header).",
      },
      { status: 400 }
    );
  }

  try {
    const pdfBase64 = buffer.toString("base64");
    const result = await parseTransactionsFromPdf(pdfBase64);

    if (!result.is_bank_statement || result.transactions.length === 0) {
      return NextResponse.json(
        {
          error:
            result.rejection_reason ??
            "This PDF does not appear to be a valid bank statement with recognizable transactions.",
        },
        { status: 422 }
      );
    }

    return NextResponse.json(result.transactions, { status: 200 });
  } catch (err) {
    if (err instanceof GeminiParseError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    const message =
      err instanceof Error ? err.message : "Failed to parse bank statement PDF.";
    console.error("[/api/parse-pdf] Error:", message);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
