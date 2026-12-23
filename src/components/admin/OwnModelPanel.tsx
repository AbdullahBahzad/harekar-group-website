"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import Panel from "@/components/admin/Panel";
import { trainModelNow } from "@/app/[locale]/admin/sources/settings-actions";

export type OwnModelStatus = {
  stories: number;
  needed: number;
  trainedAt: string | null;
  fields: {
    field: "classification" | "category";
    trainedOn: number;
    accuracy: number;
    rulesAccuracy: number;
    combinedAccuracy: number;
    active: boolean;
  }[];
  /** The fetch list's security-news filter: "Not useful" marks so far, and the model's test. */
  relevance?: {
    marked: number;
    needed: number;
    model: { accuracy: number; rulesAccuracy: number; combinedAccuracy: number; active: boolean } | null;
  };
};

const pct = (n: number) => `${Math.round(n * 100)}%`;

/**
 * Harekar's own trained model: how many checked stories it has learned from,
 * how it scored against the built-in rules on the newest stories, and
 * whether it is in use. Retrains itself daily; "Train now" does it at once.
 */
export default function OwnModelPanel({ status }: { status: OwnModelStatus }) {
  const t = useTranslations("admin.reports.ownModel");
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  const progress = Math.min(1, status.stories / status.needed);

  return (
    <Panel
      label={t("title")}
      action={
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              setFailed(false);
              try {
                await trainModelNow();
              } catch {
                setFailed(true);
              }
            })
          }
          className="border-gold/40 text-gold-deep hover:bg-gold hover:text-ink ms-auto min-h-8 cursor-pointer rounded-md border px-2.5 text-[11px] disabled:opacity-40"
        >
          {pending ? t("training") : t("trainNow")}
        </button>
      }
    >
      <div className="space-y-3 p-4">
        <p className="text-bone/55 text-xs leading-relaxed">{t("intro", { needed: status.needed })}</p>
        <div>
          <div className="text-bone/70 mb-1 flex justify-between text-[11px]">
            <span>{t("progress", { stories: status.stories, needed: status.needed })}</span>
            <span>{status.trainedAt ? t("trainedAt", { date: status.trainedAt.slice(0, 16).replace("T", " ") }) : t("neverTrained")}</span>
          </div>
          <div className="bg-bone/10 h-2 overflow-hidden rounded-full">
            <div className="bg-gold h-full rounded-full" style={{ width: `${progress * 100}%` }} />
          </div>
        </div>
        {status.fields.length > 0 && (
          <table className="w-full text-xs">
            <thead>
              <tr className="text-bone/55 text-[11px]">
                <th className="py-1 text-start font-normal">{t("field")}</th>
                <th className="py-1 text-start font-normal">{t("model")}</th>
                <th className="py-1 text-start font-normal">{t("rules")}</th>
                <th className="py-1 text-start font-normal">{t("together")}</th>
                <th className="py-1 text-start font-normal">{t("status")}</th>
              </tr>
            </thead>
            <tbody>
              {status.fields.map((f) => (
                <tr key={f.field} className="border-bone/10 border-t">
                  <td className="py-1.5">{t(`fields.${f.field}`)}</td>
                  <td className="py-1.5">{pct(f.accuracy)}</td>
                  <td className="py-1.5">{pct(f.rulesAccuracy)}</td>
                  <td className="py-1.5">{pct(f.combinedAccuracy)}</td>
                  <td className={`py-1.5 ${f.active ? "text-status-clear font-semibold" : "text-bone/50"}`}>
                    {f.active ? t("on") : status.stories < status.needed ? t("learning") : t("notBetter")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {status.relevance && (
          <div className="border-bone/10 space-y-1 border-t pt-3 text-xs">
            <p className="text-bone font-medium">{t("filter.title")}</p>
            <p className="text-bone/55 leading-relaxed">{t("filter.intro", { needed: status.relevance.needed })}</p>
            <p className="text-bone/70">
              {t("filter.marked", { count: status.relevance.marked, needed: status.relevance.needed })}
              {" · "}
              {status.relevance.model ? (
                <>
                  {t("model")} {pct(status.relevance.model.accuracy)} · {t("rules")} {pct(status.relevance.model.rulesAccuracy)} ·{" "}
                  {t("together")} {pct(status.relevance.model.combinedAccuracy)} ·{" "}
                  <span className={status.relevance.model.active ? "text-status-clear font-semibold" : "text-bone/50"}>
                    {status.relevance.model.active
                      ? t("on")
                      : status.relevance.marked < status.relevance.needed
                        ? t("learning")
                        : t("notBetter")}
                  </span>
                </>
              ) : (
                <span className="text-bone/50">{t("learning")}</span>
              )}
            </p>
          </div>
        )}
        {failed && <p className="text-status-critical text-xs">{t("failed")}</p>}
      </div>
    </Panel>
  );
}
