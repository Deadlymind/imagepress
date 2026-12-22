"use client";
import { useRef } from "react";
import { type App, type How, type Intake, useIntake } from "@/kit";
import { ACCEPT_ATTR } from "@/lib/image/formats";

/**
 * Every way an image can come in. The shared intake would drop files it does not know without a word
 * when at least one is good, so it takes everything here and the dock says what it skipped. Picking
 * goes through a field of its own, which only offers images.
 */
export function useImages(onFiles: (files: File[], how: How, from?: App) => void, dropText: string): Intake {
  const input = useRef<HTMLInputElement>(null);
  const { field, dragging } = useIntake({ accept: "", multiple: true, onFiles, dropText });
  return {
    dragging,
    pick: () => input.current?.click(),
    field: (
      <>
        {field}
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept={ACCEPT_ATTR}
          data-images=""
          onChange={(event) => {
            const files = [...(event.currentTarget.files ?? [])];
            event.currentTarget.value = "";
            if (files.length) onFiles(files, "picked");
          }}
        />
      </>
    ),
  };
}
