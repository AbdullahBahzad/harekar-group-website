import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { originalHarekarLogo } from "@/lib/report-logos";
import { recolorLogo } from "@/lib/pdf/logo-color";

/**
 * A logo from the report logo library, for the console's previews. Same
 * operators as the Sources station; anything else is a 404.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const notFound = new NextResponse("Not found", { status: 404 });
  const session = await auth();
  if (!session?.user?.id) return notFound;
  const operator = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isAdmin: true, canManageReports: true },
  });
  if (!operator?.isAdmin && !operator?.canManageReports) return notFound;

  const { id } = await params;
  // `original` = the template's own logo; `?color=white|black` = as a design prints it (`recolorLogo`).
  const color = new URL(request.url).searchParams.get("color");
  let data: Buffer;
  let type: string;
  if (id === "original") {
    data = await originalHarekarLogo();
    type = "image/png";
  } else {
    const logo = await prisma.reportLogo.findUnique({ where: { id }, select: { data: true, type: true } }).catch(() => null);
    if (!logo) return notFound;
    data = Buffer.from(logo.data);
    type = logo.type;
  }
  if (color === "white" || color === "black") {
    data = await recolorLogo(data, color);
    type = "image/png";
  }

  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": type,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=3600",
    },
  });
}
