import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { renderPeriodReportPdf } from "@/lib/pdf/extra-reports";
import { requestedLook } from "@/lib/pdf/saved-report";
import { requestedLogos } from "@/lib/report-logos";
import { PERIOD_KINDS, periodFor, type PeriodKind } from "@/lib/report-periods";

/**
 * Exports a Weekly, Monthly, Yearly or Custom-dates report as a PDF, built
 * from the Daily Security Reports saved in the period.
 *
 *   ?kind=WEEKLY|MONTHLY|YEARLY  &day=YYYY-MM-DD   (any day in the period)
 *   ?kind=CUSTOM                 &day=FROM &to=TO
 *   &client=<report client id>   (optional: logo, AOR, emergency numbers)
 *   &sources=0                   (optional: the version without source links)
 *   &look=<encoded style>        (optional: colours/font/size for this download)
 *   &hlogo=<logo id>|original    (optional: Harekar's logo for this download)
 *   &clogo=<logo id>|none        (optional: the logo in the client's place)
 *
 * Same operators as the Sources station; anyone else gets a 404.
 */
export async function GET(request: Request) {
  const notFound = new NextResponse("Not found", { status: 404 });
  const session = await auth();
  if (!session?.user?.id) return notFound;
  const operator = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isAdmin: true, canManageReports: true },
  });
  if (!operator?.isAdmin && !operator?.canManageReports) return notFound;

  const search = new URL(request.url).searchParams;
  const kind = search.get("kind") as PeriodKind;
  if (!(PERIOD_KINDS as readonly string[]).includes(kind)) {
    return new NextResponse("Unknown report kind", { status: 400 });
  }
  const period = periodFor(kind, search.get("day") ?? "", search.get("to") ?? undefined);
  if (!period) return new NextResponse("Invalid dates", { status: 400 });

  try {
    const { filename, pdf } = await renderPeriodReportPdf(period, {
      clientId: search.get("client"),
      withSources: search.get("sources") !== "0",
      look: await requestedLook(request),
      logos: requestedLogos(request),
    });
    return new NextResponse(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${new URL(request.url).searchParams.get("inline") === "1" ? "inline" : "attachment"}; filename="${filename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Failed to render period report", error);
    return new NextResponse("Could not render this report", { status: 500 });
  }
}
