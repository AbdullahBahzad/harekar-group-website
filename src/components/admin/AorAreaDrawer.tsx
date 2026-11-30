"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import type { LeafletArea, LeafletPin } from "@/components/IraqLeafletMap";
import { MAX_AOR_POINTS, type AorArea } from "@/lib/aor-area";

const IraqLeafletMap = dynamic(() => import("@/components/IraqLeafletMap"), { ssr: false });

/**
 * Draws a client's AOR outline: each click on the map adds a corner, Undo
 * takes the last one back, Clear starts again. Three corners or more make
 * the area. Posted with the form as `aorArea` (JSON).
 */
export default function AorAreaDrawer({ initial }: { initial: AorArea | null }) {
  const t = useTranslations("admin.reports.clients.area");
  const [points, setPoints] = useState<AorArea>(initial ?? []);

  const areas = useMemo<LeafletArea[] | undefined>(
    () => (points.length >= 3 ? [{ id: "aor", rings: [points], tone: "#2f6b1f" }] : undefined),
    [points],
  );
  const pins = useMemo<LeafletPin[]>(
    () => points.map(([lng, lat], i) => ({ id: `p${i}`, lat, lng, tone: "#b8860b", selected: i === points.length - 1 })),
    [points],
  );

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <span className="text-bone/60 text-[11px]">{t("label")}</span>
        <span className="text-bone/45 text-[11px]">{t("hint", { count: points.length })}</span>
        <button
          type="button"
          disabled={points.length === 0}
          onClick={() => setPoints((p) => p.slice(0, -1))}
          className="border-bone/26 text-bone/75 ms-auto min-h-8 cursor-pointer rounded-md border px-2.5 text-[11px] disabled:opacity-40"
        >
          {t("undo")}
        </button>
        <button
          type="button"
          disabled={points.length === 0}
          onClick={() => setPoints([])}
          className="border-bone/26 text-bone/75 hover:text-status-critical min-h-8 cursor-pointer rounded-md border px-2.5 text-[11px] disabled:opacity-40"
        >
          {t("clear")}
        </button>
      </div>
      <div className="border-bone/16 h-72 overflow-hidden rounded-md border">
        <IraqLeafletMap
          markers={pins}
          areas={areas}
          className="h-full w-full"
          ariaLabel={t("label")}
          onMapClick={(lat, lng) =>
            setPoints((p) =>
              p.length >= MAX_AOR_POINTS ? p : [...p, [Math.round(lng * 10000) / 10000, Math.round(lat * 10000) / 10000]],
            )
          }
        />
      </div>
      <input type="hidden" name="aorArea" value={points.length >= 3 ? JSON.stringify(points) : ""} />
    </div>
  );
}
