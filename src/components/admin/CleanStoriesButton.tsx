"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { cleanSavedStories } from "@/app/[locale]/admin/sources/actions";

/** Cleans stories saved before the fetching fixes; see `clean-saved-events.ts`. */
export default function CleanStoriesButton() {
  const t = useTranslations("admin.reports.export");
  const [pending, start] = useTransition();
  const [result, setResult] = useState<string | null>(null);
  return (
    <div className="border-bone/10 flex flex-wrap items-center gap-2 border-t pt-3">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            try {
              const { checked, changed } = await cleanSavedStories();
              setResult(t("cleaned", { checked, changed }));
            } catch {
              setResult(t("cleanFailed"));
            }
          })
        }
        className="border-bone/26 text-bone/75 hover:border-gold min-h-9 cursor-pointer rounded-md border bg-white px-3 text-xs disabled:opacity-40"
      >
        {pending ? t("cleaning") : t("clean")}
      </button>
      <span className="text-bone/50 text-[11px]">{result ?? t("cleanHint")}</span>
    </div>
  );
}
