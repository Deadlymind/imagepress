"use client";

import { useRef, useState } from "react";
import { ClipboardPaste, FolderOpen, ImagePlus, Images } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/use-locale";
import { ACCEPT_ATTR } from "@/lib/image/formats";
import { cn } from "@/lib/utils";

interface DropzoneProps {
  onFiles: (files: File[]) => void;
  /** Loads the bundled sample images. Omit to hide the button. */
  onSamples?: () => void;
  /** Reads images from the clipboard. Omit to hide the button. */
  onPaste?: () => void;
  /** Smaller layout used once the batch has images. */
  compact?: boolean;
  className?: string;
}

/** The files carried by a drop or paste. */
export function filesFromDataTransfer(data: DataTransfer | null): File[] {
  if (!data) return [];
  return Array.from(data.files);
}

export function Dropzone({ onFiles, onSamples, onPaste, compact = false, className }: DropzoneProps) {
  const lang = useLocale();
  const inputRef = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const open = () => inputRef.current?.click();

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(false);
      }}
      onDrop={(e) => {
        // Marks the drop as handled; the page-wide drop listener in the workspace checks this.
        e.preventDefault();
        setOver(false);
        const files = filesFromDataTransfer(e.dataTransfer);
        if (files.length > 0) onFiles(files);
      }}
      className={cn(
        "relative rounded-2xl border-2 border-dashed bg-card text-center transition-colors",
        over ? "border-brand bg-brand-soft/60" : "border-border hover:border-brand/50",
        compact ? "px-4 py-4" : "px-6 py-10 sm:py-14",
        className,
      )}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTR}
        multiple
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length > 0) onFiles(files);
        }}
      />
      {compact ? (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 sm:justify-between">
          <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
            <ImagePlus className="size-4 shrink-0 text-brand" aria-hidden="true" />
            <span className="wrap-anywhere">Drop more images here, or paste with</span>
            <span dir="ltr" className="inline-flex shrink-0 gap-1">
              <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px]">{lang === "de" ? "Strg" : "Ctrl"}</kbd>
              <kbd className="rounded border bg-muted px-1.5 py-0.5 font-mono text-[11px]">V</kbd>
            </span>
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onPaste && (
              <Button variant="ghost" size="sm" onClick={onPaste}>
                <ClipboardPaste /> Paste
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={open}>
              <FolderOpen /> Add images
            </Button>
          </div>
        </div>
      ) : (
        <div className="mx-auto flex max-w-md flex-col items-center gap-4">
          <span
            className={cn(
              "flex size-14 items-center justify-center rounded-2xl bg-brand-soft text-brand transition-transform",
              over && "scale-110",
            )}
          >
            <Images className="size-7" aria-hidden="true" />
          </span>
          <div className="space-y-1.5">
            <p className="font-heading text-xl font-semibold tracking-tight">{over ? "Drop to add them" : "Drop images here"}</p>
            <p className="text-sm text-muted-foreground">
              JPEG, PNG, WebP, AVIF, GIF, BMP or SVG. Add as many as you like, or paste from the clipboard.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button size="lg" className="h-auto min-h-10 max-w-full bg-brand px-4 py-1 whitespace-normal text-brand-foreground hover:bg-brand/90" onClick={open}>
              <FolderOpen /> Choose images
            </Button>
            {onPaste && (
              <Button size="lg" variant="outline" className="h-10 px-4" onClick={onPaste}>
                <ClipboardPaste /> Paste
              </Button>
            )}
          </div>
          {onSamples && (
            <button
              type="button"
              onClick={onSamples}
              className="rounded text-sm font-medium text-brand underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              No images handy? Try the three samples
            </button>
          )}
        </div>
      )}
    </div>
  );
}
