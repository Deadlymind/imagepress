"use client";
import { ArrowDownToLine, SlidersHorizontal, TriangleAlert } from "lucide-react";
import { type CSSProperties, useEffect, useRef } from "react";
import { plural, t } from "@/i18n";
import { SendMenu } from "@/kit";
import { tally } from "@/lib/dock/stores";
import type { Totals } from "@/lib/dock/totals";
import { troubleText, verdictOf } from "@/lib/dock/words";
import { useStored } from "@/lib/stored";
import { useLocale } from "@/use-locale";

/** The lighter the batch, the narrower its weight is written, as on the plate of the home page. */
const narrowing = (share: number) => 142 - 92 * Math.min(1, Math.max(0, share));

interface BedProps {
  totals: Totals;
  /** Images that can be saved now. */
  ready: number;
  /** The files they become, or null as long as that is open. */
  files: number | null;
  saving: boolean;
  onSave: () => void;
  onStop: () => void;
  onApply: () => void;
  /** Leads to the images something is wrong with, one after the other. */
  onShow: (ids: readonly string[]) => void;
  /** What the first file is, for the apps that could take the batch. */
  like: { name: string; type: string } | null;
  make: () => File[];
}

/** The lower jaw: what the batch weighs now, and the way out. */
export function Bed({ totals, ready, files, saving, onSave, onStop, onApply, onShow, like, make }: BedProps) {
  const lang = useLocale();
  const saved = useStored(tally);
  const jaw = useRef<HTMLElement>(null);
  // Long words or a notice make it taller; the settings beside the list and the messages above it have to end where it begins.
  useEffect(() => {
    const element = jaw.current;
    if (!element) return;
    const page = document.body.style;
    const observer = new ResizeObserver(() => page.setProperty("--bed", `${element.offsetHeight}px`));
    observer.observe(element);
    return () => {
      observer.disconnect();
      page.removeProperty("--bed");
    };
  }, []);
  const { images, working, stale, before, after, troubles } = totals;
  const share = before > 0 ? after / before : 1;
  const { figure, headline, detail } = verdictOf(totals, saved, lang);
  // While the press works the button already says what it will save. The number is that of the files in the ZIP.
  const label = files === null ? t("Download ZIP") : files > 1 ? t("Download ZIP ({count})", { count: files }) : t("Download");

  return (
    <section ref={jaw} className="dock-bed on-steel" data-working={working > 0 || undefined} aria-label={t("Batch totals")} style={{ "--left": Math.min(1, share), "--wdth": narrowing(images ? 1 - share : 0) } as CSSProperties}>
      {stale ? (
        <div className="bed-notice">
          <p>{plural(stale, "Settings changed. {count} image still uses the old ones.", "Settings changed. {count} images still use the old ones.")}</p>
          <button type="button" className="btn btn-red" onClick={onApply}>
            Apply settings
          </button>
        </div>
      ) : null}
      {/* While images are on the press it changes all the time. */}
      <div className="bed-troubles" role="status">
        {working ? null : troubles.map(({ kind, ids }) => (
          <button key={kind} type="button" className="text-btn nums" onClick={() => onShow(ids)}>
            <TriangleAlert size={17} strokeWidth={2} aria-hidden="true" />
            {troubleText(kind, ids.length)}
          </button>
        ))}
      </div>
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
          {/* Old settings are to be applied first, so that is the loud button then. */}
          <button type="button" className={`btn btn-big bed-save${stale ? "" : " btn-red"}`} disabled={!ready || working > 0 || saving} title={working ? t("Ready as soon as every image is pressed") : !ready ? t("Add an image first") : undefined} onClick={(event) => (event.detail > 1 ? undefined : onSave())}>
            <ArrowDownToLine size={21} strokeWidth={2} aria-hidden="true" />
            {saving ? t("Packing…") : label}
          </button>
        </div>
      </div>
    </section>
  );
}
