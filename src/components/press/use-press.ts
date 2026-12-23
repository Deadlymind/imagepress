"use client";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import type { Bench, PressResult } from "@/lib/image/bench";
import { openBench } from "@/lib/image/bench-client";
import { clampQuality, depthOf } from "@/lib/image/press-scale";
import { loadSample, SAMPLES } from "@/lib/image/samples";
import { seekQuality } from "@/lib/image/seek";
import { LOOKS } from "@/lib/image/settings";
import { LOOK_RANGE } from "@/lib/image/squeeze";

export interface Weighed {
  quality: number;
  bytes: number;
  score: number | null;
}

export interface Press {
  /** 0 is up, 1 is down. */
  depth: number;
  /** The last finished file, or null while the photo is untouched. */
  weighed: Weighed | null;
  status: "resting" | "loading" | "ready" | "failed";
  seeking: boolean;
  /** Moves the plate and presses the photo at this quality. */
  press: (quality: number, depth?: number) => void;
  /** Lets the plate stop by itself where the photo still looks the same. */
  seek: () => void;
}

const pause = (time: number) => new Promise((resolve) => setTimeout(resolve, time));
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** The first guess on opening is far too low on purpose: the plate comes down hard, then backs off. */
const OPENING_GUESS = 34;
const USUAL_GUESS = 72;

/** The press behind the home page: one photo, decoded once, encoded for real at every position of the plate. */
export function usePress(canvas: RefObject<HTMLCanvasElement | null>): Press {
  const [depth, setDepth] = useState(0);
  const [weighed, setWeighed] = useState<Weighed | null>(null);
  const [status, setStatus] = useState<Press["status"]>("resting");
  const [seeking, setSeeking] = useState(false);
  const bench = useRef<Promise<Bench> | null>(null);
  const wanted = useRef<number | null>(null);
  const busy = useRef(false);
  /** Goes up with everything the visitor does; a search from before then gives up. */
  const turn = useRef(0);
  /** Whether the press has been moved, by the visitor or by itself. */
  const touched = useRef(false);

  const open = useCallback((): Promise<Bench> => {
    if (!bench.current) {
      setStatus("loading");
      bench.current = loadSample(SAMPLES[0]).then(openBench);
      bench.current.then(
        () => setStatus("ready"),
        () => {
          // The next touch may try again.
          bench.current = null;
          setStatus("failed");
        },
      );
    }
    return bench.current;
  }, []);

  const show = useCallback(
    (quality: number, { blob, score }: PressResult, picture: ImageBitmap | null) => {
      if (picture) canvas.current?.getContext("bitmaprenderer")?.transferFromImageBitmap(picture);
      setWeighed({ quality, bytes: blob.size, score });
    },
    [canvas],
  );

  const encode = useCallback(
    async (quality: number) => {
      const opened = open();
      try {
        const result = await (await opened).press({ format: "jpeg", quality, score: true, picture: true });
        show(quality, result, result.picture);
        return result;
      } catch (error) {
        // After a crash the photo needs a new bench. The next touch opens one.
        if (bench.current === opened) {
          bench.current = null;
          setStatus("failed");
          void opened.then((one) => one.close()).catch(() => undefined);
        }
        throw error;
      }
    },
    [open, show],
  );

  const press = useCallback(
    async (quality: number, at = depthOf(quality)) => {
      touched.current = true;
      turn.current += 1;
      setSeeking(false);
      setDepth(at);
      wanted.current = clampQuality(quality);
      if (busy.current) return;
      busy.current = true;
      try {
        // Only the newest wish counts: positions that were passed in the meantime are skipped.
        while (wanted.current !== null) {
          const next: number = wanted.current;
          wanted.current = null;
          await encode(next);
        }
      } catch {
        wanted.current = null;
      } finally {
        busy.current = false;
      }
    },
    [encode],
  );

  const seek = useCallback(
    async (first = USUAL_GUESS) => {
      touched.current = true;
      turn.current += 1;
      const mine = turn.current;
      const gone = () => mine !== turn.current;
      setSeeking(true);
      try {
        await open();
        let last = -1;
        const { best } = await seekQuality(LOOKS.normal, { min: LOOK_RANGE.min, max: 95 }, first, async (quality) => {
          if (gone()) throw new Error("Interrupted");
          setDepth(depthOf(quality));
          last = quality;
          // Each stop stays long enough to be seen.
          const [result] = await Promise.all([encode(quality), pause(calm() ? 0 : 260)]);
          return { quality, similarity: result.similarity ?? 1, result };
        });
        // The best one was pressed on the way, so it only has to be opened once more. Plate, picture and figures move together.
        const picture = best.quality === last ? null : await createImageBitmap(best.result.blob);
        if (gone()) return;
        if (picture) show(best.quality, best.result, picture);
        setDepth(depthOf(best.quality));
      } catch {
        // Interrupted by the visitor, or the photo could not be loaded, which `open` has noted.
      } finally {
        if (!gone()) setSeeking(false);
      }
    },
    [encode, open, show],
  );

  useEffect(() => {
    // Two megabytes are only fetched unasked where that costs nothing.
    const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
    if (connection?.saveData) return;
    const start = () => {
      if (!touched.current) void seek(OPENING_GUESS);
    };
    if (document.readyState === "complete") start();
    else window.addEventListener("load", start, { once: true });
    return () => window.removeEventListener("load", start);
  }, [seek]);

  useEffect(
    () => () => {
      // Whatever is still under way would open a new bench for nobody.
      turn.current += 1;
      wanted.current = null;
      touched.current = false;
      void bench.current?.then((one) => one.close()).catch(() => undefined);
      bench.current = null;
    },
    [],
  );

  return { depth, weighed, status, seeking, press, seek };
}
