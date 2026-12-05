import { NextResponse } from "next/server";

/**
 * A rendered PDF as the response: a download, or shown in the browser with
 * `?inline=1` — the History export's "Preview".
 */
export function pdfResponse({ filename, pdf }: { filename: string; pdf: Buffer }, request: Request): NextResponse {
  const inline = new URL(request.url).searchParams.get("inline") === "1";
  return new NextResponse(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
