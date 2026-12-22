"use client";
import Link from "next/link";
import { type CSSProperties, useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { colourCount, formatBytes, formatScore } from "@/lib/format";
import { FORMAT_LABEL } from "@/lib/image/formats";
import { pressOnce } from "@/lib/image/press-once";
import { loadSample, SAMPLES, type SampleImage } from "@/lib/image/samples";
import { DEFAULT_SETTINGS } from "@/lib/image/settings";
import { detectEncoderSupport } from "@/lib/image/support";
import type { EncoderSupport, OutputFormat, ProcessOutput, SourceFormat } from "@/lib/image/types";
import { useLocale } from "@/use-locale";
import { useSeen } from "./use-seen";

const PICTURES: { id: SampleImage["id"]; source: SourceFormat; label: string; small: string }[] = [
  { id: "photo", source: "jpeg", label: "A photo", small: "/samples/fjord-cabins-small.webp" },
  { id: "table", source: "png", label: "A screenshot", small: "/samples/tide-table.png" },
  { id: "poster", source: "svg", label: "A drawing", small: "/samples/shoal-poster.svg" },
];
/** Only what this browser can write takes part. Before that is known, the formats that every current one writes. */
const taking = (support: EncoderSupport | null): OutputFormat[] =>
  (["jpeg", "webp", "avif", "png"] as const).filter((format) => (format === "webp" ? support?.webp !== false : format === "avif" ? support?.avif : true));

type Lane = { state: "waiting" | "failed" } | { state: "working"; progress: number } | { state: "done"; output: ProcessOutput };
type Lanes = Partial<Record<OutputFormat, Lane>>;

/** One picture written in every format this browser knows, each pressed until it looks the same. */
export function Contest() {
  const locale = useLocale();
  const section = useRef<HTMLElement>(null);
  const seen = useSeen(section);
  const [picture, setPicture] = useState<SampleImage["id"]>("photo");
  const [heats, setHeats] = useState<Partial<Record<SampleImage["id"], Lanes>>>({});
  const started = useRef(new Set<string>());
  const [support, setSupport] = useState<EncoderSupport | null>(null);
  const formats = taking(support);

  useEffect(() => {
    if (!seen || started.current.has(picture)) return;
    started.current.add(picture);
    const known = PICTURES.find((one) => one.id === picture);
    const sample = SAMPLES.find((one) => one.id === picture);
    if (!known || !sample) return;
    const lane = (format: OutputFormat, value: Lane) => setHeats((all) => ({ ...all, [picture]: { ...all[picture], [format]: value } }));
    void (async () => {
      const [file, writes] = await Promise.all([loadSample(sample), detectEncoderSupport()]);
      setSupport(writes);
      await Promise.all(
        taking(writes).map(async (format) => {
          try {
            const settings = { ...DEFAULT_SETTINGS, format, mode: "look" as const, resize: { ...DEFAULT_SETTINGS.resize, mode: "max" as const, maxWidth: 1200, maxHeight: null } };
            const output = await pressOnce(file, known.source, settings, (progress) => lane(format, { state: "working", progress }));
            lane(format, { state: "done", output });
          } catch {
            lane(format, { state: "failed" });
          }
        }),
      );
    })().catch(() => {
      // The sample could not be loaded: choosing the picture again tries once more.
      started.current.delete(picture);
      for (const format of taking(null)) lane(format, { state: "failed" });
    });
  }, [seen, picture]);

  const lanes = heats[picture] ?? {};
  const weights = formats.flatMap((format) => {
    const lane = lanes[format];
    return lane?.state === "done" ? [{ format, bytes: lane.output.blob.size }] : [];
  });
  const heaviest = Math.max(1, ...weights.map((one) => one.bytes));
  const allIn = formats.every((format) => lanes[format] && !["waiting", "working"].includes(lanes[format].state));
  const best = allIn && weights.length ? weights.reduce((a, b) => (b.bytes < a.bytes ? b : a)).format : null;

  const detail = (lane: Lane | undefined): string => {
    if (lane?.state === "done") {
      const { quality, colors, score } = lane.output;
      const how = quality !== null ? t("Quality {quality}", { quality }) : colors !== null ? colourCount(colors) : t("Every pixel kept");
      return score === null || score >= 100 ? how : t("{how}, similarity {score}", { how, score: formatScore(score, locale) });
    }
    if (lane?.state === "failed") return t("This image could not be processed.");
    return t("On the press");
  };

  return (
    <section ref={section} className="contest" aria-labelledby="contest-title">
      <div className="wrap">
        <h2 id="contest-title" className="pressed h2">
          The best format depends on the picture
        </h2>
        <div className="contest-grid">
          <div className="contest-side">
            <p className="lead">Your browser has just written each one in every format it knows, 1200 pixels wide, pressed until it still looks the same. The bars are to scale.</p>
            <fieldset className="contest-pictures">
              <legend className="plain">Picture</legend>
              {PICTURES.map(({ id, label, small }) => (
                <label key={id}>
                  <input type="radio" name="contest" value={id} checked={picture === id} onChange={() => setPicture(id)} />
                  <img src={small} alt="" width={120} height={90} loading="lazy" />
                  <span>{label}</span>
                </label>
              ))}
            </fieldset>
            <p className="contest-door">
              <Link href="/compress/?sample=1&format=best">Let the compressor find the best format for each image</Link>
            </p>
          </div>
          <div>
            <ul className="lanes" aria-label={t("Weight in each format")}>
              {formats.map((format) => {
                const lane = lanes[format];
                const bytes = lane?.state === "done" ? lane.output.blob.size : null;
                const share = bytes ? bytes / heaviest : lane?.state === "working" ? lane.progress : 0;
                return (
                  <li key={format} data-state={lane?.state ?? "waiting"} data-best={best === format || undefined} style={{ "--share": share } as CSSProperties}>
                    <p className="lane-name">
                      <strong translate="no">{FORMAT_LABEL[format]}</strong>
                      <small className="nums">{detail(lane)}</small>
                    </p>
                    <p className="lane-bar">
                      <i aria-hidden="true" />
                      <span className="nums" data-weight={bytes ?? undefined}>
                        {bytes ? formatBytes(bytes, locale) : ""}
                      </span>
                    </p>
                  </li>
                );
              })}
            </ul>
            {support && !support.avif ? <p className="lanes-note small quiet">{support.webp ? "This browser cannot write AVIF, so it is not offered." : "This browser cannot write AVIF or WebP, so they are not offered."}</p> : null}
          </div>
        </div>
      </div>
    </section>
  );
}
