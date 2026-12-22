"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Ban, Download, FileArchive, ImageDown, Loader2, RefreshCw, ShieldCheck, SlidersHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { formatBytes, percentSaved } from "@/lib/format";
import { buildZip, downloadBlob } from "@/lib/image/download";
import { displayNaming, outputName, uniqueNames } from "@/lib/image/naming";
import { displayName, loadSamples, pastedImage } from "@/lib/image/samples";
import { detectEncoderSupport } from "@/lib/image/support";
import type { EncoderSupport } from "@/lib/image/types";
import { takePendingFiles } from "@/lib/pending-files";
import { CompareDialog } from "./compare-dialog";
import { Dropzone } from "./dropzone";
import { ResultList } from "./result-list";
import { SettingsPanel } from "./settings-panel";
import { useBatch } from "./use-batch";
import { useSettings } from "./use-settings";

// Sonner renders outside Workspace. Its messages subscribe independently so
// a locale loaded just after a paste or drop also updates the active toast.
function BatchNotice({ kind, count }: { kind: "unsupported" | "tooLarge" | "zip"; count: number }) {
  useLocale();
  const message = kind === "unsupported"
    ? plural(count, "{count} file skipped: not a supported image", "{count} files skipped: not a supported image")
    : kind === "tooLarge"
      ? plural(count, "{count} file skipped: larger than 100 MB", "{count} files skipped: larger than 100 MB")
      : plural(count, "ZIP with {count} image is ready", "ZIP with {count} images is ready");
  return <span translate="no">{message}</span>;
}

function ArchiveSize({ bytes }: { bytes: number }) {
  const lang = useLocale();
  return <bdi translate="no">{formatBytes(bytes, lang)}</bdi>;
}

function notifySkipped(kind: "unsupported" | "tooLarge", files: File[]) {
  if (!files.length) return;
  // Store only the names in the toast, never references to large rejected files.
  const names = files.slice(0, 3).map(displayName);
  toast.error(<BatchNotice kind={kind} count={files.length} />, {
    description: <span translate="no">{names.map((name, index) => (
      <span key={index}>{index > 0 && ", "}<bdi>{name}</bdi></span>
    ))}{files.length > names.length && "…"}</span>,
  });
}

function isEditable(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

export function Workspace() {
  const lang = useLocale();
  const [settings, setSettings] = useSettings();
  const { items, currentKey, addFiles, applySettings, retry, cancel, cancelAll, remove, clear } = useBatch(settings);
  const [support, setSupport] = useState<EncoderSupport | null>(null);
  const [dragging, setDragging] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [compare, setCompare] = useState<{ id: string; originalUrl: string } | null>(null);
  const searchParams = useSearchParams();
  const wantsSamples = searchParams.get("sample") !== null;

  useEffect(() => {
    let active = true;
    void detectEncoderSupport().then((result) => {
      if (active) setSupport(result);
    });
    return () => {
      active = false;
    };
  }, []);

  const add = useCallback(
    async (files: File[]) => {
      const result = await addFiles(files);
      const skipped = result.unsupported.length + result.tooLarge.length;
      notifySkipped("unsupported", result.unsupported);
      notifySkipped("tooLarge", result.tooLarge);
      if (result.duplicates > 0 && result.added === 0 && skipped === 0) {
        toast.info(result.duplicates === 1 ? "That image is already in the list." : "Those images are already in the list.");
      }
    },
    [addFiles],
  );

  const addSamples = useCallback(async () => {
    try {
      await add(await loadSamples());
    } catch {
      toast.error("The sample images could not be loaded.");
    }
  }, [add]);

  // Pick up files dropped on the landing page, or load the samples when asked to by the URL.
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const pending = takePendingFiles();
    if (pending.length > 0) void add(pending);
    else if (wantsSamples) void addSamples();
  }, [add, addSamples, wantsSamples]);

  // Drop anywhere on the page, and paste from the clipboard.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes("Files");
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth += 1;
      setDragging(true);
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onOver = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      // The dropzone handles drops that land on it and marks them with preventDefault.
      const handled = e.defaultPrevented;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (handled) return;
      const files = Array.from(e.dataTransfer?.files ?? []);
      if (files.length > 0) void add(files);
    };
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((file) => file.type.startsWith("image/"));
      if (files.length === 0) return;
      if (isEditable(e.target)) return;
      e.preventDefault();
      // Screenshots arrive as a generic "image.png"; give each paste its own name.
      void add(files.map((file) => (/^image\.\w+$/i.test(file.name) ? pastedImage(file) : file)));
    };
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("dragover", onOver);
    window.addEventListener("drop", onDrop);
    window.addEventListener("paste", onPaste);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("drop", onDrop);
      window.removeEventListener("paste", onPaste);
    };
  }, [add]);

  const pasteFromClipboard = useCallback(async () => {
    if (!navigator.clipboard?.read) {
      toast.info("Press Ctrl+V (⌘V on a Mac) to paste an image.");
      return;
    }
    try {
      const files: File[] = [];
      for (const entry of await navigator.clipboard.read()) {
        const type = entry.types.find((t) => t.startsWith("image/"));
        if (!type) continue;
        files.push(pastedImage(await entry.getType(type)));
      }
      if (files.length === 0) toast.info("There is no image on the clipboard.");
      else await add(files);
    } catch {
      toast.error("The browser blocked clipboard access. Press Ctrl+V (⌘V on a Mac) instead.");
    }
  }, [add]);

  /** Download names for every finished image, unique within the batch. */
  const names = useMemo(() => {
    const done = items.filter((item) => item.output);
    const naming = displayNaming(settings.naming, lang);
    const unique = uniqueNames(done.map((item) => outputName(displayName(item.file), item.output!.format, naming)));
    return new Map(done.map((item, index) => [item.id, unique[index]]));
  }, [items, settings.naming, lang]);

  const totals = useMemo(() => {
    let before = 0;
    let after = 0;
    let done = 0;
    let working = 0;
    let outdated = 0;
    for (const item of items) {
      if (item.status === "queued" || item.status === "processing") working += 1;
      // An image being redone still holds its old result; it is not done until the new one arrives.
      if (item.output && item.status !== "queued" && item.status !== "processing") {
        done += 1;
        before += item.file.size;
        after += item.output.blob.size;
        if (item.settingsKey !== currentKey && item.status === "done") outdated += 1;
      }
    }
    return { before, after, done, working, outdated };
  }, [items, currentKey]);

  const download = useCallback(
    (id: string) => {
      const item = items.find((i) => i.id === id);
      if (item?.output) downloadBlob(item.output.blob, names.get(id) ?? displayName(item.file));
    },
    [items, names],
  );

  const downloadAll = useCallback(async () => {
    const done = items.filter((item) => item.output && item.status !== "queued" && item.status !== "processing");
    if (done.length === 0) return;
    if (done.length === 1) {
      download(done[0].id);
      return;
    }
    setZipping(true);
    try {
      const archiveName = t("imagepress-{count}-images.zip", { count: done.length });
      const zip = await buildZip(done.map((item) => ({ name: names.get(item.id) ?? displayName(item.file), blob: item.output!.blob })));
      downloadBlob(zip, archiveName);
      toast.success(<BatchNotice kind="zip" count={done.length} />, { description: <ArchiveSize bytes={zip.size} /> });
    } catch {
      toast.error("The ZIP file could not be created. Try downloading the images one by one.");
    } finally {
      setZipping(false);
    }
  }, [items, names, download]);

  const openCompare = useCallback(
    (id: string) => {
      const item = items.find((i) => i.id === id);
      if (item?.output) setCompare({ id, originalUrl: URL.createObjectURL(item.file) });
    },
    [items],
  );

  const closeCompare = useCallback(() => {
    setCompare((current) => {
      if (current) URL.revokeObjectURL(current.originalUrl);
      return null;
    });
  }, []);

  const compareItem = compare ? (items.find((item) => item.id === compare.id) ?? null) : null;
  const hasItems = items.length > 0;
  const saved = percentSaved(totals.before, totals.after);
  const ratio = totals.before > 0 ? Math.min(100, Math.max(2, (totals.after / totals.before) * 100)) : 100;

  return (
    <div className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:py-8">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Compress, resize and convert images</h1>
          <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted-foreground">
            <ShieldCheck className="size-4 shrink-0 text-brand" aria-hidden="true" />
            Everything runs on this device. Your images are never uploaded.
          </p>
        </div>
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" className="lg:hidden">
              <SlidersHorizontal /> Settings
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-[min(24rem,100vw)] gap-0 overflow-y-auto p-0 sm:max-w-none">
            <SheetHeader className="border-b">
              <SheetTitle>Settings</SheetTitle>
              <SheetDescription>Applied to every image in the batch.</SheetDescription>
            </SheetHeader>
            <SettingsPanel settings={settings} onChange={setSettings} support={support} className="rounded-none border-0" />
          </SheetContent>
        </Sheet>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_21.5rem]">
        <div className="min-w-0 space-y-4">
          <Dropzone onFiles={(files) => void add(files)} onSamples={hasItems ? undefined : addSamples} onPaste={pasteFromClipboard} compact={hasItems} />

          {hasItems && (
            <section aria-label="Batch totals" className="rounded-2xl border bg-card p-4">
              <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
                <div className="min-w-0">
                  <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Batch total</p>
                  {totals.done > 0 ? (
                    <p translate="no" dir="ltr" className="mt-0.5 font-heading text-2xl font-bold tracking-tight tabular">
                      <bdi className="text-muted-foreground">{formatBytes(totals.before, lang)}</bdi>
                      <span className="mx-2 text-muted-foreground/60">→</span>
                      <bdi>{formatBytes(totals.after, lang)}</bdi>
                    </p>
                  ) : (
                    <p className="mt-0.5 font-heading text-2xl font-bold tracking-tight">Working…</p>
                  )}
                  <p translate="no" className="mt-0.5 text-sm text-muted-foreground" aria-live="polite">
                    {plural(items.length, "{done} of {count} complete", "{done} of {count} images complete", { done: totals.done })}
                    {totals.done > 0 && (
                      <>
                        {" · "}
                        {totals.after <= totals.before ? (
                          <span className="font-medium text-emerald-700 dark:text-emerald-300">
                            {t("saved {size} ({percent}%)", { size: formatBytes(totals.before - totals.after, lang), percent: saved })}
                          </span>
                        ) : (
                          <span className="font-medium text-amber-700 dark:text-amber-300">
                            {t("{percent}% larger than the originals", { percent: Math.max(1, -saved) })}
                          </span>
                        )}
                      </>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {totals.working > 0 && (
                    <Button variant="outline" onClick={cancelAll}>
                      <Ban /> Cancel all
                    </Button>
                  )}
                  <Button variant="ghost" onClick={clear}>
                    <Trash2 /> Clear
                  </Button>
                  <Button
                    className="h-auto min-h-8 max-w-full bg-brand py-1 whitespace-normal text-brand-foreground hover:bg-brand/90"
                    disabled={totals.done === 0 || zipping}
                    onClick={() => void downloadAll()}
                  >
                    {zipping ? <Loader2 className="animate-spin" /> : totals.done > 1 ? <FileArchive /> : <Download />}
                    <span translate="no">{totals.done > 1 ? t("Download ZIP ({count})", { count: totals.done }) : t("Download")}</span>
                  </Button>
                </div>
              </div>
              {totals.done > 0 && (
                <div
                  className="bg-hatch mt-4 h-2.5 overflow-hidden rounded-full bg-muted"
                  role="img"
                  translate="no"
                  aria-label={t("Compressed files are {percent}% of the original size", {
                    percent: Math.round((totals.after / Math.max(1, totals.before)) * 100),
                  })}
                >
                  <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${ratio}%` }} />
                </div>
              )}
            </section>
          )}

          {hasItems && !settings.live && totals.outdated > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
              <span translate="no">
                {plural(totals.outdated, "Settings changed. {count} image still uses the old ones.", "Settings changed. {count} images still use the old ones.")}
              </span>
              <Button size="sm" onClick={applySettings}>
                <RefreshCw /> Apply settings
              </Button>
            </div>
          )}

          {hasItems ? (
            <ResultList
              items={items}
              names={names}
              currentKey={currentKey}
              onCompare={openCompare}
              onDownload={download}
              onCancel={cancel}
              onRetry={retry}
              onRemove={remove}
            />
          ) : (
            <ol className="grid gap-3 text-sm sm:grid-cols-3">
              {[
                ["Add", "Drop, choose or paste any number of images."],
                ["Tune", "Pick a preset, or set format, quality, size and dimensions."],
                ["Download", "Save single files, or the whole batch as one ZIP."],
              ].map(([title, text], index) => (
                <li key={title} className="rounded-xl border bg-card p-4">
                  <span className="font-mono text-xs text-brand tabular">0{index + 1}</span>
                  <p className="mt-1 font-medium">{title}</p>
                  <p className="mt-0.5 text-muted-foreground">{text}</p>
                </li>
              ))}
            </ol>
          )}
        </div>

        <aside className="hidden lg:block" aria-label="Settings">
          <div className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto rounded-2xl">
            <SettingsPanel settings={settings} onChange={setSettings} support={support} />
          </div>
        </aside>
      </div>

      {dragging && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-6 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed border-brand bg-brand-soft px-12 py-10 text-center">
            <ImageDown className="size-10 text-brand" aria-hidden="true" />
            <p className="font-heading text-2xl font-bold">Drop to add images</p>
          </div>
        </div>
      )}

      <CompareDialog
        item={compareItem}
        originalUrl={compare?.originalUrl ?? null}
        outputName={compare ? (names.get(compare.id) ?? null) : null}
        onClose={closeCompare}
        onDownload={download}
      />
    </div>
  );
}
