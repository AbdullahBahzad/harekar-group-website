import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import Reveal from "@/components/Reveal";
import CountUp from "@/components/CountUp";
import RevealText from "@/components/RevealText";
import { FOUNDED_YEAR } from "@/data/company-stats";
import { getSiteContent, pick } from "@/lib/site-content";
import { visibleStats } from "@/lib/site-stats";
import type { Locale } from "@/i18n/routing";

type Content = Awaited<ReturnType<typeof getSiteContent>>;

/**
 * The company's published figures — people, vehicles and active units — each
 * under a thin gold rule, counting up as they scroll into view. Shared by the
 * home page band below and the About page, so both always show the same
 * numbers.
 */
export function StatsGrid({ content = null }: { content?: Content }) {
  const locale = useLocale() as Locale;
  // Edited in Site content (number, label in three languages, shown or hidden).
  const stats = visibleStats(content, locale);
  if (stats.length === 0) return null;

  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-5">
      {stats.map((stat, i) => {
        // A plain number counts up; anything else ("24/7", "15+") is shown as typed.
        const n = /^\d[\d,]*$/.test(stat.value) ? Number(stat.value.replace(/,/g, "")) : null;
        return (
          <Reveal key={`${i}-${stat.value}`} delay={0.04 * i}>
            <div className="border-gold flex flex-col-reverse justify-end border-s-2 ps-4">
              {stat.label && (
                <dt className="text-bone/75 mt-2 text-sm leading-snug font-medium sm:text-base">{stat.label}</dt>
              )}
              <dd
                dir="ltr"
                className="text-gold-deep text-start text-4xl leading-none font-light tracking-tight tabular-nums sm:text-5xl rtl:text-end"
              >
                {n !== null ? <CountUp value={n} /> : stat.value}
              </dd>
            </div>
          </Reveal>
        );
      })}
    </dl>
  );
}

/**
 * Directly beneath the opening section: the headline with its highlighted
 * close, a short company introduction beside it, and the figures beneath.
 * Carries the `about` anchor the header's About entry scrolls to. The full
 * statement, mission and vision live on the About page.
 */
export default function FactsSection({ content = null }: { content?: Content }) {
  const t = useTranslations("facts");
  const tStats = useTranslations("stats");
  const locale = useLocale() as Locale;
  // Every text here is edited in Site content; empty means the built-in text, unticked means hidden.
  const p = (field: string, fallback: string) => pick(content, field, locale, fallback);
  const eyebrow = p("factsEyebrow", tStats("since", { year: FOUNDED_YEAR }));
  const title = p("factsTitle", tStats("title"));
  const highlight = p("factsTitleHighlight", tStats("titleHighlight"));
  const intro = p("factsIntro", t("intro"));
  const more = p("factsMore", t("more"));
  const hasHead = Boolean(eyebrow || title || highlight);
  const hasSide = Boolean(intro || more);

  return (
    <section id="about" className="scroll-mt-24 bg-white px-4 pt-20 pb-20 sm:px-6 sm:pt-24 lg:px-10">
      <div className="mx-auto max-w-360">
        {(hasHead || hasSide) && (
        <div className="grid gap-8 lg:grid-cols-12 lg:items-end lg:gap-16">
          <div className="lg:col-span-7">
            {eyebrow && (
              <Reveal>
                <p className="text-gold-deep text-base font-bold">{eyebrow}</p>
              </Reveal>
            )}
            {(title || highlight) && (
              <RevealText
                text={title}
                highlight={highlight || undefined}
                className="font-display text-bone mt-3 text-3xl leading-tight font-bold tracking-tight text-balance sm:text-4xl"
              />
            )}
          </div>

          <Reveal delay={0.1} className="lg:col-span-5">
            {intro && <p className="text-bone/80 text-lg leading-relaxed text-pretty">{intro}</p>}
            {more && (
            <Link
              href="/about"
              className="text-bone hover:text-gold-deep group mt-4 inline-flex min-h-11 items-center gap-2 text-base font-bold transition-colors"
            >
              {more}
              <svg
                viewBox="0 0 16 16"
                className="size-4 transition-transform group-hover:translate-x-1 rtl:rotate-180 rtl:group-hover:-translate-x-1"
                fill="none"
                aria-hidden
              >
                <path
                  d="M1 8h14M15 8l-6-6M15 8l-6 6"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </Link>
            )}
          </Reveal>
        </div>
        )}

        {(hasHead || hasSide) && <hr className="border-bone/12 mt-12 mb-12" />}

        <StatsGrid content={content} />
      </div>
    </section>
  );
}
