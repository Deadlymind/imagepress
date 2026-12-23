"use client";
import { ArrowDownToLine, Copy } from "lucide-react";
import { type CSSProperties, useSyncExternalStore } from "react";
import { Notes } from "@/components/notes";
import { t } from "@/i18n";
import { addressOf, appOf, copy, SendMenu } from "@/kit";
import type { DockItem } from "@/lib/dock/store";
import { animationText, heavierBecause, listOf, pixels, strengthOf } from "@/lib/dock/words";
import { formatBytes, formatScore } from "@/lib/format";
import type { Parcel } from "@/lib/image/export";
import { factsOf } from "@/lib/image/facts";
import { FORMAT_LABEL, OUTPUT_MIME } from "@/lib/image/formats";
import { displayName } from "@/lib/image/samples";
import { LIMITS } from "@/lib/image/settings";
import type { ProcessOutput } from "@/lib/image/types";
import { savedBytes } from "@/lib/image/weight";
import { useLocale } from "@/use-locale";
import { Group, RangeField, Switch } from "./fields";
import type { Dock } from "./use-dock";

interface ImageSheetProps {
  dock: Dock;
  item: DockItem;
  parcel: Parcel | null;
  onDownload: (id: string) => void;
}

/** An SVG stays sharp at any size as long as it is one. The app next door keeps it that way. */
function StillADrawing() {
  const smith = appOf("svgsmith");
  return (
    <p className="hint">
      An SVG is a drawing that stays sharp at any size. The pressed file is made of pixels.{" "}
      {smith ? (
        <a href={addressOf(smith, "/optimize/")} target="_blank" rel="noopener">
          Make the drawing itself lighter in SVGSmith
        </a>
      ) : null}
    </p>
  );
}

/** What the image weighed in each format, on one scale. The red one was kept. */
function Trials({ output: { tried, format, kept: stays } }: { output: ProcessOutput }) {
  const lang = useLocale();
  const most = Math.max(...tried.map(({ bytes }) => bytes));
  return (
    <Group title={t("Tried in each format")}>
      <ul className="tried nums">
        {tried.map((one) => {
          const kept = stays === null && one.format === format;
          return (
            <li key={one.format} data-kept={kept || undefined} style={{ "--share": one.bytes / most } as CSSProperties}>
              <span translate="no">{FORMAT_LABEL[one.format]}</span>
              <i aria-hidden="true" />
              <span>
                <b data-weight={one.bytes}>{formatBytes(one.bytes, lang)}</b>
                {one.score === null ? null : <small>{t("similarity {score}", { score: formatScore(one.score, lang) })}</small>}
                {kept ? <span className="plain">This one was kept</span> : null}
              </span>
            </li>
          );
        })}
      </ul>
      {stays === "lightest" ? <p className="hint">The original is lighter than any of these, so it stays.</p> : null}
    </Group>
  );
}

/** Everything about the one image under the press: its own quality, what the file says, and how it is saved. */
export function ImageSheet({ dock, item, parcel, onDownload }: ImageSheetProps) {
  const { store, setOwn, settings } = dock;
  const lang = useLocale();
  const row = useSyncExternalStore(store.subscribe, () => store.row(item.id));
  const source = store.source(item.id);
  if (!source) return null;
  const { file, format } = source;
  const output = row.result?.output ?? null;
  const heavier = output !== null && savedBytes(output) > file.size;
  const moving = output ? animationText(output, settings.format, store.writes?.webp === true && typeof ImageDecoder !== "undefined") : "";
  const facts = factsOf(output?.before ?? null, lang);
  const left = factsOf(output?.after ?? null, lang);
  // A quality of its own starts from the one in force, so nothing jumps.
  const start = output?.quality ?? settings.quality;

  return (
    <>
      <section className="group">
        <h3 className="group-title image-name" data-user-content="">
          {displayName(file)}
        </h3>
        <dl className="twins nums">
          <div>
            <dt>Original</dt>
            <dd>{listOf([FORMAT_LABEL[format], ...(output ? [pixels(output.srcWidth, output.srcHeight)] : []), formatBytes(file.size, lang)], lang)}</dd>
          </div>
          {output ? (
            <div>
              <dt>Pressed</dt>
              <dd>
                {listOf([FORMAT_LABEL[output.format], pixels(output.width, output.height), formatBytes(output.blob.size, lang)], lang)}
                <small>{strengthOf(output, item.own !== undefined, lang)}</small>
              </dd>
            </div>
          ) : null}
        </dl>
        {heavier ? <p className="hint hint-bad">{heavierBecause(output, format)}</p> : null}
        {output?.kept === "fits" ? <p className="hint">It was under your limit already, so the picture was not touched.</p> : null}
        {output?.wanted ? <p className="hint">{t("The image has too few pixels for {size} px, so the result is smaller. “Allow upscaling” under “Resize” enlarges it.", { size: pixels(output.wanted.width, output.wanted.height) })}</p> : null}
        {moving ? <p className="hint">{moving}</p> : null}
        {settings.widths.on && output?.animation === "moves" ? <p className="hint">A set of widths is made of still pictures, so an animation stays a single file.</p> : null}
        {format === "svg" && output ? <StillADrawing /> : null}
      </section>

      {output && output.tried.length > 1 ? <Trials output={output} /> : null}

      <section className="group">
        <Switch
          label={t("Quality for this image alone")}
          help={item.own ? undefined : t("The other images keep the common setting.")}
          checked={item.own !== undefined}
          onChange={(on) => setOwn(item.id, on ? { quality: Math.round(start) } : undefined)}
        />
        {item.own ? <RangeField label={t("Quality")} sliderLabel={t("Quality slider")} {...LIMITS.quality} value={item.own.quality} ends={[t("Smaller file"), t("Better picture")]} onChange={(quality) => setOwn(item.id, { quality })} /> : null}
      </section>

      {parcel && output ? (
        <Group title={t("Saved as")}>
          {parcel.markup ? (
            <>
              <ul className="files nums">
                {parcel.files.map((one) => (
                  <li key={one.name}>
                    <span data-user-content="">{one.name}</span>
                    <b>{formatBytes(one.blob.size, lang)}</b>
                  </li>
                ))}
              </ul>
              <p className="hint nums">{t("{size} together", { size: formatBytes(savedBytes(output), lang) })}</p>
            </>
          ) : (
            <p className="saved-name" data-user-content="">
              {parcel.name}
            </p>
          )}
          <div className="group-doors">
            <button type="button" className="btn" onClick={(event) => (event.detail > 1 ? undefined : onDownload(item.id))}>
              <ArrowDownToLine size={18} strokeWidth={1.9} aria-hidden="true" />
              Download
            </button>
            {parcel.markup ? (
              <button type="button" className="btn" onClick={() => void copy(parcel.markup ?? "", t("Copied the markup"))}>
                <Copy size={18} strokeWidth={1.9} aria-hidden="true" />
                Copy the markup
              </button>
            ) : null}
            <SendMenu className="btn" like={{ name: parcel.name, type: OUTPUT_MIME[output.format] }} make={() => [new File([output.blob], parcel.name, { type: OUTPUT_MIME[output.format] })]} />
          </div>
        </Group>
      ) : null}

      <Group title={t("What the file says")}>
        {!output ? (
          <p className="hint">The notes in the file are read while it is pressed.</p>
        ) : facts.length ? (
          <>
            {output.before?.place && !output.after?.place ? <p className="hint">This image says where it was taken. The pressed file no longer does, but the original on your device still will.</p> : null}
            <Notes before={facts} after={left} />
          </>
        ) : output.before ? (
          <p className="hint">Nothing about you: no camera, no place, no date.</p>
        ) : (
          <p className="hint">{t("Notes in {format} files are not read here. The pressed file carries none.", { format: FORMAT_LABEL[format] })}</p>
        )}
      </Group>
    </>
  );
}
