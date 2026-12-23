"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { plural, t } from "@/i18n";
import { type How, toast, useDraft, useHistory } from "@/kit";
import { type Arrival, readArrival, withoutWish } from "@/lib/dock/arrival";
import { leaveDock, leftDock } from "@/lib/dock/memory";
import { inOrder, type Order } from "@/lib/dock/order";
import { loadSettings, saveSettings } from "@/lib/dock/kept-settings";
import { BATCH, BATCH_VERSION, type KeptBatch, keptIds } from "@/lib/dock/saved";
import { keepFiles, MOST_KEPT, readFile } from "@/lib/dock/shelf";
import { sortFiles } from "@/lib/dock/sort-files";
import { type DockItem, DockStore } from "@/lib/dock/store";
import { detectSourceFormat } from "@/lib/image/formats";
import { displayName, loadSample, namePasted, sampleOf, SAMPLES, type SampleImage } from "@/lib/image/samples";
import type { OwnSettings, Settings } from "@/lib/image/types";
import { savedBytes } from "@/lib/image/weight";
import { takePendingFiles } from "@/lib/pending-files";

/** The part that undo and redo work on. Files and results stay in the store. */
export interface DockDocument {
  settings: Settings;
  list: readonly DockItem[];
}

/** Messages with a button that brings images back. */
const ASIDE = "aside";
const TAKEN_OFF = "taken-off";
/** The kit offers the batch of another tab under this name. */
const OTHER_TAB = `other-${BATCH}`;
const nobody: ReadonlySet<string> = new Set();
const NO_WISH: Arrival = { samples: null, quality: null, best: false, expecting: false };
/** A slider that is still moving should not start a run at every step. */
const SETTLE = 120;

const countedIn = (kept: KeptBatch | null) => (kept?.items ?? []).flatMap((item) => (item.counted ? [item.id] : []));

function sayLeftOut(files: readonly File[], text: string): void {
  if (!files.length) return;
  const some = files.slice(0, 3).map(displayName).join(", ");
  const names = files.length > 3 ? `${some}…` : some;
  // The files of an iPhone are the ones people wonder about most.
  const heic = files.some(({ name }) => /\.hei[cf]$/i.test(name));
  toast.error(text, { description: heic ? t("{names}. Most browsers cannot open HEIC photos. Save them as JPEG first.", { names }) : names });
}

export function useDock() {
  const [store] = useState(() => leftDock()?.store ?? new DockStore());
  const { value, set, undo, redo, canUndo, canRedo, reset } = useHistory<DockDocument>(() => ({ settings: loadSettings(), list: [] }));
  const { settings, list } = value;
  const [selected, select] = useState<string | null>(null);
  const [opening, setOpening] = useState(true);
  const [counted, setCounted] = useState<ReadonlySet<string>>(nobody);

  // For handlers that run later than the render they were made in.
  const now = useRef(value);
  const looks = useRef({ selected, counted });
  useEffect(() => {
    now.current = value;
    looks.current = { selected, counted };
  });
  /** Files that arrive while the last batch is still being read. */
  const inbox = useRef<File[]>([]);
  const ready = useRef(false);
  /** What the address asked for. */
  const arrival = useRef<Arrival | null>(null);
  /** The batch of the last visit, as long as nothing has been done with it. */
  const untouched = useRef<readonly DockItem[] | null>(null);
  /** The stored batch that was asked for last. */
  const found = useRef<KeptBatch | null>(null);

  useEffect(
    () => () => {
      // Their buttons work on a list that is no longer there.
      for (const id of [ASIDE, TAKEN_OFF, OTHER_TAB]) toast.dismiss(id);
      store.close();
      // Someone who only looks something up on another page finds everything as it was.
      if (!ready.current) return;
      const { list: held } = now.current;
      store.trim(held);
      leaveDock({ store, list: held, ...looks.current });
    },
    [store],
  );
  useEffect(() => {
    // Not while rendering: a link from the home page changes the address only once this page is in place.
    arrival.current ??= readArrival(window.location.search);
  }, []);

  // --- What is on the dock ------------------------------------------------------------------
  const takeSamples = useCallback(
    async (samples: readonly SampleImage[], own?: OwnSettings): Promise<DockItem[]> => {
      const files = await Promise.all(samples.map(loadSample));
      return files.flatMap((file) => {
        const format = detectSourceFormat(file);
        return format ? [{ id: store.take({ file, format }), own }] : [];
      });
    },
    [store],
  );

  /** Takes files in, says what it had to leave out, and returns what is new. */
  const takeFiles = useCallback(
    (files: readonly File[], present: readonly DockItem[]): DockItem[] => {
      const there = present.flatMap(({ id }) => store.source(id)?.file ?? []);
      const { good, unsupported, tooLarge, twins } = sortFiles(files.map(namePasted), there);
      sayLeftOut(unsupported, plural(unsupported.length, "{count} file skipped: not a supported image", "{count} files skipped: not a supported image"));
      sayLeftOut(tooLarge, plural(tooLarge.length, "{count} file skipped: larger than 100 MB", "{count} files skipped: larger than 100 MB"));
      if (twins && !good.length && !unsupported.length && !tooLarge.length) toast.info(twins === 1 ? "That image is already in the list." : "Those images are already in the list.");
      return good.map((source) => ({ id: store.take(source) }));
    },
    [store],
  );

  /** The images of a stored batch, as far as their files are still there. */
  const bringBack = useCallback(
    async (kept: KeptBatch | null): Promise<DockItem[]> => {
      const items = await Promise.all(
        (kept?.items ?? []).map(async ({ id, own: only, sample }) => {
          if (!store.source(id)) {
            const known = SAMPLES.find((one) => one.id === sample);
            const file = known ? await loadSample(known) : await readFile(id);
            const format = file && detectSourceFormat(file);
            if (!file || !format) return [];
            store.take({ file, format }, id);
          }
          return [only ? { id, own: only } : { id }];
        }),
      );
      return items.flat();
    },
    [store],
  );

  const isSample = useCallback(({ id }: DockItem) => {
    const source = store.source(id);
    return source !== undefined && sampleOf(source.file) !== undefined;
  }, [store]);

  /** Puts images back at the end of the list, unless they are there already. */
  const putBack = useCallback(
    (items: readonly DockItem[]) => {
      set((doc) => {
        const there = new Set(doc.list.map(({ id }) => id));
        const missing = items.filter(({ id }) => !there.has(id));
        return missing.length ? { ...doc, list: [...doc.list, ...missing] } : doc;
      });
    },
    [set],
  );

  /** Goes on with the batch of another tab, or with that of this one again. A step like any other, so it can be undone. */
  const changeOver = useCallback(
    async (kept: KeptBatch) => {
      const items = await bringBack(kept).catch(() => []);
      // Asked for the other one again while the files were being read.
      if (found.current !== kept) return;
      if (!items.length) {
        toast.error("The images of the other tab are no longer here.");
        return;
      }
      set((doc) => ({ ...doc, list: items }));
      setCounted((before) => new Set([...before, ...countedIn(kept)]));
      select(items[0].id);
      untouched.current = items;
    },
    [bringBack, set],
  );

  /** New images make a new batch. The one from last time is only a click away. */
  const putAside = useCallback(
    (last: readonly DockItem[]) => {
      if (last.every(isSample)) return;
      toast.info("Your last batch was put aside.", { id: ASIDE, duration: 15_000, action: { label: "Bring it back", onClick: () => putBack(last) } });
    },
    [isSample, putBack],
  );

  const add = useCallback(
    (files: readonly File[], how?: How) => {
      if (!ready.current) {
        inbox.current.push(...files);
        return;
      }
      const { list: present } = now.current;
      const items = takeFiles(files, present);
      if (!items.length) return;
      const handedOver = how === "sent" || how === "shared" || how === "opened";
      const aside = handedOver && present === untouched.current;
      // The samples only keep the place warm: they leave when images of your own arrive.
      const leaving = aside || (present.every(isSample) && !items.every(isSample));
      set((doc) => ({ ...doc, list: leaving ? items : [...doc.list, ...items] }));
      select(items[0].id);
      if (aside) putAside(present);
    },
    [isSample, putAside, set, takeFiles],
  );

  const addSamples = useCallback(async () => {
    try {
      const { list: present } = now.current;
      const there = new Set(present.flatMap(({ id }) => store.source(id)?.file ?? []).map((file) => sampleOf(file)?.id));
      const items = await takeSamples(SAMPLES.filter(({ id }) => !there.has(id)));
      if (!items.length) {
        toast.info("Those images are already in the list.");
        return;
      }
      set((doc) => ({ ...doc, list: [...doc.list, ...items] }));
      select(items[0].id);
    } catch {
      toast.error("The sample images could not be loaded.");
    }
  }, [set, store, takeSamples]);

  const remove = useCallback(
    (id: string) => {
      const { list: present } = now.current;
      const at = present.findIndex((item) => item.id === id);
      const next = present[at + 1] ?? present[at - 1];
      set((doc) => ({ ...doc, list: doc.list.filter((item) => item.id !== id) }));
      select((current) => (current === id || current === null ? (next?.id ?? null) : current));
    },
    [set],
  );

  const clear = useCallback(() => {
    const { list: gone } = now.current;
    if (!gone.length) return;
    set((doc) => ({ ...doc, list: [] }));
    toast.info(plural(gone.length, "{count} image taken off", "{count} images taken off"), { id: TAKEN_OFF, action: { label: "Undo", onClick: () => putBack(gone) } });
  }, [putBack, set]);

  /** Puts the list in order once. New images still come in at the end. */
  const sort = useCallback(
    (order: Order) => {
      set((doc) => {
        const next = inOrder(doc.list, order, ({ id }) => {
          const file = store.source(id)?.file;
          const size = file?.size ?? 0;
          const result = store.row(id).result;
          return { name: file ? displayName(file) : "", before: size, after: result ? savedBytes(result.output) : size };
        });
        return next === doc.list ? doc : { ...doc, list: next };
      });
    },
    [set, store],
  );

  // --- Settings -----------------------------------------------------------------------------
  /** Changes settings by hand, which leaves the recipe. Give drags and typing a label, so that they undo in one step. */
  const change = useCallback(
    (patch: Partial<Settings> | ((now: Settings) => Partial<Settings>), label?: string) => {
      set((doc) => {
        const next = { ...doc.settings, recipe: null, ...(typeof patch === "function" ? patch(doc.settings) : patch) };
        // Choosing again what is chosen already is no step to undo.
        return JSON.stringify(next) === JSON.stringify(doc.settings) ? doc : { ...doc, settings: next };
      }, label);
    },
    [set],
  );

  const setOwn = useCallback(
    (id: string, own: OwnSettings | undefined) => {
      set((doc) => ({ ...doc, list: doc.list.map((item) => (item.id === id ? { id, own } : item)) }), own && `own-${id}`);
    },
    [set],
  );

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // --- The press ----------------------------------------------------------------------------
  const current = list.find((item) => item.id === selected) ?? list[0] ?? null;
  const first = current?.id;
  useEffect(() => {
    if (opening) return;
    // The image that is being looked at goes first.
    const order = [...list].sort((a, b) => Number(b.id === first) - Number(a.id === first));
    const timer = setTimeout(() => store.want(order, settings, !settings.live), SETTLE);
    return () => clearTimeout(timer);
  }, [store, list, settings, opening, first]);
  const apply = useCallback(() => store.catchUp(now.current.list, now.current.settings), [store]);

  // --- The next visit -----------------------------------------------------------------------
  const own = useMemo(() => {
    const files = new Map<string, File>();
    for (const { id } of list) {
      const file = store.source(id)?.file;
      if (file && !sampleOf(file)) files.set(id, file);
    }
    return files;
  }, [list, store]);
  const bytes = useMemo(() => [...own.values()].reduce((sum, file) => sum + file.size, 0), [own]);
  const tooBig = bytes > MOST_KEPT;
  const keeping = !opening && settings.keep && !tooBig && list.length > 0;
  const batch = useMemo<KeptBatch | null>(
    () =>
      keeping
        ? {
            items: list.map(({ id, own: only }) => {
              const file = store.source(id)?.file;
              return { id, own: only, sample: file && sampleOf(file)?.id, counted: counted.has(id) };
            }),
          }
        : null,
    [keeping, list, store, counted],
  );
  const [full, setFull] = useState(false);
  const { ready: draftRead, savedAt, refused, forget } = useDraft<KeptBatch>(
    BATCH,
    batch,
    (kept) => {
      found.current = kept;
      // While the dock opens this is the batch of the last visit. Later, someone asked for that of another tab.
      if (ready.current) void changeOver(kept);
    },
    BATCH_VERSION,
  );

  useEffect(() => {
    if (!opening && !keeping) void forget();
  }, [opening, keeping, forget]);
  // Once more after each change was stored, because only then nobody needs the files of removed images.
  useEffect(() => {
    if (opening) return;
    // A device without room says so in the settings; the work itself is not affected.
    (keeping ? keepFiles(own, keptIds) : keepFiles(new Map())).then(
      () => setFull(false),
      () => setFull(true),
    );
  }, [opening, keeping, own, savedAt]);

  const begun = useRef(false);
  useEffect(() => {
    if (!draftRead || begun.current) return;
    begun.current = true;

    const open = async () => {
      const wish = arrival.current ?? NO_WISH;
      const left = leftDock();
      const kept = found.current;
      const last = left?.list ?? (await bringBack(kept).catch(() => []));
      const files = [...takePendingFiles(), ...inbox.current.splice(0)];
      let fresh: DockItem[] = [];
      if (files.length) fresh = takeFiles(files, []);
      // Whoever took everything off the dock and comes back from another page finds it empty.
      else if (wish.samples || (!last.length && !left && !wish.expecting)) {
        const wanted = wish.quality === null ? undefined : { quality: wish.quality };
        fresh = await takeSamples(wish.samples ?? SAMPLES, wanted).catch(() => []);
        // Asked for and not there is worth a word; a first visit without a connection just starts empty.
        if (!fresh.length && wish.samples) toast.error("The sample images could not be loaded.");
      }
      if (wish.samples || wish.best) window.history.replaceState(window.history.state, "", withoutWish(window.location.href));
      const start = fresh.length ? fresh : last;
      const held = now.current.settings;
      reset({ settings: wish.best ? { ...held, format: "best", recipe: null } : held, list: start });
      setCounted(left?.counted ?? new Set(countedIn(kept)));
      select((start === last ? left?.selected : null) ?? start[0]?.id ?? null);
      untouched.current = start === last ? last : null;
      ready.current = true;
      setOpening(false);
      if (fresh.length && last.length) putAside(last);
      // The offer of another tab's batch belongs to the stored one. Here lies something else.
      if (fresh.length) toast.dismiss(OTHER_TAB);
      else if (found.current && found.current !== kept) void changeOver(found.current);
    };
    void open();
  }, [draftRead, bringBack, changeOver, reset, putAside, takeFiles, takeSamples]);
  // Whatever came in while the dock was opening.
  useEffect(() => {
    if (!opening && inbox.current.length) add(inbox.current.splice(0), "opened");
  }, [opening, add]);

  const count = useCallback((ids: readonly string[]) => setCounted((before) => new Set([...before, ...ids])), []);
  /** Replaces all settings at once, as recipes and the reset do. */
  const replace = useCallback(
    (next: (settings: Settings) => Settings) => {
      set((doc) => {
        const settings = next(doc.settings);
        return JSON.stringify(settings) === JSON.stringify(doc.settings) ? doc : { ...doc, settings };
      });
    },
    [set],
  );

  return {
    store,
    settings,
    list,
    current,
    opening,
    /** Why the batch will not be there next time, if so. */
    lost: tooBig ? ("size" as const) : refused || full ? ("refused" as const) : null,
    counted,
    count,
    select,
    add,
    addSamples,
    remove,
    clear,
    sort,
    change,
    replace,
    setOwn,
    apply,
    undo,
    redo,
    canUndo,
    canRedo,
    onlySamples: list.length > 0 && list.every(isSample),
  };
}

export type Dock = ReturnType<typeof useDock>;
export const imageCount = (count: number): string => plural(count, "{count} image", "{count} images");
