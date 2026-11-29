import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";

/**
 * A report client's logo, for the console's preview. Same operators as the
 * Sources station; anything else, and a client without a logo, is a 404.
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
  const client = await prisma.reportClient.findUnique({
    where: { id },
    select: { logoData: true, logoType: true },
  });
  if (!client?.logoData || !client.logoType) return notFound;

  return new NextResponse(new Uint8Array(client.logoData), {
    headers: {
      "Content-Type": client.logoType,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}
