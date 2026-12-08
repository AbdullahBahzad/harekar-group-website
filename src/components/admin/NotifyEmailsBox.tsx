"use client";

import { useActionState } from "react";
import { useTranslations } from "next-intl";
import Panel from "@/components/admin/Panel";
import { saveNotifyEmails, sendNotifyTest, type NotifyState } from "@/app/[locale]/admin/messages/notify-actions";

const idle: NotifyState = { messageKey: null, error: false };
const base = "min-h-9 cursor-pointer border px-4 text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const button = `${base} border-bone/26 text-bone hover:border-gold bg-white`;
const primary = `${base} border-gold bg-gold text-ink hover:bg-gold-bright`;

/**
 * Who is emailed when someone sends the contact form or the job form, on the
 * Messages and Applications pages: the list, Save, and Send a test email.
 */
export default function NotifyEmailsBox({
  kind,
  emails,
  fallback,
}: {
  kind: "contact" | "careers";
  emails: string[];
  /** The server's MAIL_TO, used while the list is empty. */
  fallback: string[];
}) {
  const t = useTranslations("admin.notify");
  const [saved, save, saving] = useActionState(saveNotifyEmails, idle);
  const [tested, test, testing] = useActionState(sendNotifyTest, idle);

  const status = (s: NotifyState) =>
    s.messageKey && (
      <p
        role="status"
        className={`border px-3 py-2 text-sm ${
          s.error
            ? "border-status-critical/40 bg-status-critical/10 text-status-critical"
            : "border-status-clear/40 bg-status-clear/10 text-status-clear"
        }`}
      >
        {t(s.messageKey)}
        {s.detail && (
          <span className="ms-1" dir="ltr">
            {s.detail}
          </span>
        )}
      </p>
    );

  return (
    <div className="mb-6">
      <Panel label={t(kind === "careers" ? "titleCareers" : "titleContact")}>
        <div className="space-y-3 p-5">
          <p className="text-bone/55 text-xs leading-relaxed">{t(kind === "careers" ? "hintCareers" : "hintContact")}</p>
          <form action={save} className="space-y-3">
            <input type="hidden" name="kind" value={kind} />
            <textarea
              name="emails"
              dir="ltr"
              rows={2}
              defaultValue={emails.join("\n")}
              placeholder={fallback.length ? fallback.join("\n") : "name@harekargroup.com"}
              className="border-bone/16 text-bone focus:border-gold w-full resize-y border bg-white px-3 py-2 text-sm outline-none"
            />
            {emails.length === 0 && (
              <p className="text-bone/50 text-xs">
                {fallback.length ? (
                  <>
                    {t("usingDefault")} <span dir="ltr">{fallback.join(", ")}</span>
                  </>
                ) : (
                  t("nobody")
                )}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button type="submit" disabled={saving} className={primary}>
                {t("save")}
              </button>
              <button type="submit" formAction={test} disabled={testing} className={button}>
                {testing ? t("sending") : t("test")}
              </button>
            </div>
          </form>
          {status(saved)}
          {status(tested)}
        </div>
      </Panel>
    </div>
  );
}
