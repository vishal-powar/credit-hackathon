export const MIN_PDF_BYTES = 64;
export const MAX_PDF_BYTES = 20 * 1024 * 1024; // 20 MB
export const ALLOWED_PDF_MIME_TYPES = new Set([
  "application/pdf",
  "application/x-pdf",
]);

export type PdfValidationResult =
  | { valid: true }
  | { valid: false; error: string; status: number };

export function validatePdfMetadata(file: {
  name?: string;
  type?: string;
  size: number;
}): PdfValidationResult {
  const fileName = (file.name ?? "").trim().toLowerCase();
  if (!fileName.endsWith(".pdf")) {
    return {
      valid: false,
      error: "Invalid file type. Please upload a .pdf bank statement.",
      status: 400,
    };
  }

  const mime = (file.type ?? "").trim().toLowerCase();
  if (mime && !ALLOWED_PDF_MIME_TYPES.has(mime)) {
    return {
      valid: false,
      error:
        "Invalid MIME type. Only PDF files (application/pdf) are supported.",
      status: 400,
    };
  }

  if (file.size < MIN_PDF_BYTES) {
    return {
      valid: false,
      error:
        "This file is empty or too small (< 64 bytes) to be a valid bank statement PDF.",
      status: 400,
    };
  }

  if (file.size > MAX_PDF_BYTES) {
    return {
      valid: false,
      error: "PDF exceeds the maximum allowed size of 20 MB.",
      status: 413,
    };
  }

  return { valid: true };
}

export function hasPdfMagicHeaderBytes(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, 1024);
  const slice = bytes.subarray(0, limit);
  const headerText = new TextDecoder("latin1").decode(slice);
  return headerText.includes("%PDF-");
}

export async function validatePdfFile(
  file: File
): Promise<PdfValidationResult> {
  const metaCheck = validatePdfMetadata(file);
  if (!metaCheck.valid) {
    return metaCheck;
  }

  try {
    const headerBuffer = await file.slice(0, 1024).arrayBuffer();
    if (!hasPdfMagicHeaderBytes(new Uint8Array(headerBuffer))) {
      return {
        valid: false,
        error:
          "This file is not a genuine PDF (missing %PDF- signature). Renamed images or non-PDF files are not supported.",
        status: 400,
      };
    }
  } catch {
    return {
      valid: false,
      error: "Could not read the selected file. Please try selecting it again.",
      status: 400,
    };
  }

  return { valid: true };
}
