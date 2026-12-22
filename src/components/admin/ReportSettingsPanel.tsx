"use client";

import { LogoLibrary } from "@/components/admin/ReportLogos";
import type { ReportLogoInfo } from "@/lib/report-logos";
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import Panel from "@/components/admin/Panel";
import { ReportLookEditor } from "@/components/admin/ReportLookEditor";
import { resetReportSettings, saveReportSettings } from "@/app/[locale]/admin/sources/settings-actions";
import {
  DEFAULT_REPORT_SETTINGS,
  SECTION_KEYS,
  type ReportSettings,
  type SectionSetting,
  type ThreatPair,
} from "@/lib/report-settings";
import { THREAT_LEVELS, type ThreatLevel } from "@/lib/report-shape";

const MAX_PHOTO_BYTES = 4 * 1024 * 1024;
const input =
  "border-bone/16 bg-white text-bone focus:border-gold min-h-9 w-full rounded-md border px-2.5 text-xs outline-none";
const area = `${input} min-h-20 py-2 leading-relaxed`;
const small = "border-bone/26 text-bone/75 hover:border-gold min-h-8 cursor-pointer rounded-md border bg-white px-2.5 text-[11px] disabled:opacity-40";

/**
 * Report settings: everything in the Weekly, Monthly, six-week and Yearly
 * reports that is not news — the cover photo, section order and titles, the
 * fixed wording, the threat table, contacts and footer. "Save as default"
 * applies to every report downloaded from then on; "Reset" goes back to the
 * wording of Harekar's own report files.
 */
export default function ReportSettingsPanel({
  initial,
  photoVersion,
  logos: initialLogos = [],
}: {
  initial: ReportSettings;
  photoVersion: string;
  /** The report logo library — see `report-logos.ts`. */
  logos?: ReportLogoInfo[];
}) {
  const t = useTranslations("admin.reports.settings");
  const [cfg, setCfg] = useState<ReportSettings>(initial);
  const [logos, setLogos] = useState<ReportLogoInfo[]>(initialLogos);
  const [open, setOpen] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState(`/api/admin/report-settings/photo?v=${encodeURIComponent(photoVersion)}`);
  const [resetPhoto, setResetPhoto] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const set = <K extends keyof ReportSettings>(key: K, value: ReportSettings[K]) => {
    setMessage(null);
    setCfg((c) => ({ ...c, [key]: value }));
  };

  const save = () =>
    start(async () => {
      const fd = new FormData();
      fd.set("data", JSON.stringify(cfg));
      if (photo) fd.set("photo", photo);
      else if (resetPhoto) fd.set("resetPhoto", "1");
      const result = await saveReportSettings(fd);
      if (result.status === "ok") {
        setPhoto(null);
        setResetPhoto(false);
        setMessage({ ok: true, text: t("saved") });
      } else setMessage({ ok: false, text: t(`errors.${result.reason}`) });
    });

  const reset = () => {
    if (!window.confirm(t("resetConfirm"))) return;
    start(async () => {
      const result = await resetReportSettings();
      if (result.status === "ok") {
        setCfg(DEFAULT_REPORT_SETTINGS);
        setPhoto(null);
        setResetPhoto(false);
        setPhotoPreview(`/api/admin/report-settings/photo?v=${Date.now()}`);
        setMessage({ ok: true, text: t("resetDone") });
      } else setMessage({ ok: false, text: t("errors.failed") });
    });
  };

  return (
    <Panel
      label={t("title")}
      action={
        <button type="button" onClick={() => setOpen((o) => !o)} className={`${small} ms-auto`}>
          {open ? t("hide") : t("show")}
        </button>
      }
    >
      <div className="space-y-5 p-4">
        <p className="text-bone/55 text-xs leading-relaxed">{t("intro")}</p>
        {open && (
          <>
            {/* Logos: the library and Harekar's default logo */}
            <Group title={t("logos.title")} hint={t("logos.hint")}>
              <LogoLibrary
                logos={logos}
                onLogosChange={setLogos}
                harekarLogoId={cfg.harekarLogoId}
                onPickHarekar={(id) => set("harekarLogoId", id)}
              />
            </Group>

            {/* Look: colours, font, text size — every report PDF */}
            <Group title={t("look.title")} hint={t("look.hint")}>
              <ReportLookEditor value={cfg.style} onChange={(style) => set("style", style)} />
            </Group>

            {/* Cover photo */}
            <Group title={t("photo.title")}>
              <div className="flex flex-wrap items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local preview / auth-gated image */}
                <img src={photoPreview} alt="" className="border-bone/14 h-24 w-40 rounded border object-cover" />
                <div className="space-y-2">
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      setMessage(null);
                      if (!file) return;
                      if (!["image/png", "image/jpeg"].includes(file.type)) {
                        setMessage({ ok: false, text: t("errors.photoType") });
                        e.target.value = "";
                        return;
                      }
                      if (file.size > MAX_PHOTO_BYTES) {
                        setMessage({ ok: false, text: t("errors.photoSize") });
                        e.target.value = "";
                        return;
                      }
                      setPhoto(file);
                      setResetPhoto(false);
                      setPhotoPreview(URL.createObjectURL(file));
                    }}
                    className="text-bone/70 block text-xs file:me-2 file:cursor-pointer file:rounded file:border file:border-bone/20 file:bg-white file:px-2 file:py-1"
                  />
                  <button
                    type="button"
                    className={small}
                    onClick={() => {
                      setPhoto(null);
                      setResetPhoto(true);
                      setPhotoPreview("/api/admin/report-settings/photo?default=1");
                    }}
                  >
                    {t("photo.original")}
                  </button>
                  <p className="text-bone/45 text-[11px]">{t("photo.hint")}</p>
                </div>
              </div>
            </Group>

            {/* Sections */}
            <Group title={t("sections.title")} hint={t("sections.hint")}>
              <div className="grid gap-4 md:grid-cols-2">
                {(["standard", "assessment"] as const).map((style) => (
                  <SectionList
                    key={style}
                    label={t(`sections.${style}`)}
                    list={cfg.sections[style]}
                    titles={cfg.titles}
                    onChange={(list) => set("sections", { ...cfg.sections, [style]: list })}
                    showLabel={t("sections.showIt")}
                    upLabel={t("sections.up")}
                    downLabel={t("sections.down")}
                  />
                ))}
              </div>
            </Group>

            <Group title={t("titles")}>
              <div className="grid gap-2 sm:grid-cols-2">
                {SECTION_KEYS.map((key) => (
                  <Field key={key} label={DEFAULT_REPORT_SETTINGS.titles[key]}>
                    <input
                      value={cfg.titles[key]}
                      onChange={(e) => set("titles", { ...cfg.titles, [key]: e.target.value })}
                      className={input}
                    />
                  </Field>
                ))}
              </div>
            </Group>

            {/* Cover wording */}
            <Group title={t("cover.title")} hint={t("cover.hint")}>
              <div className="grid gap-2 sm:grid-cols-3">
                {(["politicalKurdistan", "politicalIraq", "crime", "community", "routes"] as const).map((key) => (
                  <Field key={key} label={t(`cover.${key}`)}>
                    <input
                      value={cfg.cover[key]}
                      onChange={(e) => set("cover", { ...cfg.cover, [key]: e.target.value })}
                      className={input}
                    />
                  </Field>
                ))}
              </div>
            </Group>

            {/* General summary */}
            <Group title={t("summary.title")} hint={t("summary.hint", { client: "{client}", aor: "{aor}", events: "{events}" })}>
              <div className="grid gap-2 md:grid-cols-2">
                {(["kurdistan", "kurdistanHigh", "iraq", "aor"] as const).map((key) => (
                  <Field key={key} label={t(`summary.${key}`)}>
                    <textarea
                      value={cfg.summary[key]}
                      onChange={(e) => set("summary", { ...cfg.summary, [key]: e.target.value })}
                      className={area}
                      rows={4}
                    />
                  </Field>
                ))}
              </div>
              <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={cfg.summary.showTrends}
                  onChange={(e) => set("summary", { ...cfg.summary, showTrends: e.target.checked })}
                />
                {t("summary.showTrends")}
              </label>
            </Group>

            {/* Threat table */}
            <Group title={t("threat.title")} hint={t("threat.hint")}>
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label={t("threat.cityLabel")}>
                  <input
                    value={cfg.threatTable.cityLabel}
                    onChange={(e) => set("threatTable", { ...cfg.threatTable, cityLabel: e.target.value })}
                    className={input}
                  />
                </Field>
                <Field label={t("threat.northLabel")}>
                  <input
                    value={cfg.threatTable.northLabel}
                    onChange={(e) => set("threatTable", { ...cfg.threatTable, northLabel: e.target.value })}
                    className={input}
                  />
                </Field>
              </div>
              <div className="mt-2 overflow-x-auto">
                <table className="text-xs">
                  <thead>
                    <tr className="text-bone/60 text-[11px]">
                      <th className="pe-3 text-start font-normal" />
                      <th className="pe-3 text-start font-normal">{t("threat.crime")}</th>
                      <th className="text-start font-normal">{t("threat.political")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(["city", "aor", "kurdistan", "north", "iraq"] as const).map((row) => (
                      <tr key={row}>
                        <td className="text-bone/75 py-1 pe-3">{t(`threat.rows.${row}`)}</td>
                        {(["crime", "political"] as const).map((col) => (
                          <td key={col} className="py-1 pe-3">
                            <LevelSelect
                              value={cfg.threatTable[row][col]}
                              onChange={(value) =>
                                set("threatTable", {
                                  ...cfg.threatTable,
                                  [row]: { ...cfg.threatTable[row], [col]: value } as ThreatPair,
                                })
                              }
                            />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Group>

            {/* Acronyms: which ones print */}
            <Group title={t("acronyms.title")} hint={t("acronyms.hint")}>
              <Field label={t("acronyms.print")}>
                <select
                  value={cfg.acronymsPrint}
                  onChange={(e) => set("acronymsPrint", e.target.value === "used" ? "used" : "all")}
                  className={`${input} cursor-pointer sm:max-w-sm`}
                >
                  <option value="all">{t("acronyms.all")}</option>
                  <option value="used">{t("acronyms.used")}</option>
                </select>
              </Field>
            </Group>

            {/* Contacts */}
            <Group title={t("contacts.title")} hint={t("contacts.hint")}>
              <div className="grid gap-2 sm:grid-cols-2">
                <Field label={t("contacts.emergency")}>
                  <input
                    dir="ltr"
                    value={cfg.contacts.emergency}
                    onChange={(e) => set("contacts", { ...cfg.contacts, emergency: e.target.value })}
                    className={`${input} text-start`}
                  />
                </Field>
                <Field label={t("contacts.emails")}>
                  <textarea
                    dir="ltr"
                    value={cfg.contacts.emails}
                    onChange={(e) => set("contacts", { ...cfg.contacts, emails: e.target.value })}
                    className={`${area} min-h-14 text-start`}
                    rows={2}
                  />
                </Field>
              </div>
              <div className="mt-3 grid gap-3 md:grid-cols-3">
                {cfg.contacts.offices.map((office, i) => (
                  <div key={i} className="border-bone/14 space-y-1.5 rounded-md border bg-white p-2">
                    <input
                      value={office.title}
                      onChange={(e) =>
                        set("contacts", {
                          ...cfg.contacts,
                          offices: cfg.contacts.offices.map((o, k) => (k === i ? { ...o, title: e.target.value } : o)),
                        })
                      }
                      className={input}
                      aria-label={t("contacts.officeTitle")}
                    />
                    <textarea
                      dir="ltr"
                      value={office.lines}
                      onChange={(e) =>
                        set("contacts", {
                          ...cfg.contacts,
                          offices: cfg.contacts.offices.map((o, k) => (k === i ? { ...o, lines: e.target.value } : o)),
                        })
                      }
                      className={`${area} text-start`}
                      rows={5}
                      aria-label={t("contacts.officeLines")}
                    />
                    <button
                      type="button"
                      className={`${small} hover:text-status-critical`}
                      onClick={() => set("contacts", { ...cfg.contacts, offices: cfg.contacts.offices.filter((_, k) => k !== i) })}
                    >
                      {t("contacts.remove")}
                    </button>
                  </div>
                ))}
              </div>
              {cfg.contacts.offices.length < 8 && (
                <button
                  type="button"
                  className={`${small} mt-2`}
                  onClick={() => set("contacts", { ...cfg.contacts, offices: [...cfg.contacts.offices, { title: "", lines: "" }] })}
                >
                  + {t("contacts.add")}
                </button>
              )}
            </Group>

            <Group title={t("links.title")} hint={t("links.hint")}>
              <div className="flex flex-wrap gap-4">
                {(["WEEKLY", "MONTHLY", "CUSTOM", "YEARLY"] as const).map((kind) => (
                  <label key={kind} className="flex cursor-pointer items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      checked={cfg.sourceLinks[kind]}
                      onChange={(e) => set("sourceLinks", { ...cfg.sourceLinks, [kind]: e.target.checked })}
                    />
                    {t(`links.${kind}`)}
                  </label>
                ))}
              </div>
            </Group>

            <Group title={t("footer")}>
              <textarea value={cfg.footer} onChange={(e) => set("footer", e.target.value)} className={`${area} min-h-14`} rows={2} />
            </Group>

            <div className="border-bone/10 flex flex-wrap items-center gap-2 border-t pt-3">
              <button
                type="button"
                disabled={pending}
                onClick={save}
                className="bg-gold text-ink hover:bg-gold-bright min-h-10 cursor-pointer rounded-md px-4 text-xs font-semibold transition-colors disabled:opacity-40"
              >
                {pending ? t("saving") : t("save")}
              </button>
              <button type="button" disabled={pending} onClick={reset} className={`${small} min-h-10 hover:text-status-critical`}>
                {t("reset")}
              </button>
              {message && (
                <p className={`text-xs ${message.ok ? "text-status-clear" : "text-status-critical"}`} role="status">
                  {message.text}
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </Panel>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="text-bone mb-0.5 text-xs font-semibold">{title}</h4>
      {hint && <p className="text-bone/50 mb-2 text-[11px] leading-relaxed">{hint}</p>}
      {!hint && <div className="mb-2" />}
      {children}
    </section>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-bone/60 mb-1 block text-[11px]">{label}</span>
      {children}
    </label>
  );
}

function LevelSelect({ value, onChange }: { value: ThreatLevel; onChange: (value: ThreatLevel) => void }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value as ThreatLevel)} className={`${input} min-h-8 w-32`}>
      {THREAT_LEVELS.map((level) => (
        <option key={level} value={level}>
          {level}
        </option>
      ))}
    </select>
  );
}

function SectionList({
  label,
  list,
  titles,
  onChange,
  showLabel,
  upLabel,
  downLabel,
}: {
  label: string;
  list: SectionSetting[];
  titles: Record<string, string>;
  onChange: (list: SectionSetting[]) => void;
  showLabel: string;
  upLabel: string;
  downLabel: string;
}) {
  const move = (i: number, by: number) => {
    const next = [...list];
    const [item] = next.splice(i, 1);
    next.splice(i + by, 0, item);
    onChange(next);
  };
  return (
    <div className="border-bone/14 rounded-md border bg-white p-2">
      <p className="text-bone mb-1.5 text-[11px] font-semibold">{label}</p>
      <ol className="space-y-1">
        {list.map((section, i) => (
          <li key={section.key} className="flex items-center gap-2 text-xs">
            <span className="text-bone/45 w-5 text-end tabular-nums">{section.show ? `${list.slice(0, i + 1).filter((s) => s.show).length}.` : ""}</span>
            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5">
              <input
                type="checkbox"
                checked={section.show}
                aria-label={showLabel}
                onChange={(e) => onChange(list.map((s, k) => (k === i ? { ...s, show: e.target.checked } : s)))}
              />
              <span className={`truncate ${section.show ? "text-bone" : "text-bone/40 line-through"}`}>{titles[section.key]}</span>
            </label>
            <button type="button" className={small} disabled={i === 0} onClick={() => move(i, -1)} aria-label={upLabel}>
              ↑
            </button>
            <button type="button" className={small} disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label={downLabel}>
              ↓
            </button>
          </li>
        ))}
      </ol>
    </div>
  );
}
