"use client";

import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { formatPercent, formatSize } from "@/lib/format";
import { displayNaming, outputName } from "@/lib/image/naming";
import { DEFAULT_SETTINGS } from "@/lib/image/settings";

/** Illustrative sizes for the landing page. Actual results vary by image. */
const pressed = [
  { name: "team-photo.jpg", format: "webp", before: 4.8, unit: "MB", after: 412, pct: 91, width: 9 },
  { name: "screenshot.png", format: "png", before: 1.2, unit: "MB", after: 318, pct: 73, width: 27 },
  { name: "logo.svg", format: "png", before: 38, unit: "KB", after: 21, pct: 45, width: 55 },
] as const;

export function ExampleBatch() {
  const lang = useLocale();
  const naming = displayNaming(DEFAULT_SETTINGS.naming, lang);
  return (
    <div className="overflow-hidden rounded-2xl border bg-card shadow-sm" role="img" aria-label="Example: three images compressed by 91, 73 and 45 percent">
      <div className="flex items-center flex-wrap justify-between gap-2 border-b bg-muted/50 px-4 py-2.5 text-xs">
        <span className="font-medium">Example batch</span>
        <bdi translate="no" dir="ltr" className="rounded-full bg-brand-soft px-2 py-0.5 font-medium text-brand">
          {formatSize(6, "MB", 1, lang)} → {formatSize(751, "KB", 0, lang)}
        </bdi>
      </div>
      <ul translate="no" className="divide-y">
        {pressed.map((row) => (
          <li key={row.name} className="space-y-2 px-4 py-3.5">
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <bdi dir="ltr" className="truncate font-mono text-[13px]">{outputName(t(row.name), row.format, naming)}</bdi>
              <span dir="ltr" className="shrink-0 font-mono text-xs font-semibold text-emerald-700 tabular dark:text-emerald-300">−{formatPercent(row.pct, lang)}</span>
            </div>
            <div className="bg-hatch h-2 overflow-hidden rounded-full bg-muted">
              <div className="h-full rounded-full bg-brand" style={{ width: `${row.width}%` }} />
            </div>
            <div className="flex flex-wrap justify-between gap-1 text-xs text-muted-foreground tabular">
              <bdi dir="ltr" className="wrap-anywhere">{t(row.name)}</bdi>
              <span dir="ltr">
                <span className="line-through decoration-muted-foreground/40">{formatSize(row.before, row.unit, row.unit === "MB" ? 1 : 0, lang)}</span> → <span className="text-foreground">{formatSize(row.after, "KB", 0, lang)}</span>
              </span>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
