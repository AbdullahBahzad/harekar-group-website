import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { autoFile } from "@/lib/auto-file";
import { applyLearned } from "@/lib/learn";
import {
  MIN_CONFIDENCE,
  MIN_STORIES,
  MODEL_FIELDS,
  predictField,
  setStoryModel,
  storyTokens,
  type FieldModel,
  type ModelField,
  type StoryModel,
} from "@/lib/story-model";

/**
 * Trains Harekar's own model (`story-model.ts`) from every saved story, and
 * keeps it in the database (`StoryModel`). Retrained at most once a day when
 * a report is saved, or on demand from the admin.
 *
 * Each field is tested fairly: trained on the older 80% of stories, scored
 * on the newest 20% it has never seen, against the built-in rules on the
 * same stories. It is switched on only if using it (when confident, rules
 * otherwise) scores better than the rules alone — and then retrained on
 * everything for use.
 */

const MAX_WORDS = 6000;
const RETRAIN_AFTER_MS = 24 * 60 * 60 * 1000;

export type Story = { title: string; body: string; labels: Partial<Record<ModelField, string>> };

function train(stories: { tokens: string[]; label: string }[]): Omit<FieldModel, "accuracy" | "rulesAccuracy" | "combinedAccuracy" | "active"> {
  const classes = [...new Set(stories.map((s) => s.label))].sort();
  const index = new Map(classes.map((c, i) => [c, i]));

  // Vocabulary: words seen in at least two stories, the most common first.
  const docFreq = new Map<string, number>();
  for (const s of stories) for (const t of new Set(s.tokens)) docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
  const vocab = [...docFreq].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, MAX_WORDS).map(([t]) => t);
  const vocabSet = new Set(vocab);

  const classCount = new Array(classes.length).fill(0);
  const wordCount = new Map<string, number[]>(vocab.map((t) => [t, new Array(classes.length).fill(0)]));
  const totalWords = new Array(classes.length).fill(0);
  for (const s of stories) {
    const c = index.get(s.label)!;
    classCount[c] += 1;
    for (const t of s.tokens) {
      if (!vocabSet.has(t)) continue;
      wordCount.get(t)![c] += 1;
      totalWords[c] += 1;
    }
  }

  const priors = classCount.map((n) => Math.log(n / stories.length));
  const words: Record<string, number[]> = {};
  for (const t of vocab) {
    const counts = wordCount.get(t)!;
    // Laplace smoothing, rounded to keep the stored model small.
    words[t] = counts.map((n, c) => Math.round(Math.log((n + 1) / (totalWords[c] + vocab.length)) * 1000) / 1000);
  }
  return { classes, priors, words, trainedOn: stories.length };
}

function rulesValue(field: ModelField, title: string, body: string): string | null {
  const filing = autoFile(title, body);
  return (field === "classification" ? filing.classification : filing.category) ?? null;
}

/** Trains and tests a model for each field from saved stories, oldest first. Pure: no database. */
export function buildFields(stories: Story[]): Partial<Record<ModelField, FieldModel>> {
  const fields: Partial<Record<ModelField, FieldModel>> = {};
  for (const field of MODEL_FIELDS) {
    const labelled = stories
      .filter((s) => s.labels[field])
      .map((s) => ({ ...s, tokens: storyTokens(s.title, s.body), label: s.labels[field]! }));
    if (labelled.length < 20) continue;

    // Older 80% to learn from, newest 20% to test on.
    const cut = Math.floor(labelled.length * 0.8);
    const test = labelled.slice(cut);
    const trial = { ...train(labelled.slice(0, cut)), accuracy: 0, rulesAccuracy: 0, combinedAccuracy: 0, active: false };
    let modelRight = 0;
    let rulesRight = 0;
    let combinedRight = 0;
    for (const s of test) {
      const guess = predictField(trial, s.tokens);
      const rules = rulesValue(field, s.title, s.body);
      const combined = guess && guess.confidence >= MIN_CONFIDENCE ? guess.value : rules;
      if (guess?.value === s.label) modelRight += 1;
      if (rules === s.label) rulesRight += 1;
      if (combined === s.label) combinedRight += 1;
    }
    const share = (n: number) => (test.length ? Math.round((n / test.length) * 1000) / 1000 : 0);

    fields[field] = {
      ...train(labelled),
      accuracy: share(modelRight),
      rulesAccuracy: share(rulesRight),
      combinedAccuracy: share(combinedRight),
      active: labelled.length >= MIN_STORIES && combinedRight > rulesRight,
    };
  }

  return fields;
}

export async function trainStoryModel(): Promise<StoryModel> {
  setStoryModel(null); // the rules alone, for a fair comparison
  await applyLearned();

  const rows = await prisma.reportEvent.findMany({
    select: { title: true, body: true, classification: true, category: true },
    orderBy: { occurredOn: "asc" },
  });
  const stories: Story[] = rows.map((r) => ({
    title: r.title,
    body: r.body,
    labels: {
      classification: r.classification ?? undefined,
      category: r.category ?? undefined,
    },
  }));

  const fields = buildFields(stories);
  const model: StoryModel = { version: 1, trainedAt: new Date().toISOString(), stories: stories.length, fields };
  await prisma.storyModel.upsert({
    where: { id: "default" },
    create: { id: "default", data: model as unknown as Prisma.InputJsonValue },
    update: { data: model as unknown as Prisma.InputJsonValue },
  });
  setStoryModel(model);
  return model;
}

/** The saved model, or null when none was trained yet. */
export async function loadStoryModel(): Promise<StoryModel | null> {
  const row = await prisma.storyModel.findUnique({ where: { id: "default" } }).catch(() => null);
  const data = row?.data as StoryModel | undefined;
  return data && data.version === 1 ? data : null;
}

/** Hands the saved model to the filing, before filing on the server. */
export async function applyStoryModel(): Promise<void> {
  setStoryModel(await loadStoryModel());
}

/** Retrains when the model is missing or a day old; called after a report is saved. */
export async function retrainIfStale(): Promise<void> {
  const model = await loadStoryModel();
  if (model && Date.now() - Date.parse(model.trainedAt) < RETRAIN_AFTER_MS) return;
  await trainStoryModel();
}
