import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { renderSavedReportPdf, requestedLook, wantsSources } from "@/lib/pdf/saved-report";
import { renderShortSummariesPdf } from "@/lib/pdf/extra-reports";
import { requestedLogos } from "@/lib/report-logos";

/**
 * Renders a saved Daily Security Report as the branded PDF, on demand.
 *
 * Open to the same operators as the Sources station that links here:
 * administrators and reports-only operators (`canManageReports`). Both flags
 * are re-checked against the database rather than trusted from the page that
 * linked here, and a missing row and an unauthorised caller both come back as
 * 404 so report ids cannot be enumerated from the response alone.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await auth();
  const notFound = new NextResponse("Not found", { status: 404 });

  if (!session?.user?.id) return notFound;

  const operator = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isAdmin: true, canManageReports: true },
  });
  if (!operator?.isAdmin && !operator?.canManageReports) return notFound;

  const { id } = await params;

  const search = new URL(request.url).searchParams;
  let rendered: { filename: string; pdf: Buffer } | null;
  try {
    // `style=short`: the same day as Short Summaries of Major Events — always
    // without sources, as the client asked.
    // `look=`: colours, font and text size for this one download.
    const look = await requestedLook(request);
    // `hlogo=` / `clogo=`: Harekar's and the client's logo for this one download.
    const logos = requestedLogos(request);
    rendered = search.get("style") === "short"
      ? await renderShortSummariesPdf(id, search.get("client"), look, logos)
      : await renderSavedReportPdf(id, {
      withSources: wantsSources(request),
      clientId: new URL(request.url).searchParams.get("client"),
      look,
      logos,
    });
  } catch (error) {
    console.error("Failed to render report PDF", error);
    return new NextResponse("Could not render this report", { status: 500 });
  }
  if (!rendered) return notFound;

  return new NextResponse(new Uint8Array(rendered.pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `${new URL(request.url).searchParams.get("inline") === "1" ? "inline" : "attachment"}; filename="${rendered.filename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
