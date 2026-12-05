"use server";

import { revalidatePath } from "next/cache";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { auth } from "@/auth";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { circleArea, parseAorArea, type AorArea } from "@/lib/aor-area";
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
    // No outline (or fewer than three points) clears it.
    aorArea: parseAorArea(formData.get("aorArea")) ?? Prisma.DbNull,
    // Client-portal accounts of this client: one email per line (or comma).
    portalEmails: [
      ...new Set(
        String(formData.get("portalEmails") ?? "")
          .split(/[\s,;]+/)
          .map((e) => e.trim().toLowerCase())
          .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)),
      ),
    ].slice(0, 50),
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
 * Harekar's report clients, with the logo, area (AOR) and emergency number
 * printed on the cover of their own reports (the files sent 29 Nov 2026).
 * Logos are cut from those covers and ship in public/report-clients.
 */
const KNOWN_CLIENTS: {
  name: string;
  file: string;
  aorName: string;
  aorGovernorates: string[];
  emergencyNumbers: string | null;
  /**
   * A first outline, traced from the maps on their reports' covers and the
   * fields' known places — approximate; redraw it on the map in the admin.
   */
  area: AorArea;
}[] = [
  { name: "Toyota Iraq", file: "toyota.png", aorName: "Erbil", aorGovernorates: ["ERBIL"], emergencyNumbers: "+964 750 790 2444", area: circleArea(36.19, 44.01, 9) },
  // Printed as 009677510149060 on their Short Summaries; 00967 is Yemen's code, so read as Iraq's 00964.
  { name: "Gazprom Neft", file: "gazprom.png", aorName: "Garmian Block", aorGovernorates: ["SULAYMANIYAH"], emergencyNumbers: "009647510149060",
    area: [[44.92, 34.92], [45.12, 35.02], [45.3, 34.93], [45.33, 34.74], [45.16, 34.6], [44.95, 34.66]] },
  { name: "DNO", file: "dno.png", aorName: "Baeshiqa & Zartik Block", aorGovernorates: ["NINAWA", "DUHOK"], emergencyNumbers: "+964 75 04 43 72 14",
    area: [[43.25, 36.42], [43.4, 36.6], [43.62, 36.62], [43.66, 36.48], [43.45, 36.36], [43.28, 36.36]] },
  // Their weekly report leaves the client's emergency number blank.
  { name: "HKN Energy Ltd", file: "hkn.png", aorName: "Sarsang Block", aorGovernorates: ["DUHOK"], emergencyNumbers: null,
    area: [[43.18, 36.93], [43.36, 37.04], [43.62, 37.02], [43.7, 36.92], [43.5, 36.86], [43.25, 36.86]] },
  { name: "OP Hawler Kurdistan Ltd", file: "op-hawler.png", aorName: "Erbil", aorGovernorates: ["ERBIL"], emergencyNumbers: "+964 750 257 2003",
    area: [[43.62, 36.02], [43.7, 36.3], [43.88, 36.33], [44.0, 36.18], [43.9, 35.98], [43.72, 35.95]] },
];

/**
 * Adds Harekar's known report clients (Toyota, Gazprom, DNO, HKN, OP Hawler)
 * with their real logos and details. A client already here by the same name
 * is left as it is, so edits made by hand are never overwritten. New clients
 * are added by hand with "Add client".
 */
export async function importWebsiteClients(): Promise<{ created: number }> {
  await assertReportsAccess();
  const rows = await prisma.reportClient.findMany({ select: { id: true, name: true, aorArea: true } });
  const existing = new Map(rows.map((c) => [c.name, c]));
  let created = 0;
  for (const client of KNOWN_CLIENTS) {
    const known = existing.get(client.name);
    if (known) {
      // Already here: only an outline that was never drawn is filled in.
      if (known.aorArea === null) await prisma.reportClient.update({ where: { id: known.id }, data: { aorArea: client.area } });
      continue;
    }
    const bytes = await readFile(path.join(process.cwd(), "public", "report-clients", client.file)).catch(() => null);
    await prisma.reportClient.create({
      data: {
        name: client.name,
        logoData: bytes ? new Uint8Array(bytes) : null,
        logoType: bytes ? "image/png" : null,
        emergencyNumbers: client.emergencyNumbers,
        aorName: client.aorName,
        aorGovernorates: client.aorGovernorates,
        aorArea: client.area,
      },
    });
    created += 1;
  }

  revalidatePath("/[locale]/admin/sources", "page");
  return { created };
}
