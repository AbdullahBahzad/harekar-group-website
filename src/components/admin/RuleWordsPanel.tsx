"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import Panel from "@/components/admin/Panel";
import { saveRuleWords } from "@/app/[locale]/admin/sources/filter-actions";
import { autoFile } from "@/lib/auto-file";
import { newsRelevance } from "@/lib/headline-relevance";
import { mentionsIraq, mentionsNearIraq } from "@/lib/places";
import { normalise } from "@/lib/keyword-match";
import { currentRuleWordEdits, setRuleWordEdits, type RuleWordEdits } from "@/lib/rule-words";

export type RuleList = { key: string; group: "type" | "category" | "severity" | "news"; value: string; words: string[] };

type TestResult = { type: string; category: string; severity: string; relevant: boolean; reason?: string };

const GROUPS = ["news", "type", "category", "severity"] as const;
const same = (a: string, b: string) => normalise(a.replace(/\$$/, "")) === normalise(b.replace(/\$$/, ""));

/**
 * Sources → Word rules: the built-in word lists behind the auto-filing (event
 * type, category, severity) and the fetch list's security-news filter, with
 * words added or taken out by the admin (`rule-words.ts`). A tester runs a
 * headline through the rules with the changes on screen, before saving.
 * Full admins edit; reports-only operators see the lists.
 */
export default function RuleWordsPanel({
  lists,
  initial,
  canEdit,
}: {
  lists: RuleList[];
  initial: RuleWordEdits;
  canEdit: boolean;
}) {
  const t = useTranslations("admin.reports.ruleWords");
  const v = useTranslations("reportVocab");
  const [saved, setSaved] = useState<RuleWordEdits>(initial);
  const [draft, setDraft] = useState<RuleWordEdits>(initial);
  const [selected, setSelected] = useState(lists[0]?.key ?? "");
  const [newWord, setNewWord] = useState("");
  const [testText, setTestText] = useState("");
  const [test, setTest] = useState<TestResult | null>(null);
  const [status, setStatus] = useState<"saved" | "failed" | null>(null);
  const [pending, start] = useTransition();

  const list = lists.find((l) => l.key === selected);
  const edit = draft[selected] ?? { add: [], remove: [] };
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const changedLists = Object.keys(draft).length;

  const label = (l: RuleList) =>
    l.group === "type"
      ? v(`classifications.${l.value}`)
      : l.group === "category"
        ? v(`categories.${l.value}`)
        : l.group === "severity"
          ? v(`severities.${l.value}`)
          : t(`news.${l.value}`);

  function change(next: { add: string[]; remove: string[] }) {
    setStatus(null);
    setTest(null);
    setDraft((prev) => {
      const copy = { ...prev };
      if (next.add.length || next.remove.length) copy[selected] = next;
      else delete copy[selected];
      return copy;
    });
  }

  function addWord() {
    const word = newWord.trim().replace(/\s+/g, " ");
    setNewWord("");
    if (!word || !list) return;
    // A built-in word taken out comes back; otherwise it is added.
    if (edit.remove.some((w) => same(w, word))) return change({ ...edit, remove: edit.remove.filter((w) => !same(w, word)) });
    if (list.words.some((w) => same(w, word)) || edit.add.some((w) => same(w, word))) return;
    change({ ...edit, add: [...edit.add, word] });
  }

  function runTest() {
    const title = testText.trim();
    if (!title) return setTest(null);
    // The rules with the changes on screen, then back to the ones in use.
    const inUse = currentRuleWordEdits();
    setRuleWordEdits(draft);
    try {
      const filing = autoFile(title, "");
      const relevance = newsRelevance(title, {
        placesInIraq: filing.places?.length ?? 0,
        inIraq: mentionsIraq(title),
        nearIraq: mentionsNearIraq(title),
      });
      setTest({
        type: filing.classification ? v(`classifications.${filing.classification}`) : "—",
        category: filing.category ? v(`categories.${filing.category}`) : "—",
        severity: filing.severity ? v(`severities.${filing.severity}`) : "—",
        relevant: relevance.relevant,
        reason: relevance.reason,
      });
    } finally {
      setRuleWordEdits(inUse);
    }
  }

  function save() {
    start(async () => {
      try {
        const result = await saveRuleWords(draft);
        setSaved(result);
        setDraft(result);
        setStatus("saved");
      } catch {
        setStatus("failed");
      }
    });
  }

  const chip = "rounded-full border px-2 py-0.5 text-[11px]";

  return (
    <Panel label={t("title")}>
      <div className="space-y-3 p-4">
        <p className="text-bone/55 max-w-3xl text-xs leading-relaxed">{t("intro")}</p>
        {!canEdit && <p className="text-status-elevated text-xs">{t("adminOnly")}</p>}

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selected}
            onChange={(e) => {
              setSelected(e.target.value);
              setNewWord("");
            }}
            className="border-bone/16 text-bone focus:border-gold min-h-9 cursor-pointer border bg-white px-2 text-xs outline-none"
            aria-label={t("list")}
          >
            {GROUPS.map((group) => (
              <optgroup key={group} label={t(`groups.${group}`)}>
                {lists
                  .filter((l) => l.group === group)
                  .map((l) => (
                    <option key={l.key} value={l.key}>
                      {label(l)}
                      {draft[l.key] ? " •" : ""}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          {list && (
            <span className="text-bone/50 text-[11px]">
              {t("count", { count: list.words.length - edit.remove.length + edit.add.length })}
            </span>
          )}
          {changedLists > 0 && <span className="text-bone/50 text-[11px]">{t("changedLists", { count: changedLists })}</span>}
        </div>

        {list && (
          <div className="border-bone/14 max-h-64 overflow-y-auto rounded-lg border bg-[#faf8f2] p-2">
            <div className="flex flex-wrap gap-1">
              {list.words.map((word) => {
                const removed = edit.remove.some((w) => same(w, word));
                return (
                  <span
                    key={word}
                    className={`${chip} ${removed ? "border-bone/15 text-bone/35 line-through" : "border-bone/20 text-bone/80 bg-white"}`}
                  >
                    {word}
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() =>
                          change(
                            removed
                              ? { ...edit, remove: edit.remove.filter((w) => !same(w, word)) }
                              : { ...edit, remove: [...edit.remove, word] },
                          )
                        }
                        className="hover:text-status-critical ms-1 cursor-pointer no-underline"
                        aria-label={removed ? t("restore", { word }) : t("remove", { word })}
                        title={removed ? t("restore", { word }) : t("remove", { word })}
                      >
                        {removed ? "↺" : "×"}
                      </button>
                    )}
                  </span>
                );
              })}
              {edit.add.map((word) => (
                <span key={`+${word}`} className={`${chip} border-gold bg-gold/15 text-gold-deep`}>
                  {word}
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => change({ ...edit, add: edit.add.filter((w) => w !== word) })}
                      className="hover:text-status-critical ms-1 cursor-pointer"
                      aria-label={t("remove", { word })}
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>
          </div>
        )}

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={newWord}
              onChange={(e) => setNewWord(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addWord();
                }
              }}
              placeholder={t("addPlaceholder")}
              className="border-bone/16 text-bone focus:border-gold min-h-9 min-w-64 flex-1 border bg-white px-2 text-xs outline-none"
            />
            <button type="button" onClick={addWord} className="border-bone/20 hover:border-gold min-h-9 cursor-pointer border bg-white px-3 text-xs">
              {t("add")}
            </button>
            {draft[selected] && (
              <button type="button" onClick={() => change({ add: [], remove: [] })} className="text-bone/55 hover:text-gold-deep cursor-pointer text-xs underline">
                {t("resetList")}
              </button>
            )}
          </div>
        )}

        {/* ---- tester ---- */}
        <div className="border-bone/10 space-y-2 border-t pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={testText}
              onChange={(e) => setTestText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  runTest();
                }
              }}
              placeholder={t("testPlaceholder")}
              className="border-bone/16 text-bone focus:border-gold min-h-9 min-w-64 flex-1 border bg-white px-2 text-xs outline-none"
            />
            <button type="button" onClick={runTest} className="border-bone/20 hover:border-gold min-h-9 cursor-pointer border bg-white px-3 text-xs">
              {t("test")}
            </button>
          </div>
          {test && (
            <p role="status" className="text-bone/75 text-xs">
              {t("testResult", { type: test.type, category: test.category, severity: test.severity })}
              {" · "}
              <span className={test.relevant ? "text-status-clear font-semibold" : "text-status-critical font-semibold"}>
                {test.relevant ? t("shown") : t("hidden", { reason: t(`reasons.${test.reason ?? "offTopic"}`) })}
              </span>
            </p>
          )}
        </div>

        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={save}
              disabled={!dirty || pending}
              className="bg-gold text-ink hover:bg-gold-bright min-h-9 cursor-pointer rounded-md px-4 text-xs disabled:cursor-not-allowed disabled:opacity-40"
            >
              {pending ? t("saving") : t("save")}
            </button>
            {dirty && (
              <button
                type="button"
                onClick={() => {
                  setDraft(saved);
                  setTest(null);
                }}
                className="text-bone/55 hover:text-gold-deep cursor-pointer text-xs underline"
              >
                {t("discard")}
              </button>
            )}
            {status === "saved" && <span role="status" className="text-status-clear text-xs">{t("saved")}</span>}
            {status === "failed" && <span role="alert" className="text-status-critical text-xs">{t("failed")}</span>}
          </div>
        )}
      </div>
    </Panel>
  );
}
