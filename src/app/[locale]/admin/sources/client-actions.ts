"use server";

import { revalidatePath } from "next/cache";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { GOVERNORATES, type GovernorateKey } from "@/lib/report-shape";

/**
 * Report clients — the logo, emergency numbers and area of responsibility a
 * report can carry for one client. Open to the same operators as the rest of
 * the Sources station (admins and reports-only operators), checked here on
 * the action itself since an action is a public endpoint.
 */
async function assertReportsAccess(): Promise<void> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("Not authenticated");
  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isAdmin: true, canManageReports: true },
  });
  if (!user?.isAdmin && !user?.canManageReports) throw new Error("Not authorised");
}

/** Logos are small marks; the PDF renderer reads PNG and JPEG only. */
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const LOGO_TYPES = new Set(["image/png", "image/jpeg"]);

export type ReportClientResult =
  | { status: "ok" }
  | { status: "error"; reason: "name" | "duplicate" | "logoType" | "logoSize" | "failed" };

const GOVERNORATE_KEYS = new Set<string>(GOVERNORATES.map((g) => g.key));

/**
 * Creates a client (no `id`) or updates one. An empty logo field keeps the
 * logo already stored; `removeLogo=1` clears it. Problems come back as a
 * reason rather than a thrown error, so the form can say what to fix.
 */
export async function saveReportClient(formData: FormData): Promise<ReportClientResult> {
  await assertReportsAccess();

  const id = String(formData.get("id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  if (!name) return { status: "error", reason: "name" };

  const text = (key: string, max: number) => {
    const value = String(formData.get(key) ?? "").trim().slice(0, max);
    return value || null;
  };
  const aorGovernorates = formData
    .getAll("aorGovernorate")
    .map(String)
    .filter((key): key is GovernorateKey => GOVERNORATE_KEYS.has(key));

  let logo: { logoData: Uint8Array<ArrayBuffer>; logoType: string } | { logoData: null; logoType: null } | null = null;
  const file = formData.get("logo");
  if (file instanceof File && file.size > 0) {
    if (!LOGO_TYPES.has(file.type)) return { status: "error", reason: "logoType" };
    if (file.size > MAX_LOGO_BYTES) return { status: "error", reason: "logoSize" };
    logo = { logoData: new Uint8Array(await file.arrayBuffer()), logoType: file.type };
  } else if (formData.get("removeLogo") === "1") {
    logo = { logoData: null, logoType: null };
  }

  const data = {
    name,
    emergencyNumbers: text("emergencyNumbers", 300),
    aorName: text("aorName", 120),
    aorGovernorates: [...new Set(aorGovernorates)],
    ...(logo ?? {}),
  };

  try {
    if (id) await prisma.reportClient.update({ where: { id }, data });
    else await prisma.reportClient.create({ data });
  } catch (error) {
    // P2002: another client already has this name.
    if ((error as { code?: string }).code === "P2002") return { status: "error", reason: "duplicate" };
    console.error("Failed to save report client", error);
    return { status: "error", reason: "failed" };
  }

  revalidatePath("/[locale]/admin/sources", "page");
  return { status: "ok" };
}

export async function deleteReportClient(formData: FormData): Promise<void> {
  await assertReportsAccess();
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  await prisma.reportClient.delete({ where: { id } }).catch(() => undefined);
  revalidatePath("/[locale]/admin/sources", "page");
}

/**
 * Makes a report client from every customer logo on the website, so reports
 * can carry a logo straight away. The website's logos are white artwork on a
 * transparent background (made for the dark logo wall), so each is trimmed
 * and turned dark for a white report page. Details are SAMPLE values marked
 * as such, to be replaced client by client. Clients that already exist (same
 * name) are left alone.
 */
export async function importWebsiteClients(): Promise<{ created: number }> {
  await assertReportsAccess();
  const sharp = (await import("sharp")).default;

  const rows = await prisma.client.findMany({
    where: { imageData: { not: null } },
    orderBy: [{ category: "asc" }, { sortOrder: "asc" }],
    select: { name: true, category: true, imageData: true },
  });
  let sources: { name: string; bytes: Buffer }[] = rows.map((row, i) => ({
    name: row.name?.trim() || `${row.category.toUpperCase()} client ${i + 1}`,
    bytes: Buffer.from(row.imageData!),
  }));
  if (sources.length === 0) {
    // No logos in the database yet: use the files the site ships with.
    const { clientLogos } = await import("@/lib/client-logos");
    sources = await Promise.all(
      clientLogos.map(async (logo) => ({
        name: logo.name ?? `${logo.category.toUpperCase()} client ${logo.n}`,
        bytes: await readFile(path.join(process.cwd(), "public", "clients", `logo-${logo.n}.png`)),
      })),
    );
  }

  const existing = new Set((await prisma.reportClient.findMany({ select: { name: true } })).map((c) => c.name));
  let created = 0;
  for (const source of sources) {
    if (existing.has(source.name)) continue;
    let logoData: Uint8Array<ArrayBuffer> | null = null;
    try {
      // White on transparent -> dark on transparent, trimmed, at most 600px wide.
      const png = await sharp(source.bytes)
        .ensureAlpha()
        .trim()
        .negate({ alpha: false })
        .resize({ width: 600, withoutEnlargement: true })
        .png()
        .toBuffer();
      logoData = new Uint8Array(png);
    } catch (error) {
      console.error(`Could not convert the logo of ${source.name}`, error);
    }
    await prisma.reportClient.create({
      data: {
        name: source.name,
        logoData,
        logoType: logoData ? "image/png" : null,
        emergencyNumbers: "0750 000 0000 – 0750 000 0000 (sample)",
        aorName: "Sample AOR (replace)",
        aorGovernorates: ["ERBIL"],
      },
    });
    existing.add(source.name);
    created += 1;
  }

  revalidatePath("/[locale]/admin/sources", "page");
  return { created };
}
