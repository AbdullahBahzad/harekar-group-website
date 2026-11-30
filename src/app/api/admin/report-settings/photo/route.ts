import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { loadCoverPhoto } from "@/lib/report-settings-store";

/**
 * The reports' cover photo, for the Report settings preview: the uploaded
 * one, otherwise the template's own. Same operators as the Sources station.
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

  // ?default=1 previews the template's photo, for "use the original photo".
  const uploaded = new URL(request.url).searchParams.get("default") === "1" ? null : await loadCoverPhoto();
  const data = uploaded?.data ?? (await readFile(path.join(process.cwd(), "public", "pdf", "erbil-citadel.jpg")));
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": uploaded?.type ?? "image/jpeg",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
