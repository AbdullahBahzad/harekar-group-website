"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { deleteReportLogo, uploadReportLogo } from "@/app/[locale]/admin/sources/settings-actions";
import type { ReportLogoInfo } from "@/lib/report-logos";

/**
 * The report logo library (`lib/report-logos.ts`): upload, delete, and pick
 * which logo goes on reports — in Report settings (Harekar's default) and in
 * History's export box (Harekar's and the client's, for one download).
 */

const ORIGINAL_SRC = "/pdf/harekar-guarding-logo.png";
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
export const logoSrc = (id: string) => `/api/admin/report-logos/${encodeURIComponent(id)}`;

const small =
  "border-bone/26 text-bone/75 hover:border-gold min-h-8 cursor-pointer rounded-md border bg-white px-2.5 text-[11px] disabled:cursor-default disabled:opacity-40";
const control = "border-bone/16 text-bone focus:border-gold min-h-8 rounded-md border bg-white px-2 text-xs outline-none";

/** Name + file → a new library logo. */
export function LogoUpload({ onUploaded }: { onUploaded: (logo: ReportLogoInfo) => void }) {
  const t = useTranslations("admin.reports.logos");
  const [name, setName] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [inputKey, setInputKey] = useState(0);

  const upload = () => {
    if (!file) return;
    start(async () => {
      const fd = new FormData();
      fd.set("name", name);
      fd.set("file", file);
      const result = await uploadReportLogo(fd);
      if (result.status === "ok") {
        onUploaded(result.logo);
        setName("");
        setFile(null);
        setInputKey((k) => k + 1);
        setError(null);
      } else setError(t(`errors.${result.reason}`));
    });
  };

  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="block text-[11px]">
        <span className="text-bone/60 mb-0.5 block">{t("name")}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t("namePlaceholder")} className={`${control} w-44`} maxLength={80} />
      </label>
      <input
        key={inputKey}
        type="file"
        accept="image/png,image/jpeg"
        aria-label={t("file")}
        onChange={(e) => {
          const f = e.target.files?.[0] ?? null;
          setError(null);
          if (f && !["image/png", "image/jpeg"].includes(f.type)) {
            setError(t("errors.logoType"));
            return setFile(null);
          }
          if (f && f.size > MAX_LOGO_BYTES) {
            setError(t("errors.logoSize"));
            return setFile(null);
          }
          setFile(f);
        }}
        className="text-bone/70 max-w-56 text-xs file:me-2 file:cursor-pointer file:rounded file:border file:border-bone/20 file:bg-white file:px-2 file:py-1"
      />
      <button type="button" onClick={upload} disabled={!file || pending} className={small}>
        {pending ? t("uploading") : t("upload")}
      </button>
      {error && <p className="text-status-critical w-full text-[11px]">{error}</p>}
    </div>
  );
}

/** Report settings: the library, and Harekar's default logo on every report. */
export function LogoLibrary({
  logos,
  onLogosChange,
  harekarLogoId,
  onPickHarekar,
}: {
  logos: ReportLogoInfo[];
  onLogosChange: (logos: ReportLogoInfo[]) => void;
  harekarLogoId: string | null;
  onPickHarekar: (id: string | null) => void;
}) {
  const t = useTranslations("admin.reports.logos");
  const [pending, start] = useTransition();
  const remove = (logo: ReportLogoInfo) => {
    if (!window.confirm(t("deleteConfirm", { name: logo.name }))) return;
    start(async () => {
      await deleteReportLogo(logo.id);
      onLogosChange(logos.filter((l) => l.id !== logo.id));
      if (harekarLogoId === logo.id) onPickHarekar(null);
    });
  };
  const card = (on: boolean) =>
    `flex w-40 cursor-pointer flex-col gap-1.5 rounded-md border p-2 text-[11px] transition-colors ${on ? "border-gold bg-gold/10" : "border-bone/14 bg-white hover:border-gold"}`;

  return (
    <div className="space-y-3">
      <p className="text-bone/60 text-[11px]">{t("harekarDefault")}</p>
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t("harekarDefault")}>
        <label className={card(harekarLogoId === null)}>
          <input type="radio" className="sr-only" checked={harekarLogoId === null} onChange={() => onPickHarekar(null)} />
          {/* eslint-disable-next-line @next/next/no-img-element -- a small preview of a PDF asset */}
          <img src={ORIGINAL_SRC} alt="" className="h-14 w-full object-contain" />
          <span className="text-bone font-semibold">{t("original")}</span>
        </label>
        {logos.map((logo) => (
          <div key={logo.id} className="relative">
            <label className={card(harekarLogoId === logo.id)}>
              <input type="radio" className="sr-only" checked={harekarLogoId === logo.id} onChange={() => onPickHarekar(logo.id)} />
              {/* eslint-disable-next-line @next/next/no-img-element -- auth-gated library logo */}
              <img src={logoSrc(logo.id)} alt="" className="h-14 w-full object-contain" />
              <span className="text-bone truncate font-semibold" title={logo.name}>
                {logo.name}
              </span>
            </label>
            <button
              type="button"
              disabled={pending}
              onClick={() => remove(logo)}
              className="text-bone/50 hover:text-status-critical absolute end-1 top-1 cursor-pointer rounded bg-white/90 px-1 text-[10px]"
              aria-label={t("delete", { name: logo.name })}
            >
              ✕
            </button>
          </div>
        ))}
      </div>
      <p className="text-bone/45 text-[10px]">{t("libraryHint")}</p>
      <LogoUpload onUploaded={(logo) => onLogosChange([logo, ...logos])} />
    </div>
  );
}

/**
 * History's export box: Harekar's and the client's logo for one download.
 * `harekar`: "" = Report settings' default, "original", or a library id.
 * `client`: "" = the chosen client's own logo, "none", or a library id.
 */
export function LogoChoices({
  logos,
  onLogosChange,
  harekar,
  client,
  onHarekar,
  onClient,
}: {
  logos: ReportLogoInfo[];
  onLogosChange: (logos: ReportLogoInfo[]) => void;
  harekar: string;
  client: string;
  onHarekar: (value: string) => void;
  onClient: (value: string) => void;
}) {
  const t = useTranslations("admin.reports.logos");
  const [adding, setAdding] = useState(false);
  const preview = (value: string, fallback: string | null) =>
    value === "original" ? ORIGINAL_SRC : value && value !== "none" ? logoSrc(value) : fallback;
  const harekarPreview = preview(harekar, null);
  const clientPreview = preview(client, null);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block text-[11px]">
          <span className="text-bone/60 mb-0.5 block">{t("harekarLogo")}</span>
          <span className="flex items-center gap-2">
            <select value={harekar} onChange={(e) => onHarekar(e.target.value)} className={control}>
              <option value="">{t("asDefault")}</option>
              <option value="original">{t("original")}</option>
              {logos.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            {/* eslint-disable-next-line @next/next/no-img-element -- small preview */}
            {harekarPreview && <img src={harekarPreview} alt="" className="border-bone/12 h-8 w-16 rounded border object-contain" />}
          </span>
        </label>
        <label className="block text-[11px]">
          <span className="text-bone/60 mb-0.5 block">{t("clientLogo")}</span>
          <span className="flex items-center gap-2">
            <select value={client} onChange={(e) => onClient(e.target.value)} className={control}>
              <option value="">{t("clientsOwn")}</option>
              <option value="none">{t("none")}</option>
              {logos.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
            {/* eslint-disable-next-line @next/next/no-img-element -- small preview */}
            {clientPreview && <img src={clientPreview} alt="" className="border-bone/12 h-8 w-16 rounded border object-contain" />}
          </span>
        </label>
        <button type="button" onClick={() => setAdding((a) => !a)} className={small} aria-expanded={adding}>
          {t("addNew")}
        </button>
      </div>
      {adding && (
        <LogoUpload
          onUploaded={(logo) => {
            onLogosChange([logo, ...logos]);
            setAdding(false);
          }}
        />
      )}
    </div>
  );
}
