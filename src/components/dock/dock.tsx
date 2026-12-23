"use client";
import { ChevronDown, ClipboardPaste, FolderPlus, ImagePlus, Redo2, Trash2, Undo2 } from "lucide-react";
import { type CSSProperties, useCallback, useRef, useState, useSyncExternalStore } from "react";
import { useImages } from "@/components/shell/use-images";
import { t } from "@/i18n";
import { runCommand, toast, useCommands } from "@/kit";
import { ORDERS } from "@/lib/dock/order";
import type { View } from "@/lib/dock/stage";
import { recipes as shelf } from "@/lib/dock/stores";
import { OUTPUT_EXT, OUTPUT_MIME, resolveOutputFormat } from "@/lib/image/formats";
import { dayOf, fillPattern } from "@/lib/image/naming";
import { applyRecipe, BUILT_IN } from "@/lib/image/recipes";
import { displayName } from "@/lib/image/samples";
import { savedBytes } from "@/lib/image/weight";
import { useStored } from "@/lib/stored";
import { useLocale } from "@/use-locale";
import { Bed } from "./bed";
import { Empty } from "./empty";
import { ImageSheet } from "./image-sheet";
import { Rows } from "./rows";
import { Settings } from "./settings";
import { Side, type Tab } from "./side";
import { Slit } from "./slit";
import { useDock } from "./use-dock";
import { useExport } from "./use-export";

const TITLE = "Compress, resize and convert images";
/** The more letters a language needs, the narrower they are. */
function Title() {
  useLocale();
  return (
    <h1 className="dock-title" style={{ "--letters": t(TITLE).length } as CSSProperties}>
      {TITLE}
    </h1>
  );
}

/** The pictures on the clipboard, through the button. Ctrl+V goes another way and needs no permission. */
async function readClipboard(): Promise<File[] | null> {
  if (!navigator.clipboard?.read) {
    toast.info("Press Ctrl+V (⌘V on a Mac) to paste an image.");
    return null;
  }
  try {
    const files: File[] = [];
    for (const entry of await navigator.clipboard.read()) {
      const type = entry.types.find((one) => one.startsWith("image/"));
      if (type) files.push(new File([await entry.getType(type)], "", { type }));
    }
    if (files.length) return files;
    toast.info("There is no image on the clipboard.");
  } catch {
    toast.error("The browser blocked clipboard access. Press Ctrl+V (⌘V on a Mac) instead.");
  }
  return null;
}

function Workspace() {
  useLocale();
  const dock = useDock();
  const out = useExport(dock);
  const { store, list, current, settings, opening } = dock;
  const images = useImages(dock.add, t("Drop to add images"));
  const own = useStored(shelf);
  const sheet = useRef<HTMLElement>(null);
  const [today] = useState(() => dayOf(new Date()));
  const [view, setView] = useState<View | null>(null);
  const [showing, setShowing] = useState(true);
  /** The picture takes all the room between the plate and the scale. */
  const [large, setLarge] = useState(false);
  /** Whether the line on the picture was moved before. Then its grip needs no words any more. */
  const [moved, setMoved] = useState(false);
  const [tab, setTab] = useState<Tab>("all");

  const { add, select, remove } = dock;
  const paste = useCallback(() => {
    void readClipboard().then((files) => (files ? add(files, "pasted") : undefined));
  }, [add]);
  // Whoever goes back to the list wants to see it next to the picture.
  const choose = useCallback(
    (id: string) => {
      select(id);
      setShowing(true);
      setLarge(false);
    },
    [select],
  );
  /** Goes to the next of these images, and to the first one again after the last. */
  const show = (ids: readonly string[]) => {
    const id = ids[(ids.indexOf(current?.id ?? "") + 1) % ids.length];
    choose(id);
    document.getElementById(`row-${id}`)?.focus();
  };
  const step = (by: number) => {
    const next = list[list.findIndex((item) => item.id === current?.id) + by];
    if (!next) return;
    select(next.id);
    setShowing(true);
  };
  const enlarge = () => {
    if (!large || !showing) scrollTo(0, 0);
    setLarge(!large || !showing);
    setShowing(true);
  };

  const { totals } = out;
  const busy = totals.working > 0;
  useCommands([
    { id: "add", title: t("Add images"), group: t("Images"), keys: "mod+o", run: images.pick, also: "open file folder" },
    { id: "folder", title: t("Add a folder"), group: t("Images"), run: images.pickFolder, when: images.folders, also: "open directory" },
    { id: "paste", title: t("Paste from clipboard"), group: t("Images"), run: paste },
    { id: "samples", title: t("Try with sample images"), group: t("Images"), run: () => void dock.addSamples() },
    { id: "next", title: t("Next image"), group: t("Images"), keys: "j", run: () => step(1), when: list.length > 1 },
    { id: "previous", title: t("Previous image"), group: t("Images"), keys: "k", run: () => step(-1), when: list.length > 1 },
    { id: "large", title: t("Large picture"), group: t("Images"), keys: "f", run: enlarge, when: current !== null, also: "full screen zoom" },
    { id: "remove", title: t("Remove this image"), group: t("Images"), keys: "delete", run: () => current && remove(current.id), when: current !== null },
    { id: "clear", title: t("Clear the list"), group: t("Images"), run: dock.clear, when: list.length > 0 },
    ...ORDERS.map(({ order, label }) => ({ id: `sort-${order}`, title: t(label), group: t("Sort the list"), run: () => dock.sort(order), when: list.length > 1, also: "sort order" })),
    { id: "undo", title: t("Undo"), group: t("Edit"), keys: "mod+z", run: dock.undo, when: dock.canUndo },
    { id: "redo", title: t("Redo"), group: t("Edit"), keys: ["mod+shift+z", "mod+y"], run: dock.redo, when: dock.canRedo },
    { id: "apply", title: t("Apply settings"), group: t("Edit"), keys: "mod+enter", run: dock.apply, when: totals.stale > 0 },
    { id: "stop", title: t("Cancel all"), group: t("Edit"), run: () => store.stopAll(), when: busy },
    { id: "save", title: t("Download"), group: t("Save"), keys: "mod+s", run: out.downloadAll, when: out.ready > 0 && !busy, also: "zip export" },
    ...[...BUILT_IN, ...own].map(({ id, name }) => ({
      id: `recipe-${id}`,
      title: t("Recipe {name}", { name: BUILT_IN.some((one) => one.id === id) ? t(name) : name }),
      group: t("Recipes"),
      run: () => dock.replace((now) => applyRecipe(now, id, own)),
    })),
  ]);

  const weightOf = (id: string) => {
    const result = store.row(id).result;
    return result ? savedBytes(result.output) : 0;
  };
  const most = Math.max(1, ...list.flatMap(({ id }) => [store.source(id)?.file.size ?? 0, weightOf(id)]));
  const parcel = current ? (out.parcels.get(current.id) ?? null) : null;
  const exampleOf = (): string | null => {
    if (parcel) return parcel.name;
    const source = current && store.source(current.id);
    if (!source || !store.writes) return null;
    const format = resolveOutputFormat(settings.format, source.format, store.writes);
    const facts = { original: displayName(source.file), number: 1, count: list.length, width: 1200, height: 800, quality: settings.quality, format, date: today, taken: null };
    return `${fillPattern(settings.pattern, facts)}.${OUTPUT_EXT[format]}`;
  };
  const like = parcel && current ? { name: parcel.name, type: OUTPUT_MIME[store.row(current.id).result?.output.format ?? "jpeg"] } : null;

  return (
    <div className="dock" data-empty={(!opening && !list.length) || undefined} data-large={(large && showing && current !== null) || undefined}>
      {images.field}
      <header className="dock-head on-steel" data-pressing={busy || undefined}>
        <span className="dock-rams" aria-hidden="true">
          <i />
          <i />
        </span>
        <div className="dock-plate">
          <Title />
          <div className="dock-tools" role="toolbar" aria-label={t("Batch")}>
            <button type="button" className="btn" onClick={images.pick}>
              <ImagePlus size={19} strokeWidth={1.9} aria-hidden="true" />
              Add images
            </button>
            {images.folders ? (
              <button type="button" className="icon-btn dock-folder" aria-label={t("Add a folder")} title={t("Add a folder")} onClick={images.pickFolder}>
                <FolderPlus size={21} strokeWidth={1.9} aria-hidden="true" />
              </button>
            ) : null}
            <button type="button" className="icon-btn" aria-label={t("Paste from clipboard")} title={t("Paste from clipboard")} onClick={paste}>
              <ClipboardPaste size={20} strokeWidth={1.9} aria-hidden="true" />
            </button>
            <button type="button" className="icon-btn" aria-label={t("Undo")} title={t("Undo")} disabled={!dock.canUndo} onClick={() => runCommand("undo")}>
              <Undo2 className="turns" size={20} strokeWidth={1.9} aria-hidden="true" />
            </button>
            <button type="button" className="icon-btn" aria-label={t("Redo")} title={t("Redo")} disabled={!dock.canRedo} onClick={() => runCommand("redo")}>
              <Redo2 className="turns" size={20} strokeWidth={1.9} aria-hidden="true" />
            </button>
            <button type="button" className="icon-btn" aria-label={t("Clear the list")} title={t("Clear the list")} disabled={!list.length} onClick={dock.clear}>
              <Trash2 size={19} strokeWidth={1.9} aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <div className="dock-main">
        {opening ? (
          <Opening />
        ) : current ? (
          <>
            {showing ? (
              <Slit key={current.id} store={store} item={current} resize={settings.resize} view={view} onView={setView} large={large} onLarge={enlarge} moved={moved} onMoved={() => setMoved(true)} onClose={() => setShowing(false)} />
            ) : (
              <button type="button" className="slit-open on-steel" onClick={() => setShowing(true)}>
                <ChevronDown size={20} strokeWidth={1.9} aria-hidden="true" />
                Show the picture
              </button>
            )}
            <Rows store={store} list={list} chosen={current.id} names={out.names} most={most} onSort={dock.sort} onSelect={choose} onDownload={out.downloadOne} onRemove={remove} />
            {dock.onlySamples ? <p className="samples-note">These are samples. They leave as soon as you add your own images.</p> : null}
          </>
        ) : (
          <Empty onAdd={images.pick} onFolder={images.folders ? images.pickFolder : null} onPaste={paste} onSamples={() => void dock.addSamples()} />
        )}
      </div>

      <Side
        sheet={sheet}
        tab={tab}
        onTab={setTab}
        totals={totals}
        all={<Settings dock={dock} example={exampleOf()} />}
        one={current ? <ImageSheet dock={dock} item={current} parcel={parcel} onDownload={out.downloadOne} /> : <p className="hint side-none">Add an image to see what is in it.</p>}
      />

      <Bed totals={totals} ready={out.ready} files={out.files} saving={out.saving} onSave={out.downloadAll} onStop={() => store.stopAll()} onApply={dock.apply} onShow={show} like={like} make={out.make} />
    </div>
  );
}

const Opening = () => (
  <div className="slit-room" aria-busy="true">
    <div className="slit-stage">
      <p className="slit-work">Opening the press…</p>
    </div>
  </div>
);

const never = () => () => undefined;

/** The dock lives in the browser. The page that is sent holds its frame, so nothing jumps when it opens. */
export function Dock() {
  const here = useSyncExternalStore(never, () => true, () => false);
  if (here) return <Workspace />;
  return (
    <div className="dock">
      <div className="dock-head on-steel">
        <div className="dock-plate">
          <Title />
        </div>
      </div>
      <div className="dock-main">
        <Opening />
      </div>
      <div className="dock-side" />
      <div className="dock-bed on-steel" data-frame="">
        <div className="weight-bar" />
        <div className="bed-row" />
      </div>
    </div>
  );
}
