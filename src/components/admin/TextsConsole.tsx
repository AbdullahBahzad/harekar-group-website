"use client";

import { useActionState, useMemo, useState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import Panel from "@/components/admin/Panel";
import { saveTexts } from "@/app/[locale]/admin/texts/actions";
import type { EditableText, TextOverrides } from "@/lib/site-texts";

const inputClass =
  "border-bone/16 bg-white text-bone focus:border-gold w-full border px-2.5 py-1.5 text-sm outline-none transition-colors resize-y";

type SaveState = { status: "idle" | "saved" | "failed"; rejected: string[] };

/**
 * admin › All texts: every text on the public website, grouped by where it
 * appears, each in English, Arabic and Kurdish with a Hide box, plus the
 * switches for whole sections. Boxes keep their values while filtered out of
 * view, so one save always sends the whole page.
 */
export default function TextsConsole({
  texts,
  overrides,
  sections,
}: {
  texts: EditableText[];
  overrides: TextOverrides;
  sections: { name: string; shown: boolean }[];
}) {
  const t = useTranslations("admin");
  const [query, setQuery] = useState("");
  const [state, formAction] = useActionState<SaveState, FormData>(
    async (_prev, formData) => {
      try {
        const { rejected } = await saveTexts(formData);
        return { status: "saved", rejected };
      } catch {
        return { status: "failed", rejected: [] };
      }
    },
    { status: "idle", rejected: [] },
  );

  const groups = useMemo(() => {
    const map = new Map<string, EditableText[]>();
    for (const item of texts) map.set(item.group, [...(map.get(item.group) ?? []), item]);
    return [...map.entries()];
  }, [texts]);

  const q = query.trim().toLowerCase();
  const matches = (item: EditableText) => {
    if (!q) return true;
    const o = overrides[item.key];
    return [item.key, item.en, item.ar, item.ku, o?.en, o?.ar, o?.ku].some((s) => s?.toLowerCase().includes(q));
  };

  return (
    <form action={formAction} className="space-y-5">
      {state.status !== "idle" && (
        <p
          role="status"
          className={`border px-4 py-2 text-sm ${
            state.status === "failed" || state.rejected.length
              ? "border-status-critical/40 bg-status-critical/10 text-status-critical"
              : "border-status-clear/40 bg-status-clear/10 text-status-clear"
          }`}
        >
          {state.status === "failed" ? t("common.saveFailed") : t("common.saved")}
          {state.rejected.length > 0 && (
            <span className="block">
              {t("texts.rejected")} <span dir="ltr">{state.rejected.join(", ")}</span>
            </span>
          )}
        </p>
      )}

      <Panel label={t("texts.sectionsTitle")}>
        <div className="space-y-3 p-5">
          <p className="text-bone/55 text-xs">{t("texts.sectionsHint")}</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {sections.map((s) => (
              <label key={s.name} className="text-bone flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" name={`show:section:${s.name}`} defaultChecked={s.shown} className="size-4" />
                {t(`texts.sections.${s.name}`)}
              </label>
            ))}
          </div>
        </div>
      </Panel>

      <div className="bg-white sticky top-0 z-10 py-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("texts.search")}
          className={`${inputClass} py-2.5`}
        />
      </div>

      {groups.map(([group, items]) => {
        const visible = items.filter(matches);
        const changed = items.filter((i) => overrides[i.key]).length;
        return (
          <details key={group} open={Boolean(q) && visible.length > 0} className={`border-bone/12 border bg-white ${visible.length ? "" : "hidden"}`}>
            <summary className="text-bone flex cursor-pointer items-center gap-3 px-5 py-3 text-sm font-semibold">
              {t(`texts.groups.${group}`)}
              <span className="text-bone/45 text-xs font-normal">
                {t("texts.count", { count: items.length })}
                {changed > 0 && <> · {t("texts.changed", { count: changed })}</>}
              </span>
            </summary>
            <ul className="divide-bone/10 divide-y px-5 pb-4">
              {items.map((item) => (
                <TextRow key={item.key} item={item} override={overrides[item.key]} hidden={!matches(item)} />
              ))}
            </ul>
          </details>
        );
      })}

      <div className="sticky bottom-4">
        <SaveButton />
      </div>
    </form>
  );
}

function TextRow({ item, override, hidden }: { item: EditableText; override?: TextOverrides[string]; hidden: boolean }) {
  const t = useTranslations("admin");
  const long = item.en.length > 70;
  const box = (lang: "en" | "ar" | "ku", label: string, dir: "ltr" | "rtl") => (
    <label className="block">
      <span className="text-bone/50 mb-0.5 block text-[10px] tracking-[0.12em] uppercase">{label}</span>
      <textarea
        name={`t:${item.key}:${lang}`}
        dir={dir}
        rows={long ? 3 : 1}
        defaultValue={override?.[lang] ?? item[lang]}
        className={inputClass}
      />
    </label>
  );
  return (
    <li className={`space-y-2 py-3 ${hidden ? "hidden" : ""}`}>
      <div className="flex flex-wrap items-center gap-3">
        <code className="text-bone/45 text-[11px]" dir="ltr">{item.key}</code>
        {override && (override.en || override.ar || override.ku) && (
          <span className="bg-gold/15 text-gold-deep px-1.5 py-0.5 text-[10px] uppercase">{t("texts.edited")}</span>
        )}
        <label className="text-bone/70 ms-auto flex cursor-pointer items-center gap-1.5 text-xs">
          <input type="checkbox" name={`hide:${item.key}`} defaultChecked={override?.hide === true} className="size-3.5" />
          {t("texts.hide")}
        </label>
      </div>
      <div className="grid gap-2 lg:grid-cols-3">
        {box("en", t("common.english"), "ltr")}
        {box("ar", t("common.arabic"), "rtl")}
        {box("ku", t("common.kurdish"), "rtl")}
      </div>
    </li>
  );
}

function SaveButton() {
  const t = useTranslations("admin");
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="bg-gold text-ink hover:bg-gold-bright w-full cursor-pointer rounded-xl px-5 py-3 text-sm font-medium shadow-lg transition-colors disabled:cursor-not-allowed disabled:opacity-50"
    >
      {pending ? t("common.saving") : t("texts.save")}
    </button>
  );
}
