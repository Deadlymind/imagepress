"use client";
import { type ChangeEvent, type ReactNode, useEffect, useRef, useSyncExternalStore } from "react";
import { type App, type How, toast, useIntake } from "@/kit";
import { filesIn, picturesInOrder, picturesOf } from "@/lib/folder";
import { ACCEPT_ATTR } from "@/lib/image/formats";

const never = () => () => undefined;
/** Folders make sense where people keep files in them, which is not on phones. */
const knowsFolders = () => "webkitdirectory" in HTMLInputElement.prototype && !window.matchMedia("(pointer: coarse)").matches;

const nothingIn = () => {
  toast.info("There are no images in this folder.");
};

export interface Picker {
  /** Asks for images. Call it from a click. */
  pick: () => void;
  /** Asks for a folder and takes the images in it. */
  pickFolder: () => void;
  /** Whether this browser can ask for folders. */
  folders: boolean;
  /** The hidden file fields. Put them somewhere on the page. */
  field: ReactNode;
}

/** Choosing files, or a whole folder. */
export function usePicker(onFiles: (files: File[]) => void): Picker {
  const input = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const folders = useSyncExternalStore(never, knowsFolders, () => false);
  useEffect(() => {
    // React does not know this attribute.
    folder.current?.setAttribute("webkitdirectory", "");
  }, [folders]);
  const take = (event: ChangeEvent<HTMLInputElement>): File[] => {
    const files = [...(event.currentTarget.files ?? [])];
    // The same files can then be chosen twice in a row.
    event.currentTarget.value = "";
    return files;
  };
  return {
    folders,
    pick: () => input.current?.click(),
    pickFolder: () => folder.current?.click(),
    field: (
      <>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept={ACCEPT_ATTR}
          data-images=""
          onChange={(event) => {
            const files = take(event);
            if (files.length) onFiles(files);
          }}
        />
        {folders ? (
          <input
            ref={folder}
            type="file"
            hidden
            multiple
            data-folder=""
            onChange={(event) => {
              const files = take(event);
              const pictures = picturesInOrder(files);
              if (pictures.length) onFiles(pictures);
              else if (files.length) nothingIn();
            }}
          />
        ) : null}
      </>
    ),
  };
}

/**
 * Every way an image can come in. The shared intake can name what it leaves out, but the dock knows more about
 * images: what to do with an iPhone photo, for one. So the intake takes everything here, and the dock says what it
 * skipped. Choosing goes through fields of its own, which only offer images. Folders are opened before the intake
 * sees them, because what lies in one beside the images is no mistake and needs no word.
 */
export function useImages(onFiles: (files: File[], how: How, from?: App) => void, dropText: string): Picker {
  const { field } = useIntake({ accept: "", multiple: true, onFiles, dropText });
  const picker = usePicker((files) => onFiles(files, "picked"));
  const latest = useRef(onFiles);
  useEffect(() => {
    latest.current = onFiles;
  });
  useEffect(() => {
    const drop = (event: DragEvent) => {
      const entries = [...(event.dataTransfer?.items ?? [])].flatMap((item) => (item.kind === "file" ? (item.webkitGetAsEntry?.() ?? []) : []));
      if (!entries.some((entry) => entry.isDirectory)) return;
      event.preventDefault();
      void Promise.all(entries.map(async (entry) => ({ folder: entry.isDirectory, files: await filesIn(entry) }))).then((found) => {
        const files = found.flatMap((one) => (one.folder ? picturesOf(one.files) : one.files));
        if (files.length) latest.current(files, "dropped");
        else nothingIn();
      });
    };
    // Before the shared intake, which would take a folder for a file it cannot read.
    window.addEventListener("drop", drop, true);
    return () => window.removeEventListener("drop", drop, true);
  }, []);
  return {
    ...picker,
    field: (
      <>
        {field}
        {picker.field}
      </>
    ),
  };
}
