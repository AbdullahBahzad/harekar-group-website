import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { renderSavedShortSummaryPdf } from "@/lib/pdf/extra-reports";
import { pdfResponse } from "@/lib/pdf/pdf-response";
import { portalReportClientId } from "@/lib/portal/report-client";

/**
 * A saved Short Summaries report as its PDF, for the client portal: only
 * those made for no client or for the viewer's own client. Pro accounts
 * only; anything else is a 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const notFound = new NextResponse("Not found", { status: 404 });
  const session = await auth();
  if (!session?.user?.isPro) return notFound;
  const { id } = await params;
  const own = await portalReportClientId(session.user.email);
  try {
    const rendered = await renderSavedShortSummaryPdf(id, { portalClientId: own, clientId: own ?? undefined });
    return rendered ? pdfResponse(rendered, request) : notFound;
  } catch (error) {
    console.error("Failed to render portal Short Summaries", error);
    return new NextResponse("Could not render this report", { status: 500 });
  }
}
