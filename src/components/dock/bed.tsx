"use client";
import { ArrowDownToLine, SlidersHorizontal } from "lucide-react";
import { type CSSProperties, useEffect, useRef } from "react";
import { plural, t } from "@/i18n";
import { SendMenu } from "@/kit";
import { tally } from "@/lib/dock/stores";
import type { Totals } from "@/lib/dock/totals";
import { formatBytes, formatPercent, percentSaved } from "@/lib/format";
import type { Tally } from "@/lib/image/tally";
import { useStored } from "@/lib/stored";
import { useLocale } from "@/use-locale";

/** The lighter the batch, the narrower its weight is written, as on the plate of the home page. */
const narrowing = (share: number) => 142 - 92 * Math.min(1, Math.max(0, share));

const dayText = (day: string, lang: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString(lang === "en" ? "en-GB" : lang, { dateStyle: "long", timeZone: "UTC" });

/** "taken off 12 images on this device since 22 December 2026" */
export function tallyText({ images, since }: Tally, lang: string): string {
  if (!since) return plural(images, "taken off {count} image on this device", "taken off {count} images on this device");
  return plural(images, "taken off {count} image on this device since {day}", "taken off {count} images on this device since {day}", { day: dayText(since, lang) });
}

interface BedProps {
  totals: Totals;
  /** Images that can be saved now, and the files they become. */
  ready: number;
  files: number;
  saving: boolean;
  onSave: () => void;
  onStop: () => void;
  onApply: () => void;
  /** What the first file is, for the apps that could take the batch. */
  like: { name: string; type: string } | null;
  make: () => File[];
}

/** The lower jaw: what the batch weighs now, and the way out. */
export function Bed({ totals, ready, files, saving, onSave, onStop, onApply, like, make }: BedProps) {
  const lang = useLocale();
  const saved = useStored(tally);
  const jaw = useRef<HTMLElement>(null);
  // Long words or a notice make it taller; the settings beside the list have to end where it begins.
  useEffect(() => {
    const element = jaw.current;
    if (!element) return;
    const observer = new ResizeObserver(() => element.parentElement?.style.setProperty("--bed", `${element.offsetHeight}px`));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const { images, done, working, stale, before, after } = totals;
  const percent = percentSaved(before, after);
  const share = before > 0 ? after / before : 1;
  // While the press works the button already says what it will save.
  const count = working ? images : ready;
  const label = files > 1 || count > 1 ? t("Download ZIP ({count})", { count }) : t("Download");

  let figure = formatBytes(after, lang);
  let headline = "";
  let detail = "";
  if (!images) {
    const off = Math.max(0, saved.before - saved.after);
    figure = formatBytes(off, lang);
    headline = saved.images ? tallyText(saved, lang) : t("Nothing on the scale yet");
  } else if (working) {
    headline = plural(images, "{done} of {count} complete", "{done} of {count} images complete", { done });
    detail = t("{size} before", { size: formatBytes(before, lang) });
  } else if (!before) {
    headline = t("Nothing to save yet");
  } else {
    headline = percent > 0 ? t("{percent} lighter than the originals", { percent: formatPercent(percent, lang) }) : after > before ? t("{percent}% larger than the originals", { percent: Math.max(1, -percent) }) : t("As heavy as the originals");
    detail = after < before ? t("{size} before, {saved} taken off", { size: formatBytes(before, lang), saved: formatBytes(before - after, lang) }) : t("{size} before", { size: formatBytes(before, lang) });
  }

  return (
    <section ref={jaw} className="dock-bed on-steel" data-working={working > 0 || undefined} aria-label={t("Batch totals")} style={{ "--left": Math.min(1, share), "--wdth": narrowing(images ? 1 - share : 0) } as CSSProperties}>
      {stale ? (
        <div className="bed-notice">
          <p>{plural(stale, "Settings changed. {count} image still uses the old ones.", "Settings changed. {count} images still use the old ones.")}</p>
          <button type="button" className="btn" onClick={onApply}>
            Apply settings
          </button>
        </div>
      ) : null}
      <div className="weight-bar" aria-hidden="true">
        <i style={images ? undefined : { transform: "scaleX(0)" }} />
      </div>
      <div className="bed-row">
        <p className="pressed bed-weight nums" data-weight={images ? after : undefined}>
          {figure}
        </p>
        <div className="bed-facts" role="status">
          <p className="nums">
            <strong>{headline}</strong>
          </p>
          {detail ? <p className="nums">{detail}</p> : null}
        </div>
        <div className="bed-doors">
          <button type="button" className="btn bed-settings" popoverTarget="settings">
            <SlidersHorizontal size={19} strokeWidth={1.9} aria-hidden="true" />
            Settings
          </button>
          {working ? (
            <button type="button" className="btn bed-stop" onClick={onStop}>
              Cancel all
            </button>
          ) : like ? (
            <SendMenu className="btn bed-send" like={like} make={make} />
          ) : null}
          <button type="button" className="btn btn-red btn-big" disabled={!ready || working > 0 || saving} title={working ? t("Ready as soon as every image is pressed") : !ready ? t("Add an image first") : undefined} onClick={onSave}>
            <ArrowDownToLine size={21} strokeWidth={2} aria-hidden="true" />
            {saving ? t("Packing…") : label}
          </button>
        </div>
      </div>
    </section>
  );
}
