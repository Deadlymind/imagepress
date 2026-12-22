"use client";

import { useId, useState } from "react";
import { Crop, Globe, Mail, RotateCcw, Share2, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { rtl, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { formatPercent, formatSize } from "@/lib/format";
import { supportedFormat } from "@/lib/image/formats";
import { cleanNamePart, displayNaming, outputName } from "@/lib/image/naming";
import { colorsForQuality } from "@/lib/image/pipeline";
import { DEFAULT_SETTINGS, LIMITS, PRESETS, applyPreset } from "@/lib/image/settings";
import type {
  CompressionMode,
  EncoderSupport,
  FitMode,
  FormatChoice,
  NamingMode,
  PresetId,
  ResizeMode,
  ResizeSettings,
  Settings,
} from "@/lib/image/types";
import { cn } from "@/lib/utils";
import type { SettingsUpdater } from "./use-settings";

const PRESET_ICONS: Record<PresetId, LucideIcon> = { web: Globe, email: Mail, social: Share2, thumbnail: Crop };

const TARGET_CHIPS = [100, 250, 500, 1000];

const FIT_HELP: Record<FitMode, string> = {
  cover: "Fills the whole size and crops what does not fit.",
  contain: "Fits the whole image inside and pads the rest.",
  stretch: "Forces the exact size, ignoring the aspect ratio.",
};

/** A group of mutually exclusive buttons, exposed to assistive tech as a radio group. */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("grid auto-cols-fr grid-flow-col gap-1 rounded-lg bg-muted p-1", className)}
      onKeyDown={(e) => {
        const right = rtl() ? -1 : 1;
        const step = e.key === "ArrowRight" ? right : e.key === "ArrowLeft" ? -right : e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        if (!step) return;
        e.preventDefault();
        const index = options.findIndex((o) => o.value === value);
        const next = options[(index + step + options.length) % options.length];
        onChange(next.value);
        const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>("button");
        buttons[(index + step + options.length) % options.length]?.focus();
      }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={cn(
              "min-w-0 rounded-md px-1 py-1.5 text-[13px] font-medium wrap-anywhere transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              selected ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

// Arabic, Persian, Devanagari and Bengali keyboards can enter native decimal digits.
const nativeDigits = "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹०१२३४५६७८९০১২৩৪৫৬৭৮৯";

/** Number input that lets the user type freely and commits valid values as they go. */
function NumberField({
  id,
  value,
  min,
  max,
  onCommit,
  allowEmpty = false,
  placeholder,
  suffix,
  "aria-label": ariaLabel,
}: {
  id?: string;
  value: number | null;
  min: number;
  max: number;
  onCommit: (value: number | null) => void;
  allowEmpty?: boolean;
  placeholder?: string;
  suffix?: string;
  "aria-label"?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <div className="relative" dir="ltr">
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        aria-label={ariaLabel}
        placeholder={placeholder}
        value={draft ?? (value === null ? "" : String(value))}
        className={cn("tabular", suffix && "pr-9")}
        onChange={(e) => {
          const text = e.target.value
            .replace(/[٠-٩۰-۹०-९০-৯]/g, (digit) => String(nativeDigits.indexOf(digit) % 10))
            .replace(/[^0-9]/g, "").slice(0, 6);
          setDraft(text);
          if (text === "") {
            if (allowEmpty) onCommit(null);
            return;
          }
          const parsed = Number(text);
          if (parsed >= min && parsed <= max) onCommit(parsed);
        }}
        onBlur={() => {
          if (draft !== null && draft !== "") onCommit(Math.min(max, Math.max(min, Number(draft))));
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
      {suffix && (
        <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-muted-foreground">{suffix}</span>
      )}
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t px-4 py-4 first:border-t-0">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[13px] font-semibold tracking-wide text-foreground uppercase">{title}</h3>
        {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

interface SettingsPanelProps {
  settings: Settings;
  onChange: SettingsUpdater;
  support: EncoderSupport | null;
  className?: string;
}

export function SettingsPanel({ settings, onChange, support, className }: SettingsPanelProps) {
  const lang = useLocale();
  const direction = rtl() ? "rtl" : "ltr";
  const naming = displayNaming(settings.naming, lang);
  const previewName = t("photo.png");
  const uid = useId();
  const id = (name: string) => `${uid}-${name}`;

  /** Any manual change to an encode setting leaves the preset. */
  const patch = (changes: Partial<Settings>) => onChange((prev) => ({ ...prev, ...changes, preset: "custom" }));
  const patchResize = (changes: Partial<ResizeSettings>) =>
    onChange((prev) => ({ ...prev, resize: { ...prev.resize, ...changes }, preset: "custom" }));

  const formats: { value: FormatChoice; label: string }[] = [
    { value: "original", label: "Original" },
    { value: "jpeg", label: "JPEG" },
    { value: "png", label: "PNG" },
    ...(!support || support.webp ? [{ value: "webp" as const, label: "WebP" }] : []),
    ...(support?.avif ? [{ value: "avif" as const, label: "AVIF" }] : []),
  ];
  // A saved choice this browser cannot encode shows as what will actually be produced.
  const shownFormat: FormatChoice =
    settings.format === "original" || !support ? settings.format : supportedFormat(settings.format, support);
  const mayWritePng = shownFormat === "png" || shownFormat === "original";
  const mayWriteJpeg = shownFormat === "jpeg" || shownFormat === "original";
  const { resize } = settings;
  const scale = Math.min(resize.percent, resize.upscale ? 400 : 100);
  const previewFormat = shownFormat === "original" ? "png" : shownFormat;
  const dim = LIMITS.dimension;

  return (
    <div className={cn("rounded-2xl border bg-card", className)}>
      <Section title="Presets">
        <div className="grid grid-cols-2 gap-2">
          {PRESETS.map((preset) => {
            const Icon = PRESET_ICONS[preset.id];
            const active = settings.preset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange((prev) => applyPreset(prev, preset.id))}
                className={cn(
                  "min-w-0 rounded-xl border p-2.5 text-start wrap-anywhere transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  active ? "border-brand bg-brand-soft/70" : "hover:border-brand/40 hover:bg-muted/60",
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-medium">
                  <Icon className={cn("size-3.5", active ? "text-brand" : "text-muted-foreground")} aria-hidden="true" />
                  {preset.label}
                </span>
                <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">{preset.summary}</span>
              </button>
            );
          })}
        </div>
      </Section>

      <Section title="Format">
        <Segmented label="Output format" value={shownFormat} options={formats} onChange={(format) => patch({ format })} />
        {shownFormat === "original" && (
          <p className="text-xs text-muted-foreground">Keep the original format when possible. GIF, BMP and SVG files are saved as PNG.</p>
        )}
        {support && !support.avif && (
          <p translate="no" className="text-xs text-muted-foreground">
            {support.webp
              ? t("This browser cannot write AVIF, so it is not offered.")
              : t("This browser cannot write AVIF or WebP, so they are not offered.")}
          </p>
        )}
      </Section>

      <Section title="Compression">
        <Segmented<CompressionMode>
          label="Compression mode"
          value={settings.mode}
          options={[
            { value: "quality", label: "Quality" },
            { value: "target", label: "Target size" },
          ]}
          onChange={(mode) => patch({ mode })}
        />
        {settings.mode === "quality" ? (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label htmlFor={id("quality")}>Quality</Label>
              <span className="font-mono text-sm tabular">{settings.quality}</span>
            </div>
            <Slider
              id={id("quality")}
              aria-label="Quality"
              min={LIMITS.quality.min}
              max={LIMITS.quality.max}
              step={1}
              value={[settings.quality]}
              onValueChange={([quality]) => patch({ quality })}
              className="[&_[data-slot=slider-range]]:bg-brand [&_[data-slot=slider-thumb]]:size-4 [&_[data-slot=slider-track]]:h-1.5"
            />
            <div dir="ltr" className="flex justify-between gap-2 text-[11px] text-muted-foreground">
              <span dir="auto">Smaller file</span>
              <span dir="auto">Better picture</span>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor={id("target")}>Keep each file under</Label>
              <NumberField
                id={id("target")}
                value={settings.targetKB}
                min={LIMITS.targetKB.min}
                max={LIMITS.targetKB.max}
                suffix={t("KB")}
                onCommit={(targetKB) => targetKB !== null && patch({ targetKB })}
              />
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Common target sizes">
              {TARGET_CHIPS.map((kb) => (
                <button
                  key={kb}
                  type="button"
                  aria-pressed={settings.targetKB === kb}
                  onClick={() => patch({ targetKB: kb })}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    settings.targetKB === kb ? "border-brand bg-brand-soft text-brand" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <bdi translate="no">{kb >= 1000 ? formatSize(kb / 1000, "MB", 0, lang) : formatSize(kb, "KB", 0, lang)}</bdi>
                </button>
              ))}
            </div>
            <div className="flex items-start gap-2">
              <Checkbox
                id={id("target-resize")}
                checked={settings.targetAllowResize}
                onCheckedChange={(checked) => patch({ targetAllowResize: checked === true })}
                className="mt-0.5"
              />
              <Label htmlFor={id("target-resize")} className="text-[13px] leading-snug font-normal">
                Shrink the dimensions when quality alone is not enough
              </Label>
            </div>
            <p className="text-xs text-muted-foreground">ImagePress searches for the highest quality that fits under the target.</p>
          </div>
        )}
        {mayWritePng && (
          <div className="flex items-start justify-between gap-3 rounded-lg bg-muted/60 p-2.5">
            <div>
              <Label htmlFor={id("png-colors")} className="text-[13px]">
                Reduce PNG colours
              </Label>
              <p translate="no" className="mt-0.5 text-xs text-muted-foreground">
                {t(settings.pngReduceColors
                  ? settings.mode === "quality"
                    ? settings.quality >= 100
                      ? "Quality 100 keeps PNG lossless."
                      : `Up to ${colorsForQuality(settings.quality)} colours at this quality. Much smaller files.`
                    : "Uses as many colours as fit under the target."
                  : "PNG stays lossless, so savings are modest.")}
              </p>
            </div>
            <Switch id={id("png-colors")} checked={settings.pngReduceColors} onCheckedChange={(pngReduceColors) => patch({ pngReduceColors })} />
          </div>
        )}
      </Section>

      <Section title="Resize">
        <Select dir={direction} value={resize.mode} onValueChange={(mode) => patchResize({ mode: mode as ResizeMode })}>
          <SelectTrigger className="w-full min-w-0 whitespace-normal text-start data-[size=default]:h-auto" aria-label="Resize mode">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">Keep original size</SelectItem>
            <SelectItem value="max">Limit width and height</SelectItem>
            <SelectItem value="percent">Scale by percentage</SelectItem>
            <SelectItem value="exact">Exact size</SelectItem>
          </SelectContent>
        </Select>

        {resize.mode === "max" && (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor={id("max-w")}>Max width</Label>
              <NumberField
                id={id("max-w")}
                value={resize.maxWidth}
                min={dim.min}
                max={dim.max}
                allowEmpty
                placeholder="Any"
                suffix="px"
                onCommit={(maxWidth) => patchResize({ maxWidth })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={id("max-h")}>Max height</Label>
              <NumberField
                id={id("max-h")}
                value={resize.maxHeight}
                min={dim.min}
                max={dim.max}
                allowEmpty
                placeholder="Any"
                suffix="px"
                onCommit={(maxHeight) => patchResize({ maxHeight })}
              />
            </div>
            <p className="col-span-2 text-xs text-muted-foreground">The aspect ratio is kept. Leave a box empty for no limit.</p>
          </div>
        )}

        {resize.mode === "percent" && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <Label htmlFor={id("percent")}>Scale</Label>
              <span translate="no" className="font-mono text-sm tabular">{formatPercent(scale, lang)}</span>
            </div>
            <Slider
              id={id("percent")}
              aria-label="Scale percentage"
              aria-valuetext={formatPercent(scale, lang)}
              min={5}
              max={resize.upscale ? 400 : 100}
              step={5}
              value={[scale]}
              onValueChange={([percent]) => patchResize({ percent })}
              className="[&_[data-slot=slider-range]]:bg-brand [&_[data-slot=slider-thumb]]:size-4 [&_[data-slot=slider-track]]:h-1.5"
            />
          </div>
        )}

        {resize.mode === "exact" && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor={id("exact-w")}>Width</Label>
                <NumberField
                  id={id("exact-w")}
                  value={resize.width}
                  min={dim.min}
                  max={dim.max}
                  suffix="px"
                  onCommit={(width) => width !== null && patchResize({ width })}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={id("exact-h")}>Height</Label>
                <NumberField
                  id={id("exact-h")}
                  value={resize.height}
                  min={dim.min}
                  max={dim.max}
                  suffix="px"
                  onCommit={(height) => height !== null && patchResize({ height })}
                />
              </div>
            </div>
            <Segmented<FitMode>
              label="Fit mode"
              value={resize.fit}
              options={[
                { value: "cover", label: "Cover" },
                { value: "contain", label: "Contain" },
                { value: "stretch", label: "Stretch" },
              ]}
              onChange={(fit) => patchResize({ fit })}
            />
            <p className="text-xs text-muted-foreground">{FIT_HELP[resize.fit]}</p>
          </div>
        )}

        {resize.mode !== "none" && (
          <div className="flex items-start justify-between gap-3">
            <div>
              <Label htmlFor={id("upscale")} className="text-[13px]">
                Allow upscaling
              </Label>
              <p className="mt-0.5 text-xs text-muted-foreground">Off: small images are never enlarged.</p>
            </div>
            <Switch id={id("upscale")} checked={resize.upscale} onCheckedChange={(upscale) => patchResize({ upscale })} />
          </div>
        )}
      </Section>

      <Section title="Background" hint={mayWriteJpeg ? "For JPEG output" : "Only used for JPEG"}>
        <div className={cn("flex items-center gap-2", !mayWriteJpeg && "opacity-60")}>
          <input
            type="color"
            aria-label="Background colour picker"
            value={settings.background}
            onChange={(e) => patch({ background: e.target.value })}
            className="size-9 shrink-0 cursor-pointer rounded-md border bg-transparent p-0.5"
          />
          <HexField value={settings.background} onCommit={(background) => patch({ background })} />
          <div className="flex gap-1">
            {["#ffffff", "#000000"].map((color) => (
              <button
                key={color}
                type="button"
                aria-label={color === "#ffffff" ? "White background" : "Black background"}
                onClick={() => patch({ background: color })}
                className="size-7 rounded-md border focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                style={{ backgroundColor: color }}
              />
            ))}
          </div>
        </div>
        <p className="text-xs text-muted-foreground">JPEG has no transparency, so see-through areas are filled with this colour.</p>
      </Section>

      <Section title="File names">
        <div className="grid grid-cols-2 gap-2">
          <Select
            dir={direction}
            value={settings.naming.mode}
            onValueChange={(mode) => onChange((prev) => ({ ...prev, naming: { ...displayNaming(prev.naming, lang), mode: mode as NamingMode } }))}
          >
            <SelectTrigger className="w-full min-w-0 whitespace-normal text-start data-[size=default]:h-auto" aria-label="Naming pattern">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="suffix">Suffix</SelectItem>
              <SelectItem value="prefix">Prefix</SelectItem>
              <SelectItem value="none">Keep name</SelectItem>
            </SelectContent>
          </Select>
          <Input
            aria-label="Text to add to file names"
            dir="auto"
            value={naming.text}
            disabled={settings.naming.mode === "none"}
            maxLength={LIMITS.namingText}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => {
              const text = cleanNamePart(e.target.value);
              onChange((prev) => ({ ...prev, naming: { ...prev.naming, text } }));
            }}
          />
        </div>
        <p translate="no" dir="ltr" className="font-mono text-xs wrap-anywhere text-muted-foreground">
          <bdi dir="ltr">{previewName}</bdi> → <bdi dir="ltr">{outputName(previewName, previewFormat, naming)}</bdi>
        </p>
      </Section>

      <Section title="Behaviour">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Label htmlFor={id("live")} className="text-[13px]">
              Live update
            </Label>
            <p className="mt-0.5 text-xs text-muted-foreground">Re-compress automatically when a setting changes.</p>
          </div>
          <Switch id={id("live")} checked={settings.live} onCheckedChange={(live) => onChange((prev) => ({ ...prev, live }))} />
        </div>
        <Button variant="outline" size="sm" className="h-auto min-h-7 w-full py-1 whitespace-normal" onClick={() => onChange(DEFAULT_SETTINGS)}>
          <RotateCcw /> Reset all settings
        </Button>
      </Section>
    </div>
  );
}

function HexField({ value, onCommit }: { value: string; onCommit: (value: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      aria-label="Background colour as hex"
      dir="ltr"
      value={draft ?? value}
      maxLength={7}
      spellCheck={false}
      autoComplete="off"
      className="font-mono uppercase"
      onChange={(e) => {
        const text = e.target.value.trim();
        setDraft(text);
        const hex = text.startsWith("#") ? text : `#${text}`;
        if (/^#[0-9a-f]{6}$/i.test(hex)) onCommit(hex.toLowerCase());
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
