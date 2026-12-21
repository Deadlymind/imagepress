"use client";

import { memo } from "react";
import { AlertTriangle, Ban, Download, ImageIcon, Loader2, RotateCw, SplitSquareHorizontal, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { rtl, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { colourCount, formatBytes, formatPercent, imageError, percentSaved } from "@/lib/format";
import { FORMAT_LABEL } from "@/lib/image/formats";
import { displayName, sampleDescription } from "@/lib/image/samples";
import type { BatchItem } from "@/lib/image/types";
import { cn } from "@/lib/utils";

export interface RowActions {
  onCompare: (id: string) => void;
  onDownload: (id: string) => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
  onRemove: (id: string) => void;
}

function Tag({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "warn" | "brand" }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center rounded-full px-1.5 py-0.5 text-[11px] leading-snug font-medium wrap-anywhere",
        tone === "muted" && "bg-muted text-muted-foreground",
        tone === "warn" && "bg-amber-500/15 text-amber-700 dark:text-amber-300",
        tone === "brand" && "bg-brand-soft text-brand",
      )}
    >
      {children}
    </span>
  );
}

function IconAction({
  label,
  onClick,
  disabled,
  children,
  className,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button translate="no" variant="ghost" size="icon" aria-label={label} onClick={onClick} disabled={disabled} className={className}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent translate="no" className="max-w-[min(24rem,90vw)] wrap-anywhere">{label}</TooltipContent>
    </Tooltip>
  );
}

interface RowProps extends RowActions {
  item: BatchItem;
  outputName: string | null;
  outdated: boolean;
}

const ResultRow = memo(function ResultRow({ item, outputName, outdated, onCompare, onDownload, onCancel, onRetry, onRemove }: RowProps) {
  const lang = useLocale();
  const { output, status } = item;
  const originalName = displayName(item.file);
  // Isolate a mixed-direction filename inside RTL labels without changing the downloaded name.
  const labelName = (name: string) => rtl() ? `\u2068${name}\u2069` : name;
  const working = status === "queued" || status === "processing";
  const saved = output ? percentSaved(item.file.size, output.blob.size) : 0;
  const resized = output && (output.width !== output.srcWidth || output.height !== output.srcHeight);

  return (
    <li className="relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 px-3 py-3 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto] sm:px-4">
      <div className="bg-checker flex size-14 items-center justify-center overflow-hidden rounded-lg border">
        {item.thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- local blob preview, nothing for next/image to optimise
          <img translate="no" src={item.thumbUrl} alt={sampleDescription(item.file)} className={cn("size-full object-cover", working && "opacity-50")} />
        ) : status === "error" || status === "cancelled" ? (
          <ImageIcon className="size-5 text-muted-foreground/60" aria-hidden="true" />
        ) : (
          <Loader2 className="size-5 animate-spin text-muted-foreground/70" aria-hidden="true" />
        )}
      </div>

      <div className="col-span-2 min-w-0 space-y-1 sm:col-span-1">
        <p translate="no" className="truncate text-sm font-medium" title={originalName}>
          <bdi dir="ltr">{output && outputName ? outputName : originalName}</bdi>
        </p>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          {output ? (
            <>
              <span dir="ltr" className="tabular">
                {FORMAT_LABEL[item.sourceFormat]} {output.srcWidth}×{output.srcHeight}
                {" → "}
                <span className="text-foreground">
                  {FORMAT_LABEL[output.format]}
                  {resized ? ` ${output.width}×${output.height}` : ""}
                </span>
              </span>
              {output.quality !== null && <Tag><span translate="no">{t("Q{quality}", { quality: output.quality })}</span></Tag>}
              {output.colors !== null && <Tag><span translate="no">{colourCount(output.colors)}</span></Tag>}
              {output.keptOriginal && <Tag>Already optimised</Tag>}
              {output.targetMet === false && <Tag tone="warn">Over target</Tag>}
              {outdated && !working && <Tag tone="warn">Old settings</Tag>}
            </>
          ) : (
            <span dir="ltr" translate="no">
              {FORMAT_LABEL[item.sourceFormat]} · <bdi>{formatBytes(item.file.size, lang)}</bdi>
            </span>
          )}
          {status === "queued" && <span>Waiting…</span>}
          {status === "processing" && (
            <span translate="no">{t("Compressing… {percent}%", { percent: Math.round(item.progress * 100) })}</span>
          )}
          {status === "cancelled" && <Tag>Cancelled</Tag>}
        </div>
        {status === "error" && (
          <p translate="no" className="flex items-start gap-1.5 text-xs text-destructive" role="alert">
            <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
            {imageError(item.error)}
          </p>
        )}
      </div>

      <div translate="no" className="col-start-2 flex flex-wrap items-center gap-x-3 gap-y-1 sm:col-start-3 sm:justify-end">
        {output && (
          <>
            <div className="text-end text-xs leading-tight tabular">
              <div className="text-muted-foreground line-through decoration-muted-foreground/40">{formatBytes(item.file.size, lang)}</div>
              <div className="text-sm font-semibold text-foreground">{formatBytes(output.blob.size, lang)}</div>
            </div>
            <span
              className={cn(
                "min-w-14 rounded-md px-1.5 py-1 text-center font-mono text-xs font-semibold tabular",
                saved > 0 && "bg-emerald-500/12 text-emerald-700 dark:text-emerald-300",
                saved === 0 && "bg-muted text-muted-foreground",
                saved < 0 && "bg-amber-500/15 text-amber-700 dark:text-amber-300",
              )}
              dir="ltr"
              aria-label={saved >= 0 ? t("{percent} percent smaller", { percent: saved }) : t("{percent} percent larger", { percent: -saved })}
            >
              {saved > 0 ? "−" : saved < 0 ? "+" : ""}{formatPercent(Math.abs(saved), lang)}
            </span>
          </>
        )}
      </div>

      <div className="col-start-3 flex items-center justify-end gap-0.5 sm:col-start-4">
        {working ? (
          <Button variant="ghost" size="sm" onClick={() => onCancel(item.id)}>
            <Ban /> Cancel
          </Button>
        ) : (
          <>
            {(status === "error" || status === "cancelled" || outdated) && (
              <IconAction label={status === "error" ? t("Try again") : t("Compress with current settings")} onClick={() => onRetry(item.id)}>
                <RotateCw />
              </IconAction>
            )}
            {output && (
              <>
                <IconAction label={t("Compare before and after")} onClick={() => onCompare(item.id)}>
                  <SplitSquareHorizontal />
                </IconAction>
                <IconAction label={t("Download {name}", { name: labelName(outputName ?? originalName) })} onClick={() => onDownload(item.id)} className="text-brand hover:text-brand">
                  <Download />
                </IconAction>
              </>
            )}
          </>
        )}
        <IconAction label={t("Remove {name}", { name: labelName(originalName) })} onClick={() => onRemove(item.id)}>
          {working ? <X /> : <Trash2 />}
        </IconAction>
      </div>

      {working && (
        <Progress
          value={status === "processing" ? item.progress * 100 : 0}
          translate="no"
          aria-label={t("Progress for {name}", { name: labelName(originalName) })}
          getValueLabel={(value) => formatPercent(Math.round(value), lang)}
          className="absolute inset-x-0 bottom-0 h-0.5 rounded-none [&_[data-slot=progress-indicator]]:bg-brand"
        />
      )}
    </li>
  );
});

interface ResultListProps extends RowActions {
  items: BatchItem[];
  names: Map<string, string>;
  currentKey: string;
}

export function ResultList({ items, names, currentKey, ...actions }: ResultListProps) {
  return (
    <ul className="divide-y overflow-hidden rounded-2xl border bg-card" aria-label="Images">
      {items.map((item) => (
        <ResultRow
          key={item.id}
          item={item}
          outputName={names.get(item.id) ?? null}
          outdated={item.output !== undefined && item.settingsKey !== currentKey}
          {...actions}
        />
      ))}
    </ul>
  );
}
