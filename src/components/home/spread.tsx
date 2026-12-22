"use client";
import { Copy } from "lucide-react";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { copy } from "@/kit";
import { formatBytes } from "@/lib/format";
import { parcelsOf } from "@/lib/image/export";
import { pictureMarkup } from "@/lib/image/markup";
import { pressOnce } from "@/lib/image/press-once";
import { loadSample, PHOTO_QUALITY, PHOTO_SMALL, SAMPLES } from "@/lib/image/samples";
import { DEFAULT_SETTINGS } from "@/lib/image/settings";
import { detectEncoderSupport } from "@/lib/image/support";
import type { EncodeSettings, ProcessOutput } from "@/lib/image/types";
import { useLocale } from "@/use-locale";
import { useSeen } from "./use-seen";

const WIDTHS = [480, 800, 1200, 1600];
const settings: EncodeSettings = {
  ...DEFAULT_SETTINGS,
  format: "webp",
  mode: "quality",
  quality: PHOTO_QUALITY,
  resize: { ...DEFAULT_SETTINGS.resize, mode: "max", maxWidth: 1600, maxHeight: null },
  widths: { on: true, list: WIDTHS, shown: 800, fallback: true },
};

/** Names and widths are known before the photo is pressed, so the markup stands there from the start. */
const MARKUP = pictureMarkup({
  format: "webp",
  files: WIDTHS.map((width) => ({ name: `fjord-cabins-${width}w.webp`, width })),
  fallback: { name: "fjord-cabins-800w.jpg" },
  width: 1600,
  height: 1067,
  shown: 800,
});

/** One photo in the widths a web page needs, drawn inside each other at one scale, with the markup that uses them. */
export function Spread() {
  const locale = useLocale();
  const section = useRef<HTMLElement>(null);
  const seen = useSeen(section);
  const [output, setOutput] = useState<ProcessOutput | null>(null);

  useEffect(() => {
    if (!seen) return;
    let active = true;
    Promise.all([loadSample(SAMPLES[0]), detectEncoderSupport()])
      .then(([file]) => pressOnce(file, "jpeg", settings))
      .then((result) => {
        if (active) setOutput(result);
      })
      // Without the files the section still shows the widths.
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [seen]);

  // A browser that cannot write WebP makes other files.
  const markup = (output && parcelsOf([{ output, original: SAMPLES[0].file }], "{name}", settings.widths, "")[0].markup) ?? MARKUP;
  const widest = WIDTHS[WIDTHS.length - 1];
  return (
    <section ref={section} className="spread" aria-labelledby="spread-title">
      <div className="wrap">
        <div className="spread-head">
          <h2 id="spread-title" className="pressed h2">
            One photo, ready for every screen
          </h2>
          <p className="lead">A phone needs no poster. Ask for several widths and you get them all, with the markup that lets the browser choose.</p>
        </div>
        <div className="spread-grid">
          <figure className="nest">
            <img src={PHOTO_SMALL} alt="" width={1200} height={800} loading="lazy" />
            {WIDTHS.map((width) => {
              const file = output?.widths.find((one) => one.width === width);
              return (
                <span key={width} className="nest-size nums" style={{ "--part": width / widest } as CSSProperties}>
                  <b>{t("{width} px", { width })}</b>
                  {file ? <em data-weight={file.blob.size}>{formatBytes(file.blob.size, locale)}</em> : null}
                </span>
              );
            })}
          </figure>
          <div className="markup">
            <pre tabIndex={0} aria-label={t("The markup for this photo")}>
              <code>{markup}</code>
            </pre>
            <button type="button" className="btn" onClick={() => void copy(markup, t("Copied the markup"))}>
              <Copy size={18} strokeWidth={1.9} aria-hidden="true" />
              Copy the markup
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
