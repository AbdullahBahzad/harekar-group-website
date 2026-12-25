"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import type { ReportDraft } from "@/lib/report-draft";
import { PERIOD_KINDS, periodFor, type PeriodKind } from "@/lib/report-periods";
import { deletePeriodReport, savePeriodReport } from "@/app/[locale]/admin/sources/editor-actions";
import ReportEditor from "./ReportEditor";

/**
 * A period report in the report editor: pick the kind, dates and client;
 * publish it (one per period and client) or take a published one back.
 */
export default function PeriodEditor({
  initial,
  storedId: initialStoredId,
  clients,
  logos,
  acronymCount,
  acronyms = [],
}: {
  initial: ReportDraft;
  storedId: string | null;
  clients: { id: string; name: string; hasLogo: boolean }[];
  logos: { id: string; name: string }[];
  acronymCount: number;
  acronyms?: { term: string; definition: string }[];
}) {
  const t = useTranslations("admin.reports.editor");
  const locale = useLocale();
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [storedId, setStoredId] = useState(initialStoredId);
  const [note, setNote] = useState<string | null>(null);
  const [isPending, start] = useTransition();

  function go(kind: string, from: string, to: string, client: string | null) {
    const period = kind === "CUSTOM" ? periodFor("CUSTOM", from, to) : periodFor(kind as PeriodKind, from);
    if (!period) return;
    const q = new URLSearchParams({ kind, from: period.from, to: period.to, ...(client ? { client } : {}) });
    router.push(`/admin/sources/period?${q}`, { locale });
  }

  const select = "border-bone/20 min-h-9 border bg-white px-2 text-xs";
  const toolbar = (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <select value={draft.kind} onChange={(e) => go(e.target.value, draft.from, draft.to, draft.clientId)} className={select} aria-label={t("kind")}>
        {PERIOD_KINDS.map((k) => (
          <option key={k} value={k}>
            {t(`kinds.${k}`)}
          </option>
        ))}
      </select>
      <input type="date" value={draft.from} onChange={(e) => e.target.value && go(draft.kind, e.target.value, draft.kind === "CUSTOM" ? draft.to : e.target.value, draft.clientId)} className={select} aria-label={t("from")} />
      {draft.kind === "CUSTOM" && (
        <input type="date" value={draft.to} onChange={(e) => e.target.value && go(draft.kind, draft.from, e.target.value, draft.clientId)} className={select} aria-label={t("to")} />
      )}
      <select value={draft.clientId ?? ""} onChange={(e) => go(draft.kind, draft.from, draft.to, e.target.value || null)} className={select} aria-label={t("client")}>
        <option value="">{t("allClients")}</option>
        {clients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </div>
  );

  return (
    <div className="space-y-2">
      <p className="text-bone/60 text-xs">
        {storedId ? t("periodPublished") : t("periodFromDailies", { count: initial.items.length })}{" "}
        {storedId && (
          <button
            type="button"
            className="text-status-critical underline"
            onClick={() => {
              if (!window.confirm(t("unpublishConfirm"))) return;
              start(async () => {
                const r = await deletePeriodReport(storedId);
                if (r.status === "ok") {
                  setStoredId(null);
                  router.refresh();
                }
              });
            }}
          >
            {t("unpublish")}
          </button>
        )}
      </p>
      {note && <p className="border-status-clear/40 bg-status-clear/10 text-status-clear border px-3 py-1.5 text-xs">{t(note)}</p>}
      <ReportEditor
        draft={draft}
        onChange={setDraft}
        saving={isPending}
        canSave
        saveLabel={storedId ? t("updatePublished") : t("publish")}
        toolbar={toolbar}
        clients={clients}
        logos={logos}
        acronymCount={acronymCount}
        acronyms={acronyms}
        onSave={() =>
          start(async () => {
            const r = await savePeriodReport(draft);
            if (r.status === "ok") {
              setStoredId(r.id);
              setNote("periodSaved");
              setTimeout(() => setNote(null), 4000);
            } else setNote("periodSaveFailed");
          })
        }
        onDiscard={() => {
          setDraft(initial);
          router.push("/admin/sources", { locale });
        }}
      />
    </div>
  );
}
