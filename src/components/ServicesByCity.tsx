"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import ServicesSlider from "@/components/ServicesSlider";
import type { ResolvedService } from "@/lib/services";
import { cn } from "@/lib/utils";

/**
 * The services slider with a city filter above it ("All cities", Erbil,
 * Duhok …), built from the cities ticked on the services in admin › Services.
 * With no cities ticked anywhere, it is the slider alone.
 */
export default function ServicesByCity({ services }: { services: ResolvedService[] }) {
  const t = useTranslations("services");
  const [city, setCity] = useState("");

  const cities = new Map<string, string>();
  for (const s of services) for (const c of s.cities) cities.set(c.id, c.name);
  if (cities.size === 0) return <ServicesSlider services={services} />;

  const shown = city ? services.filter((s) => s.cities.some((c) => c.id === city)) : services;
  const options = [["", t("allCities")], ...cities.entries()];

  return (
    <>
      <div className="mb-8 flex justify-center px-4">
        <div
          role="group"
          aria-label={t("cityFilter")}
          className="bg-surface border-bone/10 inline-flex max-w-full flex-wrap justify-center gap-1 rounded-2xl border p-1.5"
        >
          {options.map(([id, name]) => (
            <button
              key={id || "all"}
              type="button"
              aria-pressed={city === id}
              onClick={() => setCity(id)}
              className={cn(
                "min-h-10 cursor-pointer rounded-xl px-4 text-sm font-bold transition-colors",
                city === id ? "bg-gold text-ink shadow-sm" : "text-bone/70 hover:text-bone hover:bg-white",
              )}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      {/* Re-mounted per city: the slider's position belongs to one list. */}
      <ServicesSlider key={city || "all"} services={shown} />
    </>
  );
}
