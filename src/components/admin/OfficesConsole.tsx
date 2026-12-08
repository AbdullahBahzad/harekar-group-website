"use client";

import { useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { saveOffices, type OfficesResult } from "@/app/[locale]/admin/offices/actions";
import { normalizePlace } from "@/lib/office-place";
import type { SiteOffice } from "@/lib/site-offices";

const input = "border-bone/16 bg-white text-bone focus:border-gold w-full border px-2.5 py-1.5 text-sm outline-none transition-colors";
const small = "border-bone/26 text-bone/75 hover:border-gold min-h-8 cursor-pointer border bg-white px-2.5 text-xs disabled:opacity-40";

/** The same keyless Google Maps embed the contact section uses. */
function embedUrl(place: string, locale: string) {
  const q = place.replace(/\+/g, "%2B").replace(/\s+/g, "+");
  return `https://www.google.com/maps/embed?origin=mfe&pb=!1m3!2m1!1s${q}!6i14!3m1!1s${locale}!5m1!1s${locale}`;
}

/**
 * admin › Offices: the tabs and map of the contact section. Each office's
 * name in three languages and where its map points, with a live map preview;
 * shown or hidden, moved, removed or added, saved as one list.
 */
export default function OfficesConsole({ initial }: { initial: SiteOffice[] }) {
  const t = useTranslations("admin.offices");
  const tc = useTranslations("admin.common");
  const locale = useLocale();
  const [offices, setOffices] = useState<SiteOffice[]>(initial);
  const [preview, setPreview] = useState(0);
  const [result, setResult] = useState<OfficesResult | null>(null);
  const [pending, startTransition] = useTransition();

  const set = (i: number, patch: Partial<SiteOffice>) => {
    setResult(null);
    setOffices(offices.map((o, k) => (k === i ? { ...o, ...patch } : o)));
  };
  const move = (i: number, by: number) => {
    const next = [...offices];
    const [item] = next.splice(i, 1);
    next.splice(i + by, 0, item);
    setOffices(next);
    setPreview(i + by);
  };
  const remove = (i: number) => {
    if (!window.confirm(t("confirmRemove", { name: offices[i].nameEn || "—" }))) return;
    setOffices(offices.filter((_, k) => k !== i));
    setPreview(0);
  };
  const save = () =>
    startTransition(async () => {
      try {
        setResult(await saveOffices(offices));
      } catch {
        setResult({ status: "error", reason: "failed" });
      }
    });

  const shown = offices[preview] ?? offices[0];
  const previewPlace = shown ? normalizePlace(shown.place) : "";

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_26rem]">
      <div className="space-y-3">
        {offices.map((o, i) => (
          <div
            key={i}
            onFocus={() => setPreview(i)}
            className={`border bg-white p-4 ${i === preview ? "border-gold" : "border-bone/12"} ${o.show ? "" : "opacity-60"}`}
          >
            <div className="grid gap-2 sm:grid-cols-3">
              {(["En", "Ar", "Ku"] as const).map((lang) => (
                <label key={lang} className="block">
                  <span className="text-bone/55 mb-0.5 block text-[10px] uppercase">
                    {t("name")} · {tc(lang === "En" ? "english" : lang === "Ar" ? "arabic" : "kurdish")}
                  </span>
                  <input
                    value={o[`name${lang}`]}
                    onChange={(e) => set(i, { [`name${lang}`]: e.target.value })}
                    dir={lang === "En" ? "ltr" : "rtl"}
                    className={input}
                  />
                </label>
              ))}
            </div>
            <label className="mt-2 block">
              <span className="text-bone/55 mb-0.5 block text-[10px] uppercase">{t("place")}</span>
              <input value={o.place} onChange={(e) => set(i, { place: e.target.value })} dir="ltr" className={input} />
            </label>
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              <label className="text-bone/70 me-2 flex cursor-pointer items-center gap-1.5 text-xs">
                <input type="checkbox" checked={o.show} onChange={(e) => set(i, { show: e.target.checked })} className="size-3.5" />
                {t("show")}
              </label>
              <button type="button" className={small} onClick={() => setPreview(i)}>
                {t("preview")}
              </button>
              <button type="button" className={small} disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("up")}>↑</button>
              <button type="button" className={small} disabled={i === offices.length - 1} onClick={() => move(i, 1)} aria-label={t("down")}>↓</button>
              <button type="button" className={`${small} hover:text-status-critical ms-auto`} onClick={() => remove(i)}>
                {t("remove")}
              </button>
            </div>
          </div>
        ))}

        <button
          type="button"
          className={small}
          onClick={() => {
            setOffices([...offices, { id: "", nameEn: "", nameAr: "", nameKu: "", place: "", show: true }]);
            setPreview(offices.length);
          }}
        >
          + {t("add")}
        </button>

        {result && (
          <p
            role="status"
            className={`border px-4 py-2 text-sm ${
              result.status === "ok"
                ? "border-status-clear/40 bg-status-clear/10 text-status-clear"
                : "border-status-critical/40 bg-status-critical/10 text-status-critical"
            }`}
          >
            {result.status === "ok" ? tc("saved") : t(`errors.${result.reason}`, { office: result.office ?? "" })}
          </p>
        )}
        <div className="sticky bottom-4">
          <button
            type="button"
            onClick={save}
            disabled={pending}
            className="bg-gold text-ink hover:bg-gold-bright w-full cursor-pointer rounded-xl px-5 py-3 text-sm font-medium shadow-lg transition-colors disabled:opacity-50"
          >
            {pending ? tc("saving") : t("save")}
          </button>
        </div>
      </div>

      <aside className="space-y-2 xl:sticky xl:top-6 xl:self-start">
        <p className="text-bone/70 text-xs font-semibold">
          {t("mapOf")} {shown?.nameEn || "—"}
        </p>
        <div className="border-bone/12 h-80 overflow-hidden border bg-white">
          {previewPlace && !/^https?:\/\//i.test(previewPlace) ? (
            <iframe key={previewPlace} src={embedUrl(previewPlace, locale)} title={t("mapOf")} className="h-full w-full" style={{ border: 0 }} loading="lazy" />
          ) : (
            <p className="text-bone/50 p-6 text-sm">{t("noPreview")}</p>
          )}
        </div>
        <p className="text-bone/50 text-[11px] leading-relaxed">{t("placeHint")}</p>
      </aside>
    </div>
  );
}
