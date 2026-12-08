"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import Panel from "@/components/admin/Panel";
import { deleteTeamMember, importPublishedTeam, moveTeamMember, saveTeamMember } from "@/app/[locale]/admin/team/actions";

export type ConsoleTeamMember = {
  id: string;
  nameEn: string; nameAr: string | null; nameKu: string | null;
  titleEn: string; titleAr: string | null; titleKu: string | null;
  bioEn: string | null; bioAr: string | null; bioKu: string | null;
  photo: string | null;
  lead: boolean;
  published: boolean;
};

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const input = "border-bone/16 bg-white text-bone focus:border-gold min-h-10 w-full rounded-md border px-3 text-sm outline-none";
const small = "border-bone/26 text-bone/75 hover:border-gold min-h-9 cursor-pointer rounded-md border bg-white px-3 text-xs disabled:opacity-40";
const LANGS = [
  { key: "En", dir: "ltr" },
  { key: "Ar", dir: "rtl" },
  { key: "Ku", dir: "rtl" },
] as const;

/**
 * The Team station: everyone on the Our Team page — photo, name, title and
 * their own words in English, Arabic and Kurdish — added, edited, reordered,
 * hidden or removed here.
 */
export default function TeamConsole({ members }: { members: ConsoleTeamMember[] }) {
  const t = useTranslations("admin.team");
  const router = useRouter();
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const [pending, start] = useTransition();

  return (
    <Panel
      label={t("panel")}
      action={
        editing === null && (
          <button type="button" onClick={() => setEditing("new")} className={`${small} border-gold/40 text-gold-deep ms-auto`}>
            + {t("add")}
          </button>
        )
      }
    >
      <div className="space-y-3 p-4">
        {members.length === 0 && (
          <div className="rounded-lg border border-dashed px-4 py-6 text-center">
            <p className="text-bone/55 text-sm">{t("empty")}</p>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  await importPublishedTeam();
                  router.refresh();
                })
              }
              className="bg-gold text-ink hover:bg-gold-bright mt-3 min-h-10 cursor-pointer rounded-md px-4 text-sm font-semibold disabled:opacity-40"
            >
              {pending ? t("importing") : t("import")}
            </button>
          </div>
        )}

        {editing === "new" && <MemberForm onDone={() => { setEditing(null); router.refresh(); }} />}

        <ul className="space-y-2">
          {members.map((m, i) =>
            editing === m.id ? (
              <li key={m.id}>
                <MemberForm member={m} onDone={() => { setEditing(null); router.refresh(); }} />
              </li>
            ) : (
              <li key={m.id} className="border-bone/14 flex flex-wrap items-center gap-3 rounded-lg border bg-white p-3">
                <div className="h-20 w-16 shrink-0 overflow-hidden rounded-md bg-gradient-to-b from-[#f3ecdc] to-[#e6dcc6]">
                  {m.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element -- a small console thumbnail
                    <img src={m.photo} alt="" className="h-full w-full object-contain object-bottom" />
                  ) : null}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-bone text-sm font-semibold">
                    {m.nameEn}
                    {m.lead && <span className="bg-gold/20 text-gold-deep ms-2 rounded-full px-2 py-0.5 text-[10px]">{t("leadBadge")}</span>}
                    {!m.published && <span className="bg-bone/10 text-bone/60 ms-2 rounded-full px-2 py-0.5 text-[10px]">{t("hidden")}</span>}
                  </p>
                  <p className="text-bone/60 text-xs">{m.titleEn}</p>
                </div>
                <button type="button" className={small} disabled={pending || i === 0} onClick={() => start(async () => { await moveTeamMember(m.id, -1); router.refresh(); })} aria-label={t("up")}>↑</button>
                <button type="button" className={small} disabled={pending || i === members.length - 1} onClick={() => start(async () => { await moveTeamMember(m.id, 1); router.refresh(); })} aria-label={t("down")}>↓</button>
                <button type="button" className={small} onClick={() => setEditing(m.id)}>{t("edit")}</button>
                <button
                  type="button"
                  className="border-status-critical/40 text-status-critical hover:bg-status-critical hover:text-ink min-h-9 cursor-pointer rounded-md border bg-white px-3 text-xs disabled:opacity-40"
                  disabled={pending}
                  onClick={() => {
                    if (window.confirm(t("deleteConfirm", { name: m.nameEn }))) start(async () => { await deleteTeamMember(m.id); router.refresh(); });
                  }}
                >
                  {t("delete")}
                </button>
              </li>
            ),
          )}
        </ul>
      </div>
    </Panel>
  );
}

function MemberForm({ member, onDone }: { member?: ConsoleTeamMember; onDone: () => void }) {
  const t = useTranslations("admin.team");
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<string | null>(member?.photo ?? null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [pending, start] = useTransition();

  return (
    <form
      className="border-gold/50 space-y-4 rounded-lg border bg-[#fbfaf6] p-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        const fd = new FormData(e.currentTarget);
        if (member) fd.set("id", member.id);
        if (removePhoto) fd.set("removePhoto", "1");
        start(async () => {
          const result = await saveTeamMember(fd);
          if (result.status === "ok") onDone();
          else setError(t(`errors.${result.reason}`));
        });
      }}
    >
      <div className="flex flex-wrap items-start gap-4">
        <div className="h-36 w-28 shrink-0 overflow-hidden rounded-md bg-gradient-to-b from-[#f3ecdc] to-[#e6dcc6]">
          {preview && !removePhoto ? (
            // eslint-disable-next-line @next/next/no-img-element -- a local preview
            <img src={preview} alt="" className="h-full w-full object-contain object-bottom" />
          ) : (
            <span className="text-bone/40 flex h-full items-center justify-center text-[11px]">{t("noPhoto")}</span>
          )}
        </div>
        <div className="space-y-2">
          <span className="text-bone/60 block text-[11px]">{t("photo")}</span>
          <input
            type="file"
            name="photo"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              setError(null);
              if (!file) return;
              if (!["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
                setError(t("errors.photoType"));
                e.target.value = "";
                return;
              }
              if (file.size > MAX_PHOTO_BYTES) {
                setError(t("errors.photoSize"));
                e.target.value = "";
                return;
              }
              setRemovePhoto(false);
              setPreview(URL.createObjectURL(file));
            }}
            className="text-bone/70 block text-xs file:me-2 file:cursor-pointer file:rounded file:border file:border-bone/20 file:bg-white file:px-2 file:py-1"
          />
          {member?.photo && !removePhoto && (
            <button type="button" onClick={() => setRemovePhoto(true)} className="text-bone/50 hover:text-status-critical cursor-pointer text-[11px]">
              {t("removePhoto")}
            </button>
          )}
          <p className="text-bone/45 text-[11px]">{t("photoHint")}</p>
          <label className="flex cursor-pointer items-center gap-2 text-xs">
            <input type="checkbox" name="published" defaultChecked={member?.published ?? true} />
            {t("published")}
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-xs">
            <input type="checkbox" name="lead" defaultChecked={member?.lead ?? false} />
            {t("lead")}
          </label>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-3">
        {LANGS.map(({ key, dir }) => (
          <fieldset key={key} className="border-bone/14 space-y-2 rounded-md border bg-white p-3">
            <legend className="text-gold-deep px-1 text-[11px] font-semibold">{t(`lang.${key}`)}</legend>
            <label className="block">
              <span className="text-bone/60 mb-1 block text-[11px]">{t("name")}{key === "En" ? " *" : ""}</span>
              <input name={`name${key}`} dir={dir} required={key === "En"} defaultValue={member?.[`name${key}`] ?? ""} className={input} />
            </label>
            <label className="block">
              <span className="text-bone/60 mb-1 block text-[11px]">{t("jobTitle")}{key === "En" ? " *" : ""}</span>
              <input name={`title${key}`} dir={dir} required={key === "En"} defaultValue={member?.[`title${key}`] ?? ""} className={input} />
            </label>
            <label className="block">
              <span className="text-bone/60 mb-1 block text-[11px]">{t("text")}</span>
              <textarea name={`bio${key}`} dir={dir} rows={9} defaultValue={member?.[`bio${key}`] ?? ""} className={`${input} min-h-40 py-2 leading-relaxed`} />
            </label>
          </fieldset>
        ))}
      </div>
      <p className="text-bone/45 text-[11px]">{t("textHint")}</p>

      {error && <p className="text-status-critical text-xs">{error}</p>}
      <div className="flex gap-2">
        <button type="submit" disabled={pending} className="bg-gold text-ink hover:bg-gold-bright min-h-10 cursor-pointer rounded-md px-4 text-xs font-semibold disabled:opacity-40">
          {pending ? t("saving") : t("save")}
        </button>
        <button type="button" onClick={onDone} className={small}>
          {t("cancel")}
        </button>
      </div>
    </form>
  );
}
