"use client";
import { ChevronsUpDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { useImages } from "@/components/shell/use-images";
import { t } from "@/i18n";
import { formatBytes, formatPercent, formatScore, percentSaved } from "@/lib/format";
import { BOTTOM_QUALITY, clampQuality, qualityAt, TOP_QUALITY } from "@/lib/image/press-scale";
import { PHOTO_SMALL } from "@/lib/image/samples";
import { setPendingFiles } from "@/lib/pending-files";
import { useLocale } from "@/use-locale";
import { usePress } from "./use-press";

const TITLE = "Press the weight out of your images";
const STEPS: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 };

/**
 * The home page as a press: the plate with the headline comes down on a photo, a real encoder presses
 * it at that quality, and the lower jaw is the scale. All headings of the page share the width that
 * the plate leaves them.
 */
export function PressHouse({ before, children }: { before: number; children: ReactNode }) {
  useLocale();
  const router = useRouter();
  const canvas = useRef<HTMLCanvasElement>(null);
  const slit = useRef<HTMLDivElement>(null);
  const grabbed = useRef<{ y: number; depth: number } | null>(null);
  const [held, setHeld] = useState(false);
  const [travel, setTravel] = useState(0);
  const { depth, weighed, status, seeking, press, seek } = usePress(canvas);
  const images = useImages((files) => {
    setPendingFiles(files);
    router.push("/compress/");
  }, t("Drop to press them"));

  useEffect(() => {
    const element = slit.current;
    if (!element) return;
    // What stays open when the plate is all the way down.
    const measure = () => setTravel(Math.max(0, element.clientHeight - Math.max(96, element.clientHeight * 0.34)));
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const quality = qualityAt(depth);
  const after = weighed?.bytes ?? before;
  const percent = percentSaved(before, after);
  /** The plate is on its way down, and there is no figure yet. */
  const first = !weighed && depth > 0 && status !== "failed";

  const grab = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !travel) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    grabbed.current = { y: event.clientY, depth };
    setHeld(true);
  };
  const drag = (event: PointerEvent<HTMLElement>) => {
    if (!grabbed.current) return;
    const next = Math.min(1, Math.max(0, grabbed.current.depth + (event.clientY - grabbed.current.y) / travel));
    press(qualityAt(next), next);
  };
  const release = () => {
    if (!grabbed.current) return;
    grabbed.current = null;
    setHeld(false);
    // Settles on the mark of the whole number it stopped at.
    if (weighed || depth) press(quality);
  };
  const byKey = (event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const step = STEPS[event.key];
    const next = event.key === "Home" ? TOP_QUALITY : event.key === "End" ? BOTTOM_QUALITY : step ? clampQuality(quality + step * (event.shiftKey ? 5 : 1)) : null;
    if (next === null) return;
    event.preventDefault();
    press(next);
  };
  const byHand = { onPointerMove: drag, onPointerUp: release, onPointerCancel: release };

  const weight = formatBytes(after);
  const style = { "--p": depth, "--travel": `${travel}px`, "--left": after / before } as CSSProperties;
  return (
    <div className="home" style={style} data-held={held || undefined}>
      {images.field}
      <section className="press" aria-labelledby="press-title">
        <div className="rams" aria-hidden="true">
          <i />
          <i />
        </div>
        {/* With a mouse the whole plate can be dragged; fingers use the grip, so the page still scrolls. */}
        <div className="plate on-steel" onPointerDown={(event) => (event.pointerType === "mouse" ? grab(event) : undefined)} {...byHand}>
          <div className="wrap">
            <h1 id="press-title" className="pressed press-title" style={{ "--letters": t(TITLE).length } as CSSProperties}>
              {TITLE}
            </h1>
            <p className="lead">Compress, resize and convert images in your browser. Nothing is uploaded.</p>
          </div>
          <div className="wrap grip-rail">
            <div
              className="grip"
              role="slider"
              tabIndex={0}
              aria-label="Quality of the photo"
              aria-orientation="vertical"
              aria-valuemin={BOTTOM_QUALITY}
              aria-valuemax={TOP_QUALITY}
              aria-valuenow={quality}
              aria-valuetext={weighed?.quality === quality ? t("Quality {quality}, {size}", { quality, size: weight }) : t("Quality {quality}", { quality })}
              onKeyDown={byKey}
              onPointerDown={(event) => {
                event.stopPropagation();
                grab(event);
              }}
              {...byHand}
            >
              <ChevronsUpDown size={26} strokeWidth={2} aria-hidden="true" />
              <span>
                <b className="nums">{t("Quality {quality}", { quality })}</b>
                <small>Drag to press</small>
              </span>
            </div>
          </div>
        </div>
        {/* On a slow line the page is drawn as it comes. The bed has its place before the photo, so it does not push it later. */}
        <div className="bed on-steel">
          <div className="weight-bar" aria-hidden="true">
            <i />
          </div>
          <div className="wrap bed-row">
            <p className="pressed bed-weight nums" data-weight={after}>
              {weight}
            </p>
            <div className="bed-facts">
              <p>
                <strong className="nums">{first ? t("Working it out…") : percent > 0 ? t("{percent} lighter than the original", { percent: formatPercent(percent) }) : t("The original, untouched")}</strong>
              </p>
              <p className="nums">
                {status === "failed"
                  ? t("The photo could not be loaded. Drag the plate to try again.")
                  : weighed?.score != null
                    ? t("{size} before, quality {quality}, similarity {score}", { size: formatBytes(before), quality: weighed.quality, score: formatScore(weighed.score) })
                    : t("{size}, straight from the camera", { size: formatBytes(before) })}
              </p>
              <button type="button" className="text-btn" aria-busy={seeking} onClick={() => seek()}>
                Stop where it still looks the same
              </button>
            </div>
            <div className="bed-doors">
              <button type="button" className="btn btn-red btn-big" onClick={images.pick}>
                Press your own images
              </button>
              <Link href={weighed ? `/compress/?sample=photo&quality=${quality}` : "/compress/?sample=photo"}>Open this photo in the compressor</Link>
            </div>
          </div>
        </div>
        <div className="slit" ref={slit}>
          <div className="shot">
            <img src={PHOTO_SMALL} width={1200} height={800} alt="Red, white, yellow and blue cabins on a fjord at dusk" fetchPriority="high" />
            <canvas ref={canvas} aria-hidden="true" data-on={weighed ? "" : undefined} />
          </div>
        </div>
      </section>
      {children}
    </div>
  );
}
