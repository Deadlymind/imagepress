"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { t } from "@/i18n";
import { formatBytes, imageError } from "@/lib/format";
import type { Contents } from "@/lib/image/contents";
import { factsOf } from "@/lib/image/facts";
import { ACCEPT_ATTR, detectSourceFormat } from "@/lib/image/formats";
import { pressOnce } from "@/lib/image/press-once";
import { displayName, loadSample, PHOTO_SMALL, SAMPLES } from "@/lib/image/samples";
import { DEFAULT_SETTINGS } from "@/lib/image/settings";
import { useLocale } from "@/use-locale";
import { useSeen } from "./use-seen";

interface Search {
  name: string;
  size: number;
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
  const [own, setOwn] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const turn = useRef(0);
  const address = useRef<string | null>(null);

  const search = useCallback(async (file: File) => {
    const format = detectSourceFormat(file);
    if (!format) {
      setProblem("This file is not an image the browser can open.");
      return;
    }
    turn.current += 1;
    const mine = turn.current;
    try {
      const output = await pressOnce(file, format, { ...DEFAULT_SETTINGS, mode: "quality", quality: 80 });
      // Another photo was chosen in the meantime.
      if (mine !== turn.current) return;
      if (address.current) URL.revokeObjectURL(address.current);
      address.current = output.thumb && URL.createObjectURL(output.thumb);
      setFound({ name: displayName(file), size: file.size, before: output.before, after: output.after, pressed: output.blob.size, picture: address.current });
      setProblem(null);
    } catch (error) {
      if (mine !== turn.current || (error instanceof Error && error.message === "Cancelled")) return;
      setProblem(error instanceof Error ? error.message : "This image could not be processed.");
    }
  }, []);

  useEffect(() => {
    if (!seen) return;
    let active = true;
    loadSample(SAMPLES[0])
      .then((file) => (active ? search(file) : undefined))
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

  const before = factsOf(found?.before ?? null, locale);
  const after = new Map(factsOf(found?.after ?? null, locale).map((fact) => [fact.id, fact.value]));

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
              if (!file) return;
              setOwn(true);
              void search(file);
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
              <strong data-user-content="">{found?.name ?? "fjord-cabins.jpg"}</strong>
              <span className="nums">{found ? t("{before} before, {after} pressed", { before: formatBytes(found.size, locale), after: formatBytes(found.pressed, locale) }) : t("Reading the file")}</span>
            </p>
          </div>
          {found && !before.length ? (
            <p className="manifest-none">This file says nothing about you: no camera, no place, no date.</p>
          ) : (
            <table className="manifest" aria-busy={!found}>
              <thead>
                <tr>
                  <th scope="col">
                    <span className="plain">Note</span>
                  </th>
                  <th scope="col">In the original</th>
                  <th scope="col">After pressing</th>
                </tr>
              </thead>
              <tbody>
                {before.map(({ id, label, value }) => (
                  <tr key={id}>
                    <th scope="row">{label}</th>
                    <td data-user-content="">{value}</td>
                    <td data-gone={!after.has(id) || undefined}>{after.get(id) ?? t("Gone")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
