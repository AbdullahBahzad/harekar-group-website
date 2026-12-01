"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import Panel from "@/components/admin/Panel";
import { clearLearnedTerms, deleteLearnedTerm } from "@/app/[locale]/admin/sources/settings-actions";

export type LearnedRow = {
  id: string;
  kind: "type" | "place";
  phrase: string;
  value: string;
  hits: number;
  governorate: string | null;
  /** Counts in the rules yet (see `learned.ts`): two agreeing corrections for a word; a place at once. */
  active: boolean;
};

/**
 * What the auto-filing learned from the analysts' corrections: words that
 * point to an event type and places pinned by hand. Each can be forgotten,
 * or all at once.
 */
export default function LearnedTermsPanel({ rows }: { rows: LearnedRow[] }) {
  const t = useTranslations("admin.reports.learned");
  const v = useTranslations("reportVocab");
  const [pending, start] = useTransition();
  const types = rows.filter((r) => r.kind === "type");
  const places = rows.filter((r) => r.kind === "place");

  const item = (row: LearnedRow, label: string) => (
    <li key={row.id} className="border-bone/14 flex items-center gap-2 rounded-md border bg-white px-2 py-1 text-xs">
      <span className={row.active ? "text-bone" : "text-bone/45"}>{label}</span>
      <span className="text-bone/40 text-[10px]">×{row.hits}</span>
      <button
        type="button"
        disabled={pending}
        onClick={() => start(() => deleteLearnedTerm(row.id))}
        className="text-bone/40 hover:text-status-critical ms-auto cursor-pointer text-[11px]"
        aria-label={t("forget")}
      >
        ✕
      </button>
    </li>
  );

  return (
    <Panel
      label={t("title")}
      action={
        rows.length > 0 && (
          <button
            type="button"
            disabled={pending}
            onClick={() => {
              if (window.confirm(t("clearConfirm"))) start(() => clearLearnedTerms());
            }}
            className="border-bone/26 text-bone/70 hover:text-status-critical ms-auto min-h-8 cursor-pointer rounded-md border bg-white px-2.5 text-[11px]"
          >
            {t("clear")}
          </button>
        )
      }
    >
      <div className="space-y-3 p-4">
        <p className="text-bone/55 text-xs leading-relaxed">{t("intro")}</p>
        {rows.length === 0 && <p className="text-bone/50 rounded-lg border border-dashed px-4 py-5 text-center text-xs">{t("empty")}</p>}
        {types.length > 0 && (
          <div>
            <p className="text-bone mb-1 text-[11px] font-semibold">{t("types")}</p>
            <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {types.map((row) => item(row, `“${row.phrase}” → ${v.has(`classifications.${row.value}`) ? v(`classifications.${row.value}`) : row.value}`))}
            </ul>
          </div>
        )}
        {places.length > 0 && (
          <div>
            <p className="text-bone mb-1 text-[11px] font-semibold">{t("places")}</p>
            <ul className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
              {places.map((row) =>
                item(row, `${row.value}${row.governorate ? ` — ${v.has(`governorates.${row.governorate}`) ? v(`governorates.${row.governorate}`) : row.governorate}` : ""}`),
              )}
            </ul>
          </div>
        )}
      </div>
    </Panel>
  );
}
