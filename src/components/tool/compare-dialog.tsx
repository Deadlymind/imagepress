"use client";

import { useState } from "react";
import { ChevronsLeftRight, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { colourCount, formatBytes, formatPercent, percentSaved } from "@/lib/format";
import { FORMAT_LABEL } from "@/lib/image/formats";
import { displayName } from "@/lib/image/samples";
import type { BatchItem } from "@/lib/image/types";

interface CompareDialogProps {
  item: BatchItem | null;
  /** Object URL of the original file, created by the caller when the dialog opens. */
  originalUrl: string | null;
  outputName: string | null;
  onClose: () => void;
  onDownload: (id: string) => void;
}

export function CompareDialog({ item, originalUrl, outputName, onClose, onDownload }: CompareDialogProps) {
  const lang = useLocale();
  const output = item?.output;
  const open = Boolean(item && output && item.url && originalUrl);
  const saved = item && output ? percentSaved(item.file.size, output.blob.size) : 0;
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="flex max-h-[94dvh] w-[calc(100vw-1.5rem)] max-w-5xl flex-col gap-4 overflow-y-auto sm:max-w-5xl">
        {item && output && item.url && originalUrl && (
          <>
            <DialogHeader>
              <DialogTitle translate="no" className="truncate pr-8 font-heading"><bdi dir="ltr">{outputName ?? displayName(item.file)}</bdi></DialogTitle>
              <DialogDescription>
                Drag the slider or use the arrow keys to compare the original and compressed images.
              </DialogDescription>
            </DialogHeader>
            <CompareSlider
              key={item.url}
              beforeUrl={originalUrl}
              afterUrl={item.url}
              aspect={output.width / output.height}
              beforeLabel={t("Original · {size}", { size: formatBytes(item.file.size, lang) })}
              afterLabel={t("Compressed · {size}", { size: formatBytes(output.blob.size, lang) })}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <dl className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <div>
                  <dt className="text-xs text-muted-foreground">Original</dt>
                  <dd translate="no" className="tabular">
                    <bdi dir="ltr">{FORMAT_LABEL[item.sourceFormat]} · {output.srcWidth}×{output.srcHeight}</bdi> · <bdi>{formatBytes(item.file.size, lang)}</bdi>
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">Compressed</dt>
                  <dd translate="no" className="tabular">
                    <bdi dir="ltr">{FORMAT_LABEL[output.format]} · {output.width}×{output.height}</bdi> · <bdi>{formatBytes(output.blob.size, lang)}</bdi>
                    {output.quality !== null && <> · {t("quality {quality}", { quality: output.quality })}</>}
                    {output.colors !== null && <> · {colourCount(output.colors)}</>}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-muted-foreground">{saved >= 0 ? "Saved" : "Larger by"}</dt>
                  <dd translate="no" className="font-semibold tabular">{formatPercent(Math.abs(saved), lang)}</dd>
                </div>
              </dl>
              <Button className="bg-brand text-brand-foreground hover:bg-brand/90" onClick={() => onDownload(item.id)}>
                <Download /> Download
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

interface CompareSliderProps {
  beforeUrl: string;
  afterUrl: string;
  /** Width divided by height of the compressed image. */
  aspect: number;
  beforeLabel: string;
  afterLabel: string;
}

/**
 * Before/after wipe. A transparent native range input covers the picture, which gives pointer
 * dragging, touch and keyboard control without custom event handling.
 */
export function CompareSlider({ beforeUrl, afterUrl, aspect, beforeLabel, afterLabel }: CompareSliderProps) {
  const lang = useLocale();
  const [position, setPosition] = useState(50);
  const safeAspect = Number.isFinite(aspect) && aspect > 0 ? aspect : 1.5;
  return (
    <div
      className="bg-checker relative mx-auto w-full overflow-hidden rounded-xl border select-none"
      style={{ aspectRatio: String(safeAspect), maxWidth: `calc(62dvh * ${safeAspect})` }}
    >
      {/* eslint-disable @next/next/no-img-element -- local blob previews */}
      <img src={afterUrl} alt="Compressed image" className="absolute inset-0 size-full object-contain" draggable={false} />
      <img
        src={beforeUrl}
        alt="Original image"
        className="absolute inset-0 size-full object-contain"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
        draggable={false}
      />
      {/* eslint-enable @next/next/no-img-element */}
      <span translate="no" className="pointer-events-none absolute top-2 left-2 max-w-[46%] rounded-md bg-black/65 px-2 py-1 text-xs font-medium wrap-anywhere text-white">
        {beforeLabel}
      </span>
      <span translate="no" className="pointer-events-none absolute top-2 right-2 max-w-[46%] rounded-md bg-brand px-2 py-1 text-xs font-medium wrap-anywhere text-brand-foreground">
        {afterLabel}
      </span>
      <input
        type="range"
        dir="ltr"
        min={0}
        max={100}
        step={0.5}
        value={position}
        onChange={(e) => setPosition(Number(e.target.value))}
        translate="no"
        aria-label={t("Comparison position")}
        aria-valuetext={t("{original}% original, {compressed}% compressed", {
          original: position.toLocaleString(lang), compressed: (100 - position).toLocaleString(lang),
        })}
        className="peer absolute inset-0 z-10 size-full cursor-ew-resize opacity-0"
      />
      <div
        className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_0_1px_rgb(0_0_0/0.25)] peer-focus-visible:[&>span]:ring-4 peer-focus-visible:[&>span]:ring-brand/60"
        style={{ left: `${position}%` }}
        aria-hidden="true"
      >
        <span className="absolute top-1/2 left-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white text-neutral-900 shadow-md">
          <ChevronsLeftRight className="size-4" />
        </span>
      </div>
    </div>
  );
}
