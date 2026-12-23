import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

/**
 * A picture from the report editor (`ReportImage`), for its pages. Same
 * operators as the Sources station; anything else is a 404.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const notFound = new NextResponse("Not found", { status: 404 });
  const session = await auth();
  if (!session?.user?.id) return notFound;
  const operator = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isAdmin: true, canManageReports: true },
  });
  if (!operator?.isAdmin && !operator?.canManageReports) return notFound;

  const { id } = await params;
  const image = await prisma.reportImage.findUnique({ where: { id }, select: { data: true, type: true } }).catch(() => null);
  if (!image) return notFound;

  return new NextResponse(new Uint8Array(image.data), {
    headers: {
      "Content-Type": image.type,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=86400, immutable",
    },
  });
}
