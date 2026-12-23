/**
 * Word-style formatting (bold, italic, underline, highlight) for the report
 * review editor.
 *
 * The plain text stays the report's real text (`body`, `executiveSummary`)
 * and is what the portal's search, emails and the learning code read. The
 * formatted copy is saved beside it in `DailyReport.content.rich`; since the
 * client brief of 22 Dec 2026 the PDF prints it too (`pdf/rich-pdf.tsx`).
 *
 * Stored HTML is always in one small canonical form: escaped text plus the
 * tags `<b> <i> <u> <mark> <br> <ul> <ol> <li>`, with no attributes. Anything else is either
 * mapped onto those (the editor does that, see `RichTextEditor`) or escaped
 * as text by `sanitizeRich`. Runs on server and client: no DOM needed.
 */

export const RICH_TAGS = ["b", "i", "u", "mark"] as const;
export const LIST_TAGS = ["ul", "ol", "li"] as const;
type RichTag = (typeof RICH_TAGS)[number] | (typeof LIST_TAGS)[number];
const ALLOWED: readonly string[] = [...RICH_TAGS, ...LIST_TAGS];

export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function unescapeHtml(text: string): string {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&");
}

const TOKEN = /<(\/?)([a-z]+)\s*\/?>|<[^>]*>?|[^<]+/gi;

/**
 * Keeps only the canonical tags, balanced, and escapes every other `<`. Safe to
 * put into `innerHTML`.
 */
export function sanitizeRich(html: string): string {
  let out = "";
  const open: RichTag[] = [];
  for (const match of html.matchAll(TOKEN)) {
    const [token, closing, rawName] = match;
    const name = rawName?.toLowerCase();
    if (name === "br" && !closing) {
      out += "<br>";
    } else if (name && ALLOWED.includes(name)) {
      const tag = name as RichTag;
      if (!closing) {
        open.push(tag);
        out += `<${tag}>`;
      } else if (open.includes(tag)) {
        // Close back down to this tag, so the result always nests.
        while (open.length > 0) {
          const last = open.pop()!;
          out += `</${last}>`;
          if (last === tag) break;
        }
      }
    } else if (token.startsWith("<")) {
      out += escapeHtml(token);
    } else {
      // Text: normalise to escaped form whether or not it arrived escaped.
      out += escapeHtml(unescapeHtml(token));
    }
  }
  while (open.length > 0) out += `</${open.pop()}>`;
  return out;
}

/**
 * The plain text a formatted copy stands for: line breaks kept, tags gone,
 * list items on their own lines as "• item" or "1. item".
 */
export function richToPlain(html: string): string {
  if (!/<(ul|ol|li)>/i.test(html)) {
    return unescapeHtml(html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, ""));
  }
  let out = "";
  const lists: { ordered: boolean; n: number }[] = [];
  const newline = () => {
    if (out && !out.endsWith("\n")) out += "\n";
  };
  for (const match of html.matchAll(TOKEN)) {
    const [token, closing, rawName] = match;
    const name = rawName?.toLowerCase();
    if (name === "br") out += "\n";
    else if (name === "ul" || name === "ol") {
      newline();
      if (closing) lists.pop();
      else lists.push({ ordered: name === "ol", n: 0 });
    } else if (name === "li") {
      if (!closing) {
        newline();
        const list = lists[lists.length - 1];
        if (list) {
          list.n += 1;
          out += `${"  ".repeat(lists.length - 1)}${list.ordered ? `${list.n}.` : "•"} `;
        }
      }
    } else if (!token.startsWith("<")) out += unescapeHtml(token);
  }
  return out.replace(/\n+$/, "");
}

/** Plain text as editor HTML. */
export function plainToRich(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, "<br>");
}

/** True when the HTML carries any formatting worth storing. */
export function hasFormatting(html: string): boolean {
  return /<(b|i|u|mark|ul|ol)>/i.test(html);
}

/**
 * The editor's starting HTML: the formatted copy when it still matches the
 * plain text, otherwise the plain text itself (the body was changed somewhere
 * that does not know about formatting, e.g. the auto-filing or History).
 */
export function richOrPlain(plain: string, html: string | null | undefined): string {
  if (html && richToPlain(html).trim() === plain.trim()) return html;
  return plainToRich(plain);
}

/** What the save stores: sanitized HTML when it has formatting and matches the plain text, else null. */
export function storableRich(plain: string, html: string | null | undefined): string | null {
  if (!html) return null;
  const clean = sanitizeRich(html);
  if (!hasFormatting(clean)) return null;
  return richToPlain(clean).trim() === plain.trim() ? clean : null;
}
