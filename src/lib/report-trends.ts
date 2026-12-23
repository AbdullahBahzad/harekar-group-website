import { totalCasualties } from "@/lib/casualties";
import { placesOf } from "@/lib/report-geo";
import type { PeriodKind } from "@/lib/report-periods";
import type { GovernorateKey, ReportNewsItem } from "@/lib/report-shape";
import { CLASSIFICATION_LABEL, GOVERNORATE_LABEL } from "@/lib/pdf/report-labels";

/**
 * The "Security trends" lines of the Weekly, Monthly, six-week and Yearly
 * reports, written from the saved events themselves — counts, the event
 * types and governorates that moved most, casualties, and the client's area
 * — each compared with the period just before. Plain sentences built from
 * numbers: nothing is guessed, and a figure that cannot be compared (no
 * previous data) is stated on its own.
 */

const PERIOD_WORD: Record<PeriodKind, string> = {
  WEEKLY: "week",
  MONTHLY: "month",
  SIXMONTH: "six months",
  YEARLY: "year",
  CUSTOM: "period",
};

function count<K extends string>(keys: (K | null | undefined)[]): Map<K, number> {
  const map = new Map<K, number>();
  for (const key of keys) if (key) map.set(key, (map.get(key) ?? 0) + 1);
  return map;
}

function change(now: number, before: number | null): string {
  if (before === null) return "";
  if (before === now) return ` (unchanged from the previous ${"{p}"})`;
  if (before === 0) return ` (none in the previous ${"{p}"})`;
  const pct = Math.round(((now - before) / before) * 100);
  return ` (${pct > 0 ? "up" : "down"} ${Math.abs(pct)}% from ${before} in the previous ${"{p}"})`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function buildTrends({
  kind,
  current,
  previous,
  aor,
}: {
  kind: PeriodKind;
  current: ReportNewsItem[];
  /** The period just before, or null when nothing was saved then. */
  previous: ReportNewsItem[] | null;
  aor?: { name: string; governorates: GovernorateKey[] } | null;
}): string[] {
  const p = PERIOD_WORD[kind];
  const lines: string[] = [];
  const prev = previous && previous.length > 0 ? previous : null;
  const fill = (text: string) => text.replaceAll("{p}", p);

  if (current.length === 0) return [`No significant events were recorded during this ${p}.`];

  lines.push(fill(`${plural(current.length, "significant event")} recorded this ${p}${change(current.length, prev ? prev.length : null)}.`));

  const security = (items: ReportNewsItem[]) => items.filter((i) => i.category === "SECURITY").length;
  const sec = security(current);
  if (sec > 0) lines.push(fill(`${plural(sec, "security incident")}${change(sec, prev ? security(prev) : null)}.`));

  // Event types: the four most reported, each against the previous period.
  const types = count(current.map((i) => (i.classification && i.classification !== "GENERAL" ? i.classification : null)));
  const prevTypes = prev ? count(prev.map((i) => i.classification ?? null)) : null;
  const topTypes = [...types].sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (topTypes.length > 0) {
    const parts = topTypes.map(([type, n]) => {
      const before = prevTypes ? (prevTypes.get(type) ?? 0) : null;
      const arrow = before === null ? "" : n > before ? ` ↑ from ${before}` : n < before ? ` ↓ from ${before}` : " =";
      return `${CLASSIFICATION_LABEL[type] ?? type} ${n}${arrow}`;
    });
    lines.push(`Most reported event types: ${parts.join(", ")}.`);
  }

  // Governorates with the most events.
  const govs = count(current.flatMap((i) => [...new Set(placesOf(i).map((pl) => pl.governorate).filter((g): g is GovernorateKey => Boolean(g)))]));
  const topGovs = [...govs].sort((a, b) => b[1] - a[1]).slice(0, 4);
  if (topGovs.length > 0) {
    lines.push(`Most affected governorates: ${topGovs.map(([g, n]) => `${GOVERNORATE_LABEL[g]} ${n}`).join(", ")}.`);
  }

  // Casualties as the stories report them.
  const cas = totalCasualties(current);
  if (cas.killed > 0 || cas.injured > 0) {
    const before = prev ? totalCasualties(prev) : null;
    lines.push(
      fill(
        `Casualties reported: ${plural(cas.killed, "killed", "killed")} and ${plural(cas.injured, "injured", "injured")}` +
          (before ? ` (previous ${"{p}"}: ${before.killed} killed, ${before.injured} injured)` : "") +
          ".",
      ),
    );
  }

  if (aor && aor.governorates.length > 0) {
    const inAor = (items: ReportNewsItem[]) =>
      items.filter((i) => placesOf(i).some((pl) => pl.governorate != null && aor.governorates.includes(pl.governorate))).length;
    const n = inAor(current);
    lines.push(fill(`Area of operations (${aor.name}): ${plural(n, "event")}${change(n, prev ? inAor(prev) : null)}.`));
  }

  return lines;
}
