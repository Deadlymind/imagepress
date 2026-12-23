"use client";
import { useMemo, useState, useSyncExternalStore } from "react";
import { t } from "@/i18n";
import { save, toast } from "@/kit";
import { tally } from "@/lib/dock/stores";
import { canSave, totalsOf } from "@/lib/dock/totals";
import { buildZip, countFiles, filesOf, type Finished, type Parcel, parcelsOf } from "@/lib/image/export";
import { dayOf, stemOf } from "@/lib/image/naming";
import { displayName } from "@/lib/image/samples";
import { addToTally } from "@/lib/image/tally";
import { savedBytes } from "@/lib/image/weight";
import type { Dock } from "./use-dock";

/** Images go on well in these apps, in this order. */
const NEXT = ["shotframe", "metacraft"];

interface Ready extends Finished {
  id: string;
  /** Weight before pressing. */
  size: number;
}

/** What can be saved, under which names, and the saving itself. */
export function useExport({ store, list, settings, counted, count }: Dock) {
  const rows = useSyncExternalStore(store.subscribe, store.rows);
  const [today] = useState(() => dayOf(new Date()));
  const [saving, setSaving] = useState(false);

  const totals = useMemo(() => totalsOf(list.flatMap(({ id }) => {
    const row = rows.get(id);
    const source = store.source(id);
    return row && source ? [{ id, row, size: source.file.size }] : [];
  })), [list, rows, store]);

  // Names depend on the language as well (samples have translated ones), so this is worked out every time.
  const ready: Ready[] = list.flatMap(({ id }) => {
    const row = rows.get(id);
    const source = store.source(id);
    return row?.result && source && canSave(row) ? [{ id, output: row.result.output, original: displayName(source.file), size: source.file.size }] : [];
  });
  const all = parcelsOf(ready, settings.pattern, settings.widths, today);
  const parcels = new Map<string, Parcel>(ready.map(({ id }, index) => [id, all[index]]));

  const weigh = (saved: readonly Ready[]) => {
    const fresh = saved.filter(({ id }) => !counted.has(id));
    if (!fresh.length) return;
    tally.set(addToTally(tally.get(), fresh.map(({ size, output }) => ({ before: size, after: savedBytes(output) })), today));
    count(fresh.map(({ id }) => id));
  };

  const download = async (wanted: readonly Ready[]) => {
    if (!wanted.length || saving) return;
    const files = filesOf(wanted.flatMap(({ id }) => parcels.get(id) ?? []));
    if (files.length === 1) {
      save(files[0].blob, files[0].name, { next: NEXT });
      weigh(wanted);
      return;
    }
    setSaving(true);
    try {
      const name = wanted.length === 1 ? `${stemOf(parcels.get(wanted[0].id)?.name ?? "image")}.zip` : t("imagepress-{count}-images.zip", { count: wanted.length });
      save(await buildZip(files), name);
      weigh(wanted);
    } catch {
      toast.error("The ZIP file could not be created. Try downloading the images one by one.");
    } finally {
      setSaving(false);
    }
  };

  return {
    totals,
    parcels,
    names: new Map(ready.map(({ id }) => [id, parcels.get(id)?.name ?? ""])),
    ready: ready.length,
    /** How many files go out. While sets of widths are being made nobody knows. */
    files: !totals.working ? countFiles(all) : settings.widths.on ? null : list.length,
    saving,
    downloadAll: () => void download(ready),
    downloadOne: (id: string) => void download(ready.filter((one) => one.id === id)),
    /** The pressed images as files, for another app. */
    make: () => ready.map(({ id, output }) => new File([output.blob], parcels.get(id)?.name ?? "image", { type: output.blob.type })),
  };
}
