"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import Panel from "@/components/admin/Panel";
import { deleteAcronym, saveAcronym } from "@/app/[locale]/admin/sources/settings-actions";
import { sortAcronyms } from "@/lib/pdf/acronyms";

type Row = { id: string; term: string; definition: string };

const input =
  "border-bone/16 bg-white text-bone focus:border-gold min-h-9 w-full rounded-md border px-2.5 text-xs outline-none";
const small =
  "border-bone/26 text-bone/75 hover:border-gold min-h-8 cursor-pointer rounded-md border bg-white px-2.5 text-[11px] disabled:opacity-40";

/**
 * The acronym list every report prints (client brief, 22 Dec 2026): search,
 * add, change and delete, always A–Z, no duplicates. Each change is saved at
 * once and applies to every PDF downloaded from then on.
 */
export default function AcronymsPanel({ initial }: { initial: Row[] }) {
  const t = useTranslations("admin.reports.acronyms");
  const [rows, setRows] = useState<Row[]>(() => sortAcronyms(initial));
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<Row | null>(null);
  const [term, setTerm] = useState("");
  const [definition, setDefinition] = useState("");
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => row.term.toLowerCase().includes(q) || row.definition.toLowerCase().includes(q));
  }, [rows, query]);

  const clearForm = () => {
    setEditing(null);
    setTerm("");
    setDefinition("");
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setMessage(null);
    const fd = new FormData();
    if (editing) fd.set("id", editing.id);
    fd.set("term", term);
    fd.set("definition", definition);
    start(async () => {
      const result = await saveAcronym(fd);
      if (result.status === "ok") {
        setRows((list) => sortAcronyms([...list.filter((row) => row.id !== result.acronym.id), result.acronym]));
        setMessage({ ok: true, text: t(editing ? "changed" : "added", { term: result.acronym.term }) });
        clearForm();
      } else if (result.reason === "duplicate") {
        setMessage({ ok: false, text: t("duplicate", { term: result.existing ?? term }) });
      } else {
        setMessage({ ok: false, text: t(`errors.${result.reason}`) });
      }
    });
  };

  const remove = (row: Row) => {
    if (!window.confirm(t("deleteConfirm", { term: row.term }))) return;
    setMessage(null);
    start(async () => {
      await deleteAcronym(row.id);
      setRows((list) => list.filter((r) => r.id !== row.id));
      if (editing?.id === row.id) clearForm();
    });
  };

  return (
    <Panel
      label={t("title", { count: rows.length })}
      action={
        <button type="button" onClick={() => setOpen((o) => !o)} className={`${small} ms-auto`}>
          {open ? t("hide") : t("show")}
        </button>
      }
    >
      <div className="space-y-4 p-4">
        <p className="text-bone/55 text-xs leading-relaxed">{t("intro")}</p>
        {open && (
          <>
            <form onSubmit={submit} className="grid gap-2 sm:grid-cols-[8rem_1fr_auto_auto]">
              <input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder={t("term")}
                aria-label={t("term")}
                maxLength={24}
                className={`${input} font-semibold`}
              />
              <input
                value={definition}
                onChange={(e) => setDefinition(e.target.value)}
                placeholder={t("definition")}
                aria-label={t("definition")}
                maxLength={160}
                className={input}
              />
              <button
                type="submit"
                disabled={pending || !term.trim() || !definition.trim()}
                className="bg-gold text-ink hover:bg-gold-bright min-h-9 cursor-pointer rounded-md px-3 text-xs disabled:cursor-not-allowed disabled:opacity-40"
              >
                {editing ? t("save") : t("add")}
              </button>
              {editing && (
                <button type="button" onClick={clearForm} className={small}>
                  {t("cancel")}
                </button>
              )}
            </form>

            {message && (
              <p role="status" className={`text-xs ${message.ok ? "text-status-clear" : "text-status-critical"}`}>
                {message.text}
              </p>
            )}

            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("search")}
              aria-label={t("search")}
              className={input}
            />

            {shown.length === 0 ? (
              <p className="text-bone/50 text-xs">{rows.length === 0 ? t("empty") : t("noMatch")}</p>
            ) : (
              <ul className="divide-bone/10 border-bone/12 max-h-[28rem] divide-y overflow-y-auto rounded-md border">
                {shown.map((row) => (
                  <li key={row.id} className={`flex items-center gap-3 px-3 py-1.5 text-xs ${editing?.id === row.id ? "bg-gold/10" : ""}`}>
                    <span className="w-20 shrink-0 font-semibold" dir="ltr">
                      {row.term}
                    </span>
                    <span className="text-bone/75 min-w-0 flex-1" dir="ltr">
                      {row.definition}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(row);
                        setTerm(row.term);
                        setDefinition(row.definition);
                        setMessage(null);
                      }}
                      className="text-bone/60 hover:text-gold-deep cursor-pointer"
                    >
                      {t("edit")}
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(row)}
                      disabled={pending}
                      className="text-bone/50 hover:text-status-critical cursor-pointer"
                    >
                      {t("delete")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </Panel>
  );
}
