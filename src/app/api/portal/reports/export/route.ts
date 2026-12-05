import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { renderPeriodReportPdf } from "@/lib/pdf/extra-reports";
import { pdfResponse } from "@/lib/pdf/pdf-response";
import { portalReportClientId } from "@/lib/portal/report-client";
import { PERIOD_KINDS, periodFor, type PeriodKind } from "@/lib/report-periods";

/**
 * The client portal's export: a Weekly, Monthly, Yearly or Custom-dates
 * report, made the same way as the admin's (same parameters), with the
 * viewer's own client logo when their account is linked to a report client
 * and `logo=0` is not set. Pro accounts only.
 */
export async function GET(request: Request) {
  const notFound = new NextResponse("Not found", { status: 404 });
  const session = await auth();
  if (!session?.user?.isPro) return notFound;

  const search = new URL(request.url).searchParams;
  const kind = search.get("kind") as PeriodKind;
  if (!(PERIOD_KINDS as readonly string[]).includes(kind)) return new NextResponse("Unknown report kind", { status: 400 });
  const period = periodFor(kind, search.get("day") ?? "", search.get("to") ?? undefined);
  if (!period) return new NextResponse("Invalid dates", { status: 400 });

  const own = search.get("logo") === "0" ? null : await portalReportClientId(session.user.email);
  try {
    const rendered = await renderPeriodReportPdf(period, { clientId: own, withSources: search.get("sources") !== "0" });
    return pdfResponse(rendered, request);
  } catch (error) {
    console.error("Failed to render portal period report", error);
    return new NextResponse("Could not render this report", { status: 500 });
  }
}
