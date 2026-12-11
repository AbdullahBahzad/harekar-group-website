/**
 * Word-style formatting (bold, italic, underline, highlight) for the report
 * review editor.
 *
 * Formatting lives in the editor only: the plain text stays the report's real
 * text (`body`, `executiveSummary`) and is what the PDF, the portal, emails,
 * search and the learning code read. The formatted copy is saved beside it in
 * `DailyReport.content.rich` so the analyst sees their formatting again when
 * they reopen the report.
 *
 * Stored HTML is always in one small canonical form: escaped text plus the
 * tags `<b> <i> <u> <mark> <br>`, with no attributes. Anything else is either
 * mapped onto those (the editor does that, see `RichTextEditor`) or escaped
 * as text by `sanitizeRich`. Runs on server and client: no DOM needed.
 */

export const RICH_TAGS = ["b", "i", "u", "mark"] as const;
export type RichTag = (typeof RICH_TAGS)[number];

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
    } else if (name && (RICH_TAGS as readonly string[]).includes(name)) {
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

/** The plain text a formatted copy stands for: line breaks kept, tags gone. */
export function richToPlain(html: string): string {
  return unescapeHtml(html.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]*>/g, ""));
}

/** Plain text as editor HTML. */
export function plainToRich(text: string): string {
  return escapeHtml(text).replace(/\r?\n/g, "<br>");
}

/** True when the HTML carries any formatting worth storing. */
export function hasFormatting(html: string): boolean {
  return /<(b|i|u|mark)>/i.test(html);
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
