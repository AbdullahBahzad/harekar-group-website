/**
 * Arabic and Kurdish (Sorani) text — two of the news sources write in them —
 * reads right to left, so its paragraphs are set flush right. True when
 * Arabic-script letters outnumber Latin ones.
 */
export function isRtl(text: string): boolean {
  const arabic = text.match(/[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/g)?.length ?? 0;
  const latin = text.match(/[A-Za-z]/g)?.length ?? 0;
  return arabic > latin;
}

/** The alignment for a run of story text. */
export const rtlAlign = (text: string) => (isRtl(text) ? ({ textAlign: "right" } as const) : {});
