"use client";
import { useEffect, useState } from "react";
import { plural } from "@/i18n";
import { DesignNote } from "@/design/DesignSwitch";
import { toast } from "@/kit";
import { clearChoices, clearWork, keptImages } from "@/lib/dock/saved";
import { useLocale } from "@/use-locale";

const CLEARED = "choices-cleared";

/** What is stored in this browser, with the buttons that remove it. */
export function SavedHere() {
  useLocale();
  const [images, setImages] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    void keptImages().then((count) => {
      if (active) setImages(count);
    });
    return () => {
      active = false;
    };
  }, []);

  // On the next page the settings are in use again and can no longer be put back behind its back.
  useEffect(() => () => toast.dismiss(CLEARED), []);

  const clear = async () => {
    try {
      await clearWork();
      setImages(0);
      toast.success("The saved work is gone");
    } catch {
      toast.error("The browser did not allow clearing it.", { description: "You can remove everything in your browser's site settings." });
    }
  };
  return (
    <section className="saved-here">
      <h2 className="h3">What stays in this browser</h2>
      <p>So that closing the tab loses nothing, your browser keeps the current batch with its images, your settings and recipes, the counter of weight saved, and your language and theme. All of it stays on this device.</p>
      <p>The classic design of ImagePress keeps settings of its own here. “Clear settings and recipes” removes those too.</p>
      <DesignNote />
      <div className="saved-row">
        <p role="status">{images === null ? "Looking…" : images ? plural(images, "{count} image is saved here now.", "{count} images are saved here now.") : "No images are saved here now."}</p>
        <button type="button" className="btn" disabled={!images} onClick={() => void clear()}>
          Clear saved work
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            const putBack = clearChoices();
            toast.success("Settings, recipes and the counter are back to the start", { id: CLEARED, action: { label: "Undo", onClick: putBack } });
          }}
        >
          Clear settings and recipes
        </button>
      </div>
    </section>
  );
}
