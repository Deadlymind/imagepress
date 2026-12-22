"use client";
import { ClipboardPaste, FolderPlus, ImagePlus } from "lucide-react";
import { useEffect, useRef } from "react";

interface EmptyProps {
  onAdd: () => void;
  /** Null where the browser cannot ask for a folder. */
  onFolder: (() => void) | null;
  onPaste: () => void;
  onSamples: () => void;
}

/** The open press: nothing between the jaws yet. */
export function Empty({ onAdd, onFolder, onPaste, onSamples }: EmptyProps) {
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    // Whoever takes the last image off a long list may stand further down than this page now goes.
    section.current?.scrollIntoView({ block: "nearest" });
  }, []);
  return (
    <section ref={section} className="empty" aria-labelledby="empty-title">
      <h2 id="empty-title" className="pressed">
        Drop images here
      </h2>
      <p className="lead">JPEG, PNG, WebP, AVIF, GIF, BMP and SVG, up to 100 MB each. They stay on this device.</p>
      <div className="empty-doors">
        <button type="button" className="btn btn-red btn-big" onClick={onAdd}>
          <ImagePlus size={21} strokeWidth={2} aria-hidden="true" />
          Add images
        </button>
        {onFolder ? (
          <button type="button" className="btn btn-big" onClick={onFolder}>
            <FolderPlus size={21} strokeWidth={1.9} aria-hidden="true" />
            Add a folder
          </button>
        ) : null}
        <button type="button" className="btn btn-big" onClick={onPaste}>
          <ClipboardPaste size={20} strokeWidth={1.9} aria-hidden="true" />
          Paste from clipboard
        </button>
      </div>
      <button type="button" className="text-btn" onClick={onSamples}>
        Try with sample images
      </button>
    </section>
  );
}
