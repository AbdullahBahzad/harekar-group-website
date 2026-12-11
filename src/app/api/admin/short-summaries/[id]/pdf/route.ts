import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { renderSavedShortSummaryPdf } from "@/lib/pdf/extra-reports";
import { pdfResponse } from "@/lib/pdf/pdf-response";
import { requestedLook } from "@/lib/pdf/saved-report";
import { requestedLogos } from "@/lib/report-logos";

/**
 * A saved Short Summaries report as its PDF (always without sources).
 * `?client=<id>` uses that client's logo and area instead of the one it was
 * made for; `?client=` (empty) none. Same operators as the Sources station.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const notFound = new NextResponse("Not found", { status: 404 });
  const session = await auth();
  if (!session?.user?.id) return notFound;
  const operator = await prisma.user.findUnique({ where: { id: session.user.id }, select: { isAdmin: true, canManageReports: true } });
  if (!operator?.isAdmin && !operator?.canManageReports) return notFound;

  const { id } = await params;
  const search = new URL(request.url).searchParams;
  try {
    const rendered = await renderSavedShortSummaryPdf(id, {
      clientId: search.has("client") ? search.get("client") || null : undefined,
      look: await requestedLook(request),
      logos: requestedLogos(request),
    });
    return rendered ? pdfResponse(rendered, request) : notFound;
  } catch (error) {
    console.error("Failed to render Short Summaries", error);
    return new NextResponse("Could not render this report", { status: 500 });
  }
}
