import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

/**
 * A team member's photo, as uploaded in the admin's Team station. Public:
 * these are the photos on the Our Team page. The URL carries the row's
 * `updatedAt` (see `lib/team.ts`), so a replaced photo gets a new URL and
 * the long cache can never go stale.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const member = await prisma.teamMember
    .findUnique({ where: { id }, select: { photoData: true, photoType: true } })
    .catch(() => null);
  if (!member?.photoData || !member.photoType) return new NextResponse("Not found", { status: 404 });
  return new NextResponse(new Uint8Array(member.photoData), {
    headers: {
      "Content-Type": member.photoType,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
