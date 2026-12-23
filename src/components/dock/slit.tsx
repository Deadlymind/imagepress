"use client";
import { ChevronsLeftRight, ChevronUp, Maximize2, Minimize2 } from "lucide-react";
import { type CSSProperties, type KeyboardEvent, type PointerEvent, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { t } from "@/i18n";
import { formatBytes, formatPercent, imageError } from "@/lib/format";
import { FORMAT_LABEL } from "@/lib/image/formats";
import type { FitMode, ResizeSettings } from "@/lib/image/types";
import { displayName } from "@/lib/image/samples";
import { automaticView, cutAt, placeOf, type Point, type Size, type View, zoomOf } from "@/lib/dock/stage";
import type { DockItem, DockStore } from "@/lib/dock/store";
import { useLocale } from "@/use-locale";

const VIEWS: readonly { view: View; label: string }[] = [
  { view: "whole", label: "Whole" },
  { view: "fill", label: "Fill" },
  { view: "one", label: "100%" },
  { view: "two", label: "200%" },
];
const FITS: Record<FitMode, "cover" | "contain" | "fill"> = { cover: "cover", contain: "contain", stretch: "fill" };
const middle: Point = { x: 0, y: 0 };
/** The grip with its words would cover more than half of a picture that is narrower on screen. */
const ROOM_FOR_WORDS = 500;

/** Shows a new picture only once it is decoded, so that the old one stays until then. */
function useDecoded(address: string | undefined): string | undefined {
  const [shown, setShown] = useState(address);
  useEffect(() => {
    if (!address || address === shown) return;
    let active = true;
    const picture = new Image();
    picture.src = address;
    const swap = () => {
      if (active) setShown(address);
    };
    picture.decode().then(swap, swap);
    return () => {
      active = false;
    };
  }, [address, shown]);
  return shown ?? address;
}

/** The size the browser reports for the untouched file, needed before there is a result. */
function useSize(address: string | undefined): Size | null {
  const [size, setSize] = useState<Size | null>(null);
  useEffect(() => {
    if (!address) return;
    let active = true;
    const picture = new Image();
    picture.onload = () => {
      if (active) setSize({ width: picture.naturalWidth || 600, height: picture.naturalHeight || 600 });
    };
    picture.src = address;
    return () => {
      active = false;
    };
  }, [address]);
  return size;
}

interface SlitProps {
  store: DockStore;
  item: DockItem;
  /** How the picture was fitted into its new size, so that the original is shown the same way. */
  resize: ResizeSettings;
  view: View | null;
  onView: (view: View) => void;
  /** It takes all the room there is, and the list begins below it. */
  large: boolean;
  onLarge: () => void;
  /** The line was moved before, so its grip does not have to say what it is for. */
  moved: boolean;
  onMoved: () => void;
  onClose: () => void;
}

/** The picture under the press: the original on the left of the line, the pressed one on the right, and the grip of the press on it. */
export function Slit({ store, item, resize, view, onView, large, onLarge, moved, onMoved, onClose }: SlitProps) {
  const lang = useLocale();
  const row = useSyncExternalStore(store.subscribe, () => store.row(item.id));
  const frame = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Size>({ width: 0, height: 0 });
  const [split, setSplit] = useState(0.5);
  const [pan, setPan] = useState(middle);
  const [held, setHeld] = useState<"line" | "picture" | null>(null);
  const last = useRef<Point>(middle);
  /** How far beside the line it was grabbed. */
  const beside = useRef(0);

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setStage({ width: element.clientWidth, height: element.clientHeight }));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const file = store.source(item.id)?.file;
  const format = store.source(item.id)?.format;
  const output = row.result?.output ?? null;
  const original = store.url(item.id, file);
  const pressed = useDecoded(store.url(item.id, output?.blob));
  const natural = useSize(original);
  const picture = output ?? natural;
  if (!file || !format) return null;

  const name = displayName(file);
  const shown = view ?? (picture && stage.width ? automaticView(picture, stage) : "whole");
  const placed = picture && stage.width ? placeOf(stage, picture, zoomOf(shown, stage, picture), pan) : null;
  const cut = placed && output ? cutAt(split, stage, placed) : null;
  const movable = placed !== null && (placed.room.x > 0 || placed.room.y > 0);
  /** Whoever looks at single pixels wants to go everywhere with a finger too. Otherwise up and down scrolls the page. */
  const roams = movable && (shown === "one" || shown === "two");
  const working = row.status === "waiting" || row.status === "working";

  const moveLine = (x: number) => {
    const box = frame.current?.getBoundingClientRect();
    if (box?.width) setSplit(Math.min(1, Math.max(0, (x - box.left) / box.width)));
  };
  const move = (by: Point) => {
    if (!placed) return;
    const { room } = placed;
    // Counted from where the picture really lies, so that it answers at once after hitting an edge.
    setPan((before) => ({
      x: Math.min(room.x, Math.max(-room.x, Math.min(room.x, Math.max(-room.x, before.x)) + by.x)),
      y: Math.min(room.y, Math.max(-room.y, Math.min(room.y, Math.max(-room.y, before.y)) + by.y)),
    }));
  };
  const grab = (part: "line" | "picture", event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    last.current = { x: event.clientX, y: event.clientY };
    const finger = event.pointerType === "touch";
    // A picture that cannot be moved moves the line instead.
    const loose = finger && !roams ? (placed?.room.x ?? 0) > 0 : movable;
    const holding = part === "picture" && loose ? "picture" : "line";
    setHeld(holding);
    if (holding !== "line") return;
    const box = frame.current?.getBoundingClientRect();
    // The line jumps to a mouse on the picture. The grip, and a finger, take it along from where it is.
    const jumps = part === "picture" && !finger;
    beside.current = jumps || !box ? 0 : event.clientX - (box.left + split * box.width);
    if (jumps) moveLine(event.clientX);
  };
  const drag = (event: PointerEvent<HTMLElement>) => {
    if (!held) return;
    if (held === "line") moveLine(event.clientX - beside.current);
    else move({ x: event.clientX - last.current.x, y: event.clientY - last.current.y });
    last.current = { x: event.clientX, y: event.clientY };
  };
  const release = () => {
    if (held === "line") onMoved();
    setHeld(null);
  };
  const hand = { onPointerMove: drag, onPointerUp: release, onPointerCancel: release };

  const lineByKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = event.shiftKey ? 0.1 : 0.02;
    const next = { ArrowLeft: split - step, ArrowDown: split - step, ArrowRight: split + step, ArrowUp: split + step, Home: 0, End: 1, PageDown: split - 0.1, PageUp: split + 0.1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    setSplit(Math.min(1, Math.max(0, next)));
    onMoved();
  };
  const pictureByKey = (event: KeyboardEvent) => {
    if (event.target !== event.currentTarget || !movable) return;
    const by = { ArrowLeft: { x: 60, y: 0 }, ArrowRight: { x: -60, y: 0 }, ArrowUp: { x: 0, y: 60 }, ArrowDown: { x: 0, y: -60 } }[event.key];
    if (!by) return;
    event.preventDefault();
    move(by);
  };

  const see = (next: View) => {
    onView(next);
    setPan(middle);
  };

  const box = placed ? { width: placed.width, height: placed.height, transform: `translate(${placed.left}px, ${placed.top}px)` } : undefined;
  const percent = Math.round(split * 100);
  return (
    <section className="slit-room" aria-label={t("Compare before and after")}>
      <div
        ref={frame}
        className="slit-stage"
        style={{ "--split": `${split * 100}%` } as CSSProperties}
        dir="ltr"
        data-held={held ?? undefined}
        data-movable={movable || undefined}
        data-roams={roams || undefined}
        tabIndex={movable ? 0 : undefined}
        role={movable ? "group" : undefined}
        aria-label={movable ? t("Picture. Drag it, or use the arrow keys, to see the rest.") : undefined}
        onPointerDown={(event) => grab("picture", event)}
        onKeyDown={pictureByKey}
        {...hand}
      >
        {box ? (
          <div className="slit-picture" style={box}>
            {pressed && output ? <img src={pressed} alt={t("Compressed image")} draggable={false} /> : null}
            <img
              src={original}
              alt={t("Original image")}
              draggable={false}
              style={{ objectFit: resize.mode === "exact" ? FITS[resize.fit] : "fill", clipPath: cut === null || !placed ? undefined : `inset(0 ${placed.width - cut}px 0 0)` }}
            />
          </div>
        ) : null}
        <p className="tag tag-before" data-away={(output && split < 0.14) || undefined}>
          <span>Original</span>
          <b className="nums">{formatBytes(file.size, lang)}</b>
        </p>
        {output ? (
          <p className="tag tag-after" data-away={split > 0.86 || undefined}>
            <span>{t("{format} pressed", { format: FORMAT_LABEL[output.format] })}</span>
            <b className="nums" data-weight={output.blob.size}>
              {formatBytes(output.blob.size, lang)}
            </b>
          </p>
        ) : null}
        {output ? (
          <>
            <i className="slit-line" aria-hidden="true" />
            <div
              className="grip"
              data-known={moved || (placed !== null && Math.min(stage.width, placed.width) < ROOM_FOR_WORDS) || undefined}
              role="slider"
              tabIndex={0}
              aria-label={t("Comparison position")}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              aria-valuetext={t("{percent} original, {rest} pressed", { percent: formatPercent(percent, lang), rest: formatPercent(100 - percent, lang) })}
              onKeyDown={lineByKey}
              onPointerDown={(event) => grab("line", event)}
              {...hand}
            >
              <ChevronsLeftRight size={26} strokeWidth={2} aria-hidden="true" />
              <b>Drag to compare</b>
            </div>
          </>
        ) : null}
        {working ? (
          <p className="slit-work nums" role="status">
            {row.status === "waiting" ? "Waiting…" : t("Compressing… {percent}%", { percent: Math.round(row.progress * 100) })}
          </p>
        ) : row.status === "failed" ? (
          <p className="slit-work" role="alert">
            {imageError(row.error)}
          </p>
        ) : null}
      </div>
      <div className="weight-bar" aria-hidden="true" style={{ "--left": output ? Math.min(1, output.blob.size / Math.max(1, file.size)) : working ? 1 : 0 } as CSSProperties}>
        <i />
      </div>
      <div className="slit-tools on-steel">
        <p className="slit-name" data-user-content="" dir="auto">
          {name}
        </p>
        <div className="views" role="group" aria-label={t("Size of the picture on screen")}>
          {VIEWS.map((one) => (
            <button key={one.view} type="button" aria-pressed={placed !== null && shown === one.view} disabled={!placed} onClick={() => see(one.view)}>
              {one.label}
            </button>
          ))}
        </div>
        {/* The same choice where there is no room for four buttons. */}
        <select className="views-few" aria-label={t("Size of the picture on screen")} value={shown} disabled={!placed} onChange={(event) => see(event.target.value as View)}>
          {VIEWS.map((one) => (
            <option key={one.view} value={one.view}>
              {one.label}
            </option>
          ))}
        </select>
        <button type="button" className="icon-btn" aria-label={t("Large picture")} title={t("Large picture")} aria-pressed={large} onClick={onLarge}>
          {large ? <Minimize2 size={18} strokeWidth={1.9} aria-hidden="true" /> : <Maximize2 size={18} strokeWidth={1.9} aria-hidden="true" />}
        </button>
        <button type="button" className="icon-btn" aria-label={t("Hide the picture")} title={t("Hide the picture")} onClick={onClose}>
          <ChevronUp size={20} strokeWidth={1.9} aria-hidden="true" />
        </button>
      </div>
    </section>
  );
}
