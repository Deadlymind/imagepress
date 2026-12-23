"use client";
import { useId, useRef, useSyncExternalStore } from "react";
import { t } from "@/i18n";
import { toast } from "@/kit";
import { tally } from "@/lib/dock/stores";
import { tallyText } from "@/lib/dock/words";
import { colourCount, formatBytes, formatMark, formatScore } from "@/lib/format";
import { colorsForQuality } from "@/lib/image/encode";
import { supportedFormat } from "@/lib/image/formats";
import { TOKENS, unknownTokens } from "@/lib/image/naming";
import { cleanWidths, DEFAULT_SETTINGS, LIMITS, LOOKS } from "@/lib/image/settings";
import { EMPTY_TALLY, joinTallies } from "@/lib/image/tally";
import type { CompressionMode, FitMode, FormatChoice, LookLevel, ResizeMode, ResizeSettings, Settings as AllSettings, WidthSettings } from "@/lib/image/types";
import { useStored } from "@/lib/stored";
import { useLocale } from "@/use-locale";
import { Choice, DraftField, Group, NumberField, plainDigits, RangeField, Switch } from "./fields";
import { Recipes } from "./recipes";
import type { Dock } from "./use-dock";

const TARGETS = [100, 250, 500, 1000];
const WAYS: readonly { mode: CompressionMode; title: string; help: string }[] = [
  { mode: "look", title: "Keep the look", help: "The smallest file that still looks the same" },
  { mode: "quality", title: "Set the quality", help: "The same strength for every image" },
  { mode: "target", title: "Hit a size", help: "The best picture that fits under a limit" },
];
const LEVELS: readonly { value: LookLevel; label: string }[] = [
  { value: "strict", label: "Strict" },
  { value: "normal", label: "Normal" },
  { value: "loose", label: "Loose" },
];
const FIT_HELP: Record<FitMode, string> = {
  cover: "Fills the whole size and crops what does not fit.",
  contain: "Fits the whole image inside and pads the rest.",
  stretch: "Forces the exact size, ignoring the aspect ratio.",
};

interface PartProps {
  settings: AllSettings;
  change: Dock["change"];
}

/** How hard to press, in one of three ways. */
function Weight({ settings, change, mayWritePng }: PartProps & { mayWritePng: boolean }) {
  const lang = useLocale();
  const name = useId();
  const more = {
    look: (
      <>
        <Choice label={t("How strict")} hideLabel value={settings.look} options={LEVELS} onChange={(look) => change({ look })} />
        <p className="hint nums">{t("Every image has to score at least {score} of 100 against its original.", { score: formatScore(LOOKS[settings.look] * 100, lang) })}</p>
      </>
    ),
    quality: <RangeField label={t("Quality")} sliderLabel={t("Quality slider")} {...LIMITS.quality} value={settings.quality} ends={[t("Smaller file"), t("Better picture")]} onChange={(quality) => change({ quality }, "quality")} />,
    target: (
      <>
        <NumberField label={t("Keep each file under")} {...LIMITS.targetKB} value={settings.targetKB} unit={t("KB")} onCommit={(targetKB) => (targetKB === null ? undefined : change({ targetKB }, "target"))} />
        <div className="chips" role="group" aria-label={t("Common target sizes")}>
          {TARGETS.map((kb) => (
            <button key={kb} type="button" className="nums" aria-pressed={settings.targetKB === kb} onClick={() => change({ targetKB: kb })}>
              {formatMark(kb * 1000, lang)}
            </button>
          ))}
        </div>
        <Switch label={t("Shrink the dimensions when quality alone is not enough")} checked={settings.targetAllowResize} onChange={(targetAllowResize) => change({ targetAllowResize })} />
      </>
    ),
  };
  return (
    <Group title={t("Weight")}>
      <fieldset className="ways">
        <legend className="plain">How to press</legend>
        {WAYS.map(({ mode, title, help }) => (
          <div key={mode} className="way" data-on={settings.mode === mode || undefined}>
            <label>
              <input type="radio" name={name} value={mode} checked={settings.mode === mode} onChange={() => change({ mode })} />
              <span>
                <b>{title}</b>
                <small>{help}</small>
              </span>
            </label>
            {settings.mode === mode ? <div className="way-more">{more[mode]}</div> : null}
          </div>
        ))}
      </fieldset>
      {mayWritePng ? (
        <Switch
          label={t("Reduce PNG colours")}
          help={
            !settings.pngReduceColors
              ? t("PNG stays lossless, so savings are modest.")
              : settings.mode === "target"
                ? t("Uses as many colours as fit under the target.")
                : settings.mode === "look"
                  ? t("Uses as few colours as still look the same.")
                  : settings.quality >= 100
                    ? t("Quality 100 keeps PNG lossless.")
                    : t("Up to {colours} at this quality.", { colours: colourCount(colorsForQuality(settings.quality)) })
          }
          checked={settings.pngReduceColors}
          onChange={(pngReduceColors) => change({ pngReduceColors })}
        />
      ) : null}
    </Group>
  );
}

function Dimensions({ settings, change }: PartProps) {
  const { resize } = settings;
  const patch = (next: Partial<ResizeSettings>, label?: string) => change((now) => ({ resize: { ...now.resize, ...next } }), label);
  const most = resize.upscale ? LIMITS.percent.max : 100;
  return (
    <Group title={t("Resize")}>
      <select className="select" aria-label={t("Resize mode")} value={resize.mode} onChange={(event) => patch({ mode: event.target.value as ResizeMode })}>
        <option value="none">Keep original size</option>
        <option value="max">Limit width and height</option>
        <option value="percent">Scale by percentage</option>
        <option value="exact">Exact size</option>
      </select>
      {resize.mode === "max" ? (
        <>
          <div className="pair">
            <NumberField label={t("Max width")} {...LIMITS.dimension} value={resize.maxWidth} empty={t("Any")} unit="px" onCommit={(maxWidth) => patch({ maxWidth }, "max-width")} />
            <NumberField label={t("Max height")} {...LIMITS.dimension} value={resize.maxHeight} empty={t("Any")} unit="px" onCommit={(maxHeight) => patch({ maxHeight }, "max-height")} />
          </div>
          <p className="hint">The aspect ratio is kept. Leave a box empty for no limit.</p>
        </>
      ) : null}
      {resize.mode === "percent" ? (
        <RangeField label={t("Scale")} sliderLabel={t("Scale percentage")} min={LIMITS.percent.min} max={most} value={Math.min(resize.percent, most)} unit="%" onChange={(percent) => patch({ percent }, "percent")} />
      ) : null}
      {resize.mode === "exact" ? (
        <>
          <div className="pair">
            <NumberField label={t("Width")} {...LIMITS.dimension} value={resize.width} unit="px" onCommit={(width) => (width === null ? undefined : patch({ width }, "width"))} />
            <NumberField label={t("Height")} {...LIMITS.dimension} value={resize.height} unit="px" onCommit={(height) => (height === null ? undefined : patch({ height }, "height"))} />
          </div>
          <Choice
            label={t("Fit mode")}
            hideLabel
            value={resize.fit}
            options={[
              { value: "cover", label: t("Cover") },
              { value: "contain", label: t("Contain") },
              { value: "stretch", label: t("Stretch") },
            ]}
            onChange={(fit) => patch({ fit })}
          />
          <p className="hint">{FIT_HELP[resize.fit]}</p>
        </>
      ) : null}
      {resize.mode === "none" ? null : <Switch label={t("Allow upscaling")} help={t("Off: small images are never enlarged.")} checked={resize.upscale} onChange={(upscale) => patch({ upscale })} />}
    </Group>
  );
}

function Widths({ settings, change, modern }: PartProps & { modern: boolean }) {
  const { widths } = settings;
  const patch = (next: Partial<WidthSettings>, label?: string) => change((now) => ({ widths: { ...now.widths, ...next } }), label);
  const read = (text: string) => {
    const list = cleanWidths(plainDigits(text).split(/[^0-9]+/).filter(Boolean));
    return list.length ? list.join(", ") : null;
  };
  return (
    <Group title={t("Several widths")}>
      <Switch label={t("Make a set for a web page")} help={t("Each screen then loads the width it needs.")} checked={widths.on} onChange={(on) => patch({ on })} />
      {widths.on ? (
        <>
          <label className="stacked">
            <span className="field-label">Widths in pixels</span>
            <DraftField label={t("Widths in pixels")} className="nums" maxLength={60} value={widths.list.join(", ")} read={read} onCommit={(text) => patch({ list: cleanWidths(text.split(", ")) }, "widths")} />
          </label>
          <NumberField label={t("Widest it is shown on the page")} {...LIMITS.shown} value={widths.shown} unit="px" onCommit={(shown) => (shown === null ? undefined : patch({ shown }, "shown"))} />
          {modern ? <Switch label={t("Add a JPEG or PNG for old browsers")} checked={widths.fallback} onChange={(fallback) => patch({ fallback })} /> : null}
          <p className="hint">The ZIP also holds pictures.html with the finished markup.</p>
        </>
      ) : null}
    </Group>
  );
}

const hex = (text: string) => {
  const value = text.trim().startsWith("#") ? text.trim() : `#${text.trim()}`;
  return /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
};

function Background({ settings, change }: PartProps) {
  const { background } = settings;
  return (
    <Group title={t("Background colour")}>
      <div className="colour">
        <input type="color" aria-label={t("Background colour picker")} value={background} onChange={(event) => change({ background: event.target.value }, "background")} />
        <DraftField label={t("Background colour as hex")} className="nums" maxLength={7} value={background} read={hex} onCommit={(next) => change({ background: next }, "background")} />
        {[
          { value: "#ffffff", label: t("White background") },
          { value: "#000000", label: t("Black background") },
        ].map(({ value, label }) => (
          <button key={value} type="button" className="swatch" aria-label={label} title={label} aria-pressed={background === value} style={{ backgroundColor: value }} onClick={() => change({ background: value })} />
        ))}
      </div>
      <p className="hint">JPEG has no transparency, so see-through areas are filled with this colour.</p>
    </Group>
  );
}

const TOKEN_LABELS: Record<(typeof TOKENS)[number], string> = {
  name: "Name",
  number: "Number",
  width: "Width",
  height: "Height",
  quality: "Quality",
  format: "Format",
  date: "Today",
  taken: "Day it was taken",
};

function Names({ settings, change, example }: PartProps & { example: string | null }) {
  const id = useId();
  const field = useRef<HTMLInputElement>(null);
  const { pattern } = settings;
  const unknown = unknownTokens(pattern);
  const insert = (token: string) => {
    const input = field.current;
    const from = input?.selectionStart ?? pattern.length;
    const to = input?.selectionEnd ?? from;
    const piece = `{${token}}`;
    change({ pattern: `${pattern.slice(0, from)}${piece}${pattern.slice(to)}`.slice(0, LIMITS.pattern) });
    // The caret goes behind what was put in, once the field shows it.
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(from + piece.length, from + piece.length);
    });
  };
  return (
    <Group title={t("File names")}>
      <label className="stacked" htmlFor={id}>
        <span className="field-label">Pattern</span>
        <input ref={field} id={id} type="text" dir="ltr" spellCheck={false} autoComplete="off" maxLength={LIMITS.pattern} value={pattern} onChange={(event) => change({ pattern: event.target.value }, "pattern")} />
      </label>
      <div className="chips chips-small" role="group" aria-label={t("Put into the pattern")}>
        {TOKENS.map((token) => (
          <button key={token} type="button" onClick={() => insert(token)}>
            {TOKEN_LABELS[token]}
          </button>
        ))}
      </div>
      {unknown.length ? <p className="hint hint-bad">{t("{token} means nothing here, so it stays as it is.", { token: `{${unknown[0]}}` })}</p> : null}
      {example ? (
        <p className="name-example">
          <span>For example</span>
          <b data-user-content="">{example}</b>
        </p>
      ) : null}
    </Group>
  );
}

function Behaviour({ dock }: { dock: Dock }) {
  const { settings, replace, lost } = dock;
  const lang = useLocale();
  const saved = useStored(tally);
  const set = (patch: Partial<AllSettings>) => replace((now) => ({ ...now, ...patch }));
  return (
    <Group title={t("Behaviour")}>
      <Switch label={t("Live update")} help={t("Re-compress automatically when a setting changes.")} checked={settings.live} onChange={(live) => set({ live })} />
      <Switch
        label={t("Keep the batch for next time")}
        help={
          !settings.keep || !lost
            ? t("Only in this browser, up to 250 MB.")
            : lost === "size"
              ? t("This batch is over 250 MB, so it will not be kept.")
              : t("This browser does not let the page keep anything.")
        }
        checked={settings.keep}
        onChange={(keep) => set({ keep })}
      />
      {saved.images ? (
        <div className="counter">
          <p>
            <b className="nums">{formatBytes(Math.max(0, saved.before - saved.after), lang)}</b> <span className="nums">{tallyText(saved, lang)}</span>
          </p>
          <button
            type="button"
            className="text-btn"
            onClick={() => {
              tally.set(EMPTY_TALLY);
              toast.info("The counter is at zero", { id: "counter", action: { label: "Undo", onClick: () => tally.set(joinTallies(saved, tally.get())) } });
            }}
          >
            Set the counter to zero
          </button>
        </div>
      ) : null}
      {/* Whoever wants nothing kept should not find that switched on again. */}
      <button type="button" className="btn" onClick={() => replace((now) => ({ ...DEFAULT_SETTINGS, keep: now.keep }))}>
        Reset all settings
      </button>
    </Group>
  );
}

/** The settings that hold for the whole batch. */
export function Settings({ dock, example }: { dock: Dock; example: string | null }) {
  const { store, settings, change } = dock;
  const writes = useSyncExternalStore(store.subscribe, () => store.writes);
  // A saved choice this browser cannot write shows as what will really be made.
  const shown: FormatChoice = settings.format === "original" || settings.format === "best" || !writes ? settings.format : supportedFormat(settings.format, writes);
  const formats: { value: FormatChoice; label: string }[] = [
    { value: "original", label: t("Original") },
    { value: "best", label: t("Best for each image") },
    { value: "jpeg", label: "JPEG" },
    { value: "png", label: "PNG" },
    ...(writes?.webp === false ? [] : [{ value: "webp" as const, label: "WebP" }]),
    ...(writes?.avif ? [{ value: "avif" as const, label: "AVIF" }] : []),
  ];
  const part = { settings, change };
  return (
    <>
      <Recipes dock={dock} />
      <Weight {...part} mayWritePng={shown === "png" || shown === "original" || shown === "best"} />
      <Group title={t("Format")}>
        <Choice label={t("Output format")} hideLabel lead value={shown} options={formats} onChange={(format) => change({ format })} />
        {shown === "original" ? <p className="hint">Each image keeps its format. BMP, SVG and still GIF files become PNG, and an animation stays as it is.</p> : null}
        {shown === "best" ? <p className="hint">{settings.mode === "target" ? "Every image is tried in each format. The one that looks best at this size is kept." : "Every image is tried in each format, and the lightest file is kept."}</p> : null}
        {writes && !writes.avif ? <p className="hint">{writes.webp ? "This browser cannot write AVIF, so it is not offered." : "This browser cannot write AVIF or WebP, so they are not offered."}</p> : null}
      </Group>
      <Dimensions {...part} />
      <Widths {...part} modern={shown !== "jpeg" && shown !== "png"} />
      {shown === "jpeg" || shown === "original" ? <Background {...part} /> : null}
      <Names {...part} example={example} />
      <Behaviour dock={dock} />
    </>
  );
}
