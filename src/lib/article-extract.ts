import * as cheerio from "cheerio";

/**
 * Isolates the article body from a news page, not just its visible text.
 *
 * The naive version of this — strip every tag, collapse whitespace — pulls
 * in the nav bar, the sidebar's "most read" widget, the newsletter signup,
 * and the footer's social links right alongside the actual story, all
 * mashed into one run-on paragraph with no boundary between "the article"
 * and "everything else on the page". For a page with heavy chrome that is
 * unusable as a report body, not just untidy.
 *
 * This instead: drops elements that are never article prose (nav, header,
 * footer, forms, scripts...) and elements whose class or id names the usual
 * culprits (menu, sidebar, newsletter, share, related, comments...), then
 * takes what is left over structured as paragraphs — preserving the
 * boundaries between them — rather than one flattened blob.
 */

const STRUCTURAL_TAGS =
  "script, style, noscript, iframe, form, nav, header, footer, aside";

/**
 * Class/id substrings that mark a container as chrome rather than prose.
 * Matched case-insensitively against the *combined* class+id string, so
 * this catches "sidebar-widget", "site-nav", "newsletterForm", etc.
 */
const NOISE_PATTERN =
  /nav|menu|sidebar|widget|newsletter|subscribe|social|share|comment|related|footer|breadcrumb|cookie|advert|banner|promo|popup|modal|masthead|pagination|tag-list|taxonomy|carousel|ticker|breaking|marquee|slider|swiper|trending|most-read|mostread|popular|recommend|read-more|readmore|latest/i;

/**
 * Containers that hold the story itself, most specific first. When one is
 * found, only its paragraphs are taken — so a headline ticker or "latest
 * news" strip elsewhere on the page can never end up in the story (Shafaq's
 * "Breaking News" ticker did, Nov 2026).
 */
const ARTICLE_SELECTORS = [
  "[itemprop='articleBody']",
  ".article-body",
  ".article-content",
  ".article__body",
  ".story-body",
  ".post-content",
  ".entry-content",
  ".news-body",
  ".news-content",
  ".content-body",
  ".details-body",
  "article",
];

/**
 * Lines that are site furniture, not reporting: "Read more: …",
 * "Follow Channel8 for continuous updates:", "Copy link", "All rights
 * reserved", a lone "Loading…".
 */
const BOILERPLATE = [
  /^(read more|read also|also read|related|see also|recommended)\b/i,
  /^(follow|subscribe|join)\b.*\b(updates|channel|telegram|whatsapp|newsletter|us)\b/i,
  /copy link|all rights reserved|loading\.{2,}|loading related|subscribe to our|click here/i,
];
export const isBoilerplate = (text: string) => BOILERPLATE.some((re) => re.test(text));

/** A paragraph shorter than this is a caption, byline, or label, not prose. */
const MIN_PARAGRAPH_LENGTH = 40;

/** How much article text is worth keeping — Claude's context, or a bulletin body either way. */
const MAX_LENGTH = 6000;

/**
 * Puts back the space a page's markup leaves out between two sentences:
 * "on Sunday.Al-Dulaimi said" (a `<br>` or two `<span>`s side by side read
 * as one word). Only after a lower-case word and before a capital, so
 * "U.S.", "10:30" and "harekargroup.com" stay as they are.
 */
export function fixRunOnSentences(text: string): string {
  return text.replace(/(\p{Ll}{2,}[.!?;:,])(?=\p{Lu})/gu, "$1 ");
}

function cleanText(raw: string): string {
  return fixRunOnSentences(raw.replace(/\s+/g, " ").trim());
}

export function extractArticleText(html: string): string {
  const $ = cheerio.load(html);

  $(STRUCTURAL_TAGS).remove();
  // A line break inside a paragraph is a space between words, not nothing.
  $("br").replaceWith(" ");
  $("[class], [id]").each((_, el) => {
    const node = $(el);
    const signature = `${node.attr("class") ?? ""} ${node.attr("id") ?? ""}`;
    if (NOISE_PATTERN.test(signature)) node.remove();
  });

  // A paragraph that sits inside a link is a headline teaser, not the story.
  const prose = (scope: ReturnType<typeof $>) =>
    scope
      .find("p")
      .filter((_, el) => $(el).closest("a").length === 0)
      .map((_, el) => cleanText($(el).text()))
      .get()
      .filter((text) => text.length >= MIN_PARAGRAPH_LENGTH && !isBoilerplate(text));

  // Of all the blocks a selector matches (a page may also use <article> for
  // teaser cards), the one with the most prose is the story.
  for (const selector of ARTICLE_SELECTORS) {
    let best: string[] = [];
    let bestLength = 0;
    $(selector).each((_, el) => {
      const inside = prose($(el));
      const length = inside.reduce((n, p) => n + p.length, 0);
      if (length > bestLength) {
        best = inside;
        bestLength = length;
      }
    });
    if (bestLength >= 200) return [...new Set(best)].join("\n\n").slice(0, MAX_LENGTH);
  }

  const paragraphs = prose($.root());
  if (paragraphs.length > 0) {
    return [...new Set(paragraphs)].join("\n\n").slice(0, MAX_LENGTH);
  }

  /*
   * No paragraph survived — either the page genuinely has none (some sites
   * lay out article text in bare `<div>`s) or the noise removal above was
   * too aggressive for this particular markup. Falling back to whatever
   * text remains after stripping tags is worse prose but still better than
   * an empty body silently sending the analyst to write it from scratch.
   */
  // The page's own summary is cleaner than the whole page's text, which
  // brings menus and "Copy link … Loading" along with it.
  const summary = cleanText(
    $("meta[property='og:description']").attr("content") ?? $("meta[name='description']").attr("content") ?? "",
  );
  if (summary.length >= MIN_PARAGRAPH_LENGTH) return summary.slice(0, MAX_LENGTH);
  // A bot check ("Just a moment…") or an empty page: nothing usable.
  return "";
}
