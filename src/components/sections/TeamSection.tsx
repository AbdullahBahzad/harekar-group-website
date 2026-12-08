import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import Reveal from "@/components/Reveal";
import { getPublishedTeam, type PublicTeamMember } from "@/lib/team";
import { getSiteContent, pick } from "@/lib/site-content";
import type { Locale } from "@/i18n/routing";

/**
 * "Our Team" — the chairman's message beside his photo, then each member with
 * their photo, title and their own words, as on harekargroup.com/our_team.
 * Everything here is edited in the admin's Team station.
 */
export default async function TeamSection({
  as: Heading = "h2",
  embedded = false,
}: {
  as?: "h1" | "h2";
  /** Inside the About page: no section padding of its own, a rule above it. */
  embedded?: boolean;
}) {
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations("team");
  const content = await getSiteContent();
  // Site content: hide the whole part, or only its heading; the heading's words.
  if (content?.showTeam === false) return null;
  const showHeading = content?.showTeamHeading !== false;
  const p = (field: string, fallback: string) => pick(content, field, locale, fallback);
  const team = await getPublishedTeam(locale);
  const lead = team.find((m) => m.lead) ?? null;
  const members = team.filter((m) => m !== lead);

  return (
    <section
      id="team"
      className={embedded ? "border-bone/10 mt-20 scroll-mt-24 border-t pt-16" : "mx-auto max-w-6xl scroll-mt-24 px-6 py-24"}
    >
      {showHeading && (
        <Reveal>
          {p("teamEyebrow", t("eyebrow")) && (
            <p className="text-gold-deep text-sm font-bold tracking-wide sm:text-base">{p("teamEyebrow", t("eyebrow"))}</p>
          )}
          {p("teamTitle", t("title")) && (
            <Heading className="font-display text-bone mt-5 max-w-3xl text-3xl leading-tight font-bold text-balance sm:text-4xl lg:text-5xl">
              {p("teamTitle", t("title"))}
            </Heading>
          )}
          {p("teamSubtitle", t("subtitle")) && (
            <p className="text-bone/70 mt-6 max-w-2xl text-lg leading-relaxed text-pretty">{p("teamSubtitle", t("subtitle"))}</p>
          )}
        </Reveal>
      )}

      {lead && (
        <Reveal delay={0.05}>
          <article className={`border-bone/14 grid items-start gap-10 border-t pt-12 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-16 ${showHeading ? "mt-16" : ""}`}>
            <div className="text-bone/80 space-y-5 text-base leading-relaxed text-pretty">
              {lead.bio.map((p, i) => (
                <p key={i} className={i === 0 ? "text-bone font-semibold" : undefined}>
                  {p.question ? `${p.question} ${p.text}` : p.text}
                </p>
              ))}
            </div>
            <Person member={lead} large />
          </article>
        </Reveal>
      )}

      <div className="mt-20 space-y-16">
        {members.map((m, i) => (
          <Reveal key={m.id} delay={0.05}>
            <article
              className={`border-bone/14 grid items-start gap-8 border-t pt-12 md:grid-cols-[14rem_minmax(0,1fr)] md:gap-12 ${
                i % 2 === 1 ? "md:grid-cols-[minmax(0,1fr)_14rem]" : ""
              }`}
            >
              <div className={i % 2 === 1 ? "md:order-2" : undefined}>
                <Person member={m} />
              </div>
              <div className="space-y-6">
                {m.bio.map((p, k) =>
                  p.question ? (
                    <div key={k}>
                      <h3 className="text-bone text-base font-bold text-pretty">{p.question}</h3>
                      <p className="text-bone/75 mt-2 text-sm leading-relaxed text-pretty sm:text-base">{p.text}</p>
                    </div>
                  ) : (
                    <p key={k} className="text-bone/75 text-sm leading-relaxed text-pretty sm:text-base">
                      {p.text}
                    </p>
                  ),
                )}
              </div>
            </article>
          </Reveal>
        ))}
      </div>
    </section>
  );
}

function Person({ member, large = false }: { member: PublicTeamMember; large?: boolean }) {
  return (
    <figure className="text-center">
      <div className={`relative mx-auto overflow-hidden rounded-2xl bg-gradient-to-b from-[#f3ecdc] to-[#e6dcc6] ${large ? "aspect-[3/4] w-64" : "aspect-[3/4] w-52"}`}>
        {member.photo ? (
          <Image
            src={member.photo}
            alt={member.name}
            fill
            sizes={large ? "256px" : "208px"}
            className="object-contain object-bottom"
          />
        ) : (
          <span className="text-bone/30 absolute inset-0 flex items-center justify-center text-5xl font-bold">
            {member.name.slice(0, 1)}
          </span>
        )}
      </div>
      <figcaption className="mt-4">
        <p className="text-gold-deep text-lg font-bold tracking-wide uppercase">{member.name}</p>
        <p className="text-bone/70 mt-1 text-sm tracking-wide uppercase">{member.title}</p>
      </figcaption>
    </figure>
  );
}
