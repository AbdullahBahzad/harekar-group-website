import { Text, View } from "@react-pdf/renderer";
import type { Style } from "@react-pdf/types";
import { sanitizeRich } from "@/lib/rich-text";
import { isRtl } from "./rtl";

/**
 * Prints the editor's formatted text (bold, italic, underline, highlight,
 * bullet and numbered lists) in a report PDF — client brief, 22 Dec 2026:
 * "formatting kept in the PDF". Reads the canonical HTML of
 * `lib/rich-text.ts` only; anything else was escaped long before it got here.
 *
 * A plain function component with no hooks, so `report-look.ts` can restyle
 * what it returns like any other part of a report.
 */

type Marks = { b: boolean; i: boolean; u: boolean; mark: boolean };
type Run = { text: string; marks: Marks };
type Block = { kind: "p"; runs: Run[] } | { kind: "li"; marker: string; depth: number; runs: Run[] };

const TOKEN = /<(\/?)([a-z]+)\s*\/?>|[^<]+/gi;
const HIGHLIGHT = "#fff2a8";

function unescape(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

export function parseRich(html: string): Block[] {
  const blocks: Block[] = [];
  const marks: Marks = { b: false, i: false, u: false, mark: false };
  const lists: { ordered: boolean; n: number }[] = [];
  let current: Block | null = null;
  const ensure = () => {
    if (!current) {
      current = { kind: "p", runs: [] };
      blocks.push(current);
    }
    return current;
  };
  for (const match of sanitizeRich(html).matchAll(TOKEN)) {
    const [token, closing, rawName] = match;
    const name = rawName?.toLowerCase();
    if (!name) {
      ensure().runs.push({ text: unescape(token), marks: { ...marks } });
      continue;
    }
    if (name === "b" || name === "i" || name === "u" || name === "mark") {
      marks[name] = !closing;
    } else if (name === "br") {
      ensure().runs.push({ text: "\n", marks: { ...marks } });
    } else if (name === "ul" || name === "ol") {
      current = null;
      if (closing) lists.pop();
      else lists.push({ ordered: name === "ol", n: 0 });
    } else if (name === "li") {
      if (closing) {
        current = null;
      } else {
        const list = lists[lists.length - 1] ?? { ordered: false, n: 0 };
        list.n += 1;
        current = { kind: "li", marker: list.ordered ? `${list.n}.` : "•", depth: Math.max(0, lists.length - 1), runs: [] };
        blocks.push(current);
      }
    }
  }
  // Trailing line breaks print as empty space; drop them.
  for (const block of blocks) {
    while (block.runs.length && block.runs[block.runs.length - 1].text === "\n") block.runs.pop();
  }
  return blocks.filter((block) => block.runs.some((run) => run.text.trim()) || block.kind === "li");
}

function runStyle(m: Marks): Style {
  return {
    ...(m.b ? { fontWeight: "bold" } : {}),
    ...(m.i ? { fontStyle: "italic" } : {}),
    ...(m.u ? { textDecoration: "underline" } : {}),
    ...(m.mark ? { backgroundColor: HIGHLIGHT } : {}),
  };
}

function Runs({ runs }: { runs: Run[] }) {
  return (
    <>
      {runs.map((run, i) =>
        run.marks.b || run.marks.i || run.marks.u || run.marks.mark ? (
          <Text key={i} style={runStyle(run.marks)}>
            {run.text}
          </Text>
        ) : (
          run.text
        ),
      )}
    </>
  );
}

/**
 * Formatted text. `style` is the paragraph style (size, line height, colour);
 * `gap` the space between paragraphs and list items.
 */
export function RichText({ html, style, gap = 3 }: { html: string; style?: Style | Style[]; gap?: number }) {
  const blocks = parseRich(html);
  const base = Array.isArray(style) ? style : style ? [style] : [];
  return (
    <View>
      {blocks.map((block, i) => {
        const plain = block.runs.map((r) => r.text).join("");
        const rtl = isRtl(plain);
        if (block.kind === "p") {
          return (
            <Text key={i} style={[...base, { marginBottom: i < blocks.length - 1 ? gap : 0 }, rtl ? { textAlign: "right" } : {}]}>
              <Runs runs={block.runs} />
            </Text>
          );
        }
        return (
          <View
            key={i}
            style={{
              flexDirection: rtl ? "row-reverse" : "row",
              marginBottom: i < blocks.length - 1 ? gap / 2 : 0,
              paddingLeft: rtl ? 0 : block.depth * 12,
              paddingRight: rtl ? block.depth * 12 : 0,
            }}
          >
            <Text style={[...base, { width: block.marker.length > 1 ? 16 : 10, textAlign: rtl ? "right" : "left" }]}>{block.marker}</Text>
            <Text style={[...base, { flex: 1 }, rtl ? { textAlign: "right" } : {}]}>
              <Runs runs={block.runs} />
            </Text>
          </View>
        );
      })}
    </View>
  );
}

/** True when there is formatted text worth printing instead of the plain copy. */
export function hasRichContent(html: string | null | undefined): html is string {
  return Boolean(html && /<(b|i|u|mark|ul|ol|li)>/i.test(html));
}
