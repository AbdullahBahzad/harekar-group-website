"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import Panel from "@/components/admin/Panel";
import { deleteReportClient, importWebsiteClients, saveReportClient } from "@/app/[locale]/admin/sources/client-actions";
import { GOVERNORATES } from "@/lib/report-shape";
import type { AorArea } from "@/lib/aor-area";
import AorAreaDrawer from "@/components/admin/AorAreaDrawer";

export type ReportClientRow = {
  id: string;
  name: string;
  hasLogo: boolean;
  emergencyNumbers: string | null;
  aorName: string | null;
  aorGovernorates: string[];
  aorArea: AorArea | null;
  portalEmails: string[];
  updatedAt: string;
};

const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const input =
  "border-bone/16 bg-white text-bone focus:border-gold min-h-10 w-full rounded-md border px-3 text-sm outline-none";

/**
 * Report clients (Toyota, Gazprom, ...): each one's logo, emergency numbers
 * and area of responsibility, entered once and then picked when a report is
 * made or downloaded.
 */
export default function ReportClientsPanel({ clients }: { clients: ReportClientRow[] }) {
  const t = useTranslations("admin.reports.clients");
  const [editing, setEditing] = useState<string | "new" | null>(null);

  return (
    <Panel
      label={t("title")}
      action={
        editing === null && (
          <button
            type="button"
            onClick={() => setEditing("new")}
            className="border-gold/40 text-gold-deep hover:bg-gold hover:text-ink ms-auto min-h-9 cursor-pointer rounded-md border px-3 text-xs transition-colors"
          >
            + {t("add")}
          </button>
        )
      }
    >
      <div className="space-y-3 p-4">
        <p className="text-bone/55 text-xs leading-relaxed">{t("intro")}</p>
        <ImportButton />

        {editing === "new" && <ClientForm onDone={() => setEditing(null)} />}

        {clients.length === 0 && editing !== "new" && (
          <p className="text-bone/50 rounded-lg border border-dashed px-4 py-6 text-center text-xs">{t("empty")}</p>
        )}

        <ul className="space-y-2">
          {clients.map((client) =>
            editing === client.id ? (
              <li key={client.id}>
                <ClientForm client={client} onDone={() => setEditing(null)} />
              </li>
            ) : (
              <li key={client.id} className="border-bone/14 flex flex-wrap items-center gap-3 rounded-lg border bg-white p-3">
                <div className="border-bone/10 flex h-12 w-24 shrink-0 items-center justify-center rounded border bg-white">
                  {client.hasLogo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- private, auth-gated image; next/image cannot fetch it
                    <img
                      src={`/api/admin/report-clients/${client.id}/logo?v=${encodeURIComponent(client.updatedAt)}`}
                      alt=""
                      className="max-h-10 max-w-[5.5rem] object-contain"
                    />
                  ) : (
                    <span className="text-bone/40 text-[10px]">{t("noLogo")}</span>
                  )}
                </div>
                <div className="min-w-0 flex-1 text-xs">
                  <p className="text-bone text-sm font-medium">{client.name}</p>
                  {client.emergencyNumbers && <p className="text-bone/60">{t("emergencyShort")}: {client.emergencyNumbers}</p>}
                  {client.aorName && (
                    <p className="text-bone/60">
                      {t("aorShort")}: {client.aorName}
                      {client.aorArea ? ` · ${t("area.drawn")}` : ""}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setEditing(client.id)}
                  className="border-bone/26 text-bone/75 hover:border-gold hover:text-gold-deep min-h-9 cursor-pointer rounded-md border px-3 text-xs"
                >
                  {t("edit")}
                </button>
                <DeleteButton id={client.id} name={client.name} />
              </li>
            ),
          )}
        </ul>
      </div>
    </Panel>
  );
}

function ImportButton() {
  const t = useTranslations("admin.reports.clients");
  const [pending, start] = useTransition();
  const [done, setDone] = useState<number | null>(null);
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const { created } = await importWebsiteClients();
            setDone(created);
          })
        }
        className="border-gold/40 text-gold-deep hover:bg-gold hover:text-ink min-h-9 cursor-pointer rounded-md border px-3 text-xs transition-colors disabled:opacity-40"
      >
        {pending ? t("importing") : t("import")}
      </button>
      {done !== null && <p className="text-bone/60 mt-2 text-xs">{t("imported", { count: done })}</p>}
    </div>
  );
}

function DeleteButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations("admin.reports.clients");
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => {
        if (!window.confirm(t("deleteConfirm", { name }))) return;
        const fd = new FormData();
        fd.set("id", id);
        start(() => deleteReportClient(fd));
      }}
      className="border-status-critical/40 text-status-critical hover:bg-status-critical hover:text-ink min-h-9 cursor-pointer rounded-md border px-3 text-xs transition-colors disabled:opacity-40"
    >
      {t("delete")}
    </button>
  );
}

function ClientForm({ client, onDone }: { client?: ReportClientRow; onDone: () => void }) {
  const t = useTranslations("admin.reports.clients");
  const v = useTranslations("reportVocab");
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(
    client?.hasLogo ? `/api/admin/report-clients/${client.id}/logo?v=${encodeURIComponent(client.updatedAt)}` : null,
  );
  const [removeLogo, setRemoveLogo] = useState(false);
  const [pending, start] = useTransition();

  return (
    <form
      className="border-gold/50 space-y-3 rounded-lg border bg-[#fbfaf6] p-3"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        const fd = new FormData(e.currentTarget);
        if (client) fd.set("id", client.id);
        if (removeLogo) fd.set("removeLogo", "1");
        start(async () => {
          const result = await saveReportClient(fd);
          if (result.status === "ok") onDone();
          else setError(t(`errors.${result.reason}`));
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-bone/60 mb-1 block text-[11px]">{t("name")} *</span>
          <input name="name" required defaultValue={client?.name ?? ""} className={input} />
        </label>
        <label className="block">
          <span className="text-bone/60 mb-1 block text-[11px]">{t("emergency")}</span>
          <input
            name="emergencyNumbers"
            dir="ltr"
            defaultValue={client?.emergencyNumbers ?? ""}
            placeholder="0750 000 0000 – 0750 000 0000"
            className={`${input} text-start`}
          />
        </label>
        <label className="block">
          <span className="text-bone/60 mb-1 block text-[11px]">{t("aorName")}</span>
          <input name="aorName" defaultValue={client?.aorName ?? ""} placeholder="Garmian AOR" className={input} />
        </label>
        <div>
          <span className="text-bone/60 mb-1 block text-[11px]">{t("logo")}</span>
          <div className="flex items-center gap-3">
            <div className="border-bone/14 flex h-12 w-24 shrink-0 items-center justify-center rounded border bg-white">
              {preview && !removeLogo ? (
                // eslint-disable-next-line @next/next/no-img-element -- a local preview / auth-gated image
                <img src={preview} alt="" className="max-h-10 max-w-[5.5rem] object-contain" />
              ) : (
                <span className="text-bone/40 text-[10px]">{t("noLogo")}</span>
              )}
            </div>
            <input
              type="file"
              name="logo"
              accept="image/png,image/jpeg"
              onChange={(e) => {
                const file = e.target.files?.[0];
                setError(null);
                if (!file) return;
                if (!["image/png", "image/jpeg"].includes(file.type)) {
                  setError(t("errors.logoType"));
                  e.target.value = "";
                  return;
                }
                if (file.size > MAX_LOGO_BYTES) {
                  setError(t("errors.logoSize"));
                  e.target.value = "";
                  return;
                }
                setRemoveLogo(false);
                setPreview(URL.createObjectURL(file));
              }}
              className="text-bone/70 min-w-0 text-xs file:me-2 file:cursor-pointer file:rounded file:border file:border-bone/20 file:bg-white file:px-2 file:py-1"
            />
          </div>
          {client?.hasLogo && !removeLogo && (
            <button type="button" onClick={() => setRemoveLogo(true)} className="text-bone/50 hover:text-status-critical mt-1 cursor-pointer text-[11px]">
              {t("removeLogo")}
            </button>
          )}
          <p className="text-bone/45 mt-1 text-[11px]">{t("logoHint")}</p>
        </div>
      </div>

      <fieldset>
        <legend className="text-bone/60 mb-1 text-[11px]">{t("aorGovernorates")}</legend>
        <div className="flex flex-wrap gap-1.5">
          {GOVERNORATES.map(({ key }) => (
            <label key={key} className="border-bone/16 flex cursor-pointer items-center gap-1.5 rounded-full border bg-white px-2.5 py-1 text-[11px]">
              <input type="checkbox" name="aorGovernorate" value={key} defaultChecked={client?.aorGovernorates.includes(key)} />
              {v(`governorates.${key}`)}
            </label>
          ))}
        </div>
      </fieldset>

      <label className="block">
        <span className="text-bone/60 mb-1 block text-[11px]">{t("portalEmails")}</span>
        <textarea
          name="portalEmails"
          dir="ltr"
          rows={2}
          defaultValue={client?.portalEmails.join("\n") ?? ""}
          placeholder="security@client.com"
          className={`${input} min-h-16 py-2 text-start`}
        />
        <span className="text-bone/45 mt-1 block text-[11px]">{t("portalEmailsHint")}</span>
      </label>

      <AorAreaDrawer initial={client?.aorArea ?? null} />

      {error && <p className="text-status-critical text-xs">{error}</p>}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={pending}
          className="bg-gold text-ink hover:bg-gold-bright min-h-9 cursor-pointer rounded-md px-4 text-xs transition-colors disabled:opacity-40"
        >
          {pending ? t("saving") : t("save")}
        </button>
        <button type="button" onClick={onDone} className="border-bone/26 text-bone/70 min-h-9 cursor-pointer rounded-md border px-4 text-xs">
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
