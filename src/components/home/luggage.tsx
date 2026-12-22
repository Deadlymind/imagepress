"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Notes } from "@/components/notes";
import { t } from "@/i18n";
import { sortFiles } from "@/lib/dock/sort-files";
import { formatBytes, imageError } from "@/lib/format";
import type { Contents } from "@/lib/image/contents";
import { factsOf } from "@/lib/image/facts";
import { ACCEPT_ATTR, FORMAT_LABEL } from "@/lib/image/formats";
import { pressOnce } from "@/lib/image/press-once";
import { displayName, loadSample, PHOTO_QUALITY, PHOTO_SMALL, SAMPLES } from "@/lib/image/samples";
import { DEFAULT_SETTINGS } from "@/lib/image/settings";
import type { SourceFormat } from "@/lib/image/types";
import { useLocale } from "@/use-locale";
import { useSeen } from "./use-seen";

interface Search {
  /** Chosen by the visitor. */
  own: boolean;
  name: string;
  size: number;
  format: SourceFormat;
  /** Null for the formats whose notes are not read. */
  before: Contents | null;
  after: Contents | null;
  pressed: number;
  /** Address of the small copy. */
  picture: string | null;
}

/** What a photo says about its owner, read from the file, and read again from the pressed one. */
export function Luggage() {
  const locale = useLocale();
  const section = useRef<HTMLElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const seen = useSeen(section);
  const [found, setFound] = useState<Search | null>(null);
  /** The name of the file that is being read. */
  const [reading, setReading] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const turn = useRef(0);
  const address = useRef<string | null>(null);

  const search = useCallback(async (file: File, own: boolean) => {
    const { good, tooLarge } = sortFiles([file], []);
    if (!good.length) {
      setProblem(tooLarge.length ? "This file is larger than 100 MB." : "This file is not an image the browser can open.");
      return;
    }
    turn.current += 1;
    const mine = turn.current;
    setProblem(null);
    setReading(displayName(file));
    try {
      // This is about the notes, so nobody should wait for a search. The sample weighs the same as on the press above.
      const output = await pressOnce(file, good[0].format, { ...DEFAULT_SETTINGS, mode: "quality", quality: own ? DEFAULT_SETTINGS.quality : PHOTO_QUALITY });
      // Another photo was chosen in the meantime.
      if (mine !== turn.current) return;
      if (address.current) URL.revokeObjectURL(address.current);
      address.current = output.thumb && URL.createObjectURL(output.thumb);
      setFound({ own, name: displayName(file), size: file.size, format: good[0].format, before: output.before, after: output.after, pressed: output.blob.size, picture: address.current });
    } catch (error) {
      if (mine !== turn.current || (error instanceof Error && error.message === "Cancelled")) return;
      setProblem(error instanceof Error ? error.message : "This image could not be processed.");
    } finally {
      if (mine === turn.current) setReading(null);
    }
  }, []);

  useEffect(() => {
    if (!seen) return;
    let active = true;
    loadSample(SAMPLES[0])
      // Unless a photo of the visitor was quicker.
      .then((file) => (active && turn.current < 1 ? search(file, false) : undefined))
      .catch(() => setProblem("The sample images could not be loaded."));
    return () => {
      active = false;
    };
  }, [seen, search]);

  useEffect(
    () => () => {
      turn.current = -1;
      if (address.current) URL.revokeObjectURL(address.current);
    },
    [],
  );

  const own = found?.own ?? false;
  const before = factsOf(found?.before ?? null, locale);
  const after = factsOf(found?.after ?? null, locale);

  return (
    <section ref={section} className="luggage" aria-labelledby="luggage-title">
      <div className="wrap luggage-grid">
        <div className="luggage-side">
          <h2 id="luggage-title" className="pressed h2">
            {own ? "What your photo says about you" : "This photo knows where it was taken"}
          </h2>
          <p className="lead">Cameras and phones write notes into every picture, and whoever gets the file can read them. The press leaves them out.</p>
          <button type="button" className="btn" onClick={() => field.current?.click()}>
            Check a photo of yours
          </button>
          <input
            ref={field}
            type="file"
            hidden
            accept={ACCEPT_ATTR}
            aria-label="Check a photo of yours"
            onChange={(event) => {
              const [file] = event.currentTarget.files ?? [];
              event.currentTarget.value = "";
              if (file) void search(file, true);
            }}
          />
          <p className="small quiet">It stays on this device, like everything else here.</p>
          {problem ? (
            <p className="luggage-problem" role="alert">
              {imageError(problem)}
            </p>
          ) : null}
        </div>
        <div className="manifest-sheet">
          <div className="manifest-head">
            <img src={(own && found?.picture) || PHOTO_SMALL} alt="" width={132} height={88} loading="lazy" />
            <p>
              <strong data-user-content="">{reading ?? found?.name ?? "fjord-cabins.jpg"}</strong>
              <span className="nums">{found && !reading ? t("{before} before, {after} pressed", { before: formatBytes(found.size, locale), after: formatBytes(found.pressed, locale) }) : t("Reading the file")}</span>
            </p>
          </div>
          {found && !before.length ? (
            <p className="manifest-none">{found.before ? "This file says nothing about you: no camera, no place, no date." : t("Notes in {format} files are not read here. The pressed file carries none.", { format: FORMAT_LABEL[found.format] })}</p>
          ) : (
            <Notes before={before} after={after} busy={!found || reading !== null} />
          )}
        </div>
      </div>
    </section>
  );
}
