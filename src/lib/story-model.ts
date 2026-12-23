import { normalise } from "@/lib/keyword-match";

/**
 * Harekar's own model: a small text classifier ("multinomial Naive Bayes")
 * trained on the stories Harekar's analysts have checked and saved, so it
 * learns their way of tagging — event type and category — from the words of
 * each story, in English, Arabic and Kurdish. Free, runs on the server in
 * milliseconds, no outside service (training: `story-model-train.ts`).
 *
 * It is used only for a field whose test, on the newest stories it was not
 * trained on, beat the built-in rules; and then only when it is confident.
 * Otherwise the rules decide, as before. Client-safe (plain data + maths).
 */

export const MODEL_FIELDS = ["classification", "category"] as const;
export type ModelField = (typeof MODEL_FIELDS)[number];

export type FieldModel = {
  classes: string[];
  /** log P(class) */
  priors: number[];
  /** log P(word | class), per class, for the vocabulary kept. */
  words: Record<string, number[]>;
  /** Stories it was trained on, for this field. */
  trainedOn: number;
  /** Share right on the held-back newest stories: the model alone, the rules alone, and the two together as used. */
  accuracy: number;
  rulesAccuracy: number;
  combinedAccuracy: number;
  /** Used for filing: enough stories, and the combination beat the rules. */
  active: boolean;
};

export type StoryModel = {
  version: 1;
  trainedAt: string;
  stories: number;
  fields: Partial<Record<ModelField, FieldModel>>;
  /**
   * The security-news filter of the fetch list: "keep" (stories the team
   * saved) or "hide" (headlines marked "Not useful"). Accuracies here are
   * balanced — the mean of the two classes' — since keeps far outnumber hides.
   */
  relevance?: FieldModel & { keep: number; hide: number };
};

/** "Not useful" examples needed before the learned filter may be used. */
export const MIN_HIDE_EXAMPLES = 30;

/** Stories needed before the model may be used at all. */
export const MIN_STORIES = 500;
/** How sure the model must be for its answer to replace the rules'. */
export const MIN_CONFIDENCE = 0.75;

/** The words of a story: the headline counts twice, the start of the text once. */
export function storyTokens(title: string, body: string): string[] {
  const words = (text: string) =>
    normalise(text)
      .split(/[^\p{L}\p{N}]+/u)
      .filter((w) => w.length >= 2 && !/^\d+$/.test(w));
  const head = words(title);
  return [...head, ...head, ...words(body.slice(0, 800))];
}

export function predictField(model: FieldModel, tokens: string[]): { value: string; confidence: number } | null {
  if (model.classes.length === 0) return null;
  const scores = [...model.priors];
  let known = 0;
  for (const token of tokens) {
    const row = model.words[token];
    if (!row) continue;
    known += 1;
    for (let c = 0; c < scores.length; c++) scores[c] += row[c];
  }
  if (known === 0) return null;
  const top = Math.max(...scores);
  const exp = scores.map((s) => Math.exp(s - top));
  const sum = exp.reduce((a, b) => a + b, 0);
  let best = 0;
  for (let c = 1; c < exp.length; c++) if (exp[c] > exp[best]) best = c;
  return { value: model.classes[best], confidence: exp[best] / sum };
}

let current: StoryModel | null = null;

/** Hands the trained model to the filing (server side). Null switches it off. */
export function setStoryModel(model: StoryModel | null): void {
  current = model;
}

/** The model's confident answer for a field, if that field's model is in use. */
export function modelSuggestion(field: ModelField, title: string, body: string): string | null {
  const model = current?.fields[field];
  if (!model?.active) return null;
  const guess = predictField(model, storyTokens(title, body));
  return guess && guess.confidence >= MIN_CONFIDENCE ? guess.value : null;
}
