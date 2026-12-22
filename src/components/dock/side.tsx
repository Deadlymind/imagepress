"use client";
import { X } from "lucide-react";
import { type KeyboardEvent, type ReactNode, type RefObject, useEffect } from "react";
import { t } from "@/i18n";

export type Tab = "all" | "one";
const TABS: readonly { id: Tab; label: string }[] = [
  { id: "all", label: "All images" },
  { id: "one", label: "This image" },
];

interface SideProps {
  sheet: RefObject<HTMLElement | null>;
  tab: Tab;
  onTab: (tab: Tab) => void;
  /** What the batch weighs now, for phones, where the sheet lies over the scale. */
  now: string;
  all: ReactNode;
  one: ReactNode;
}

/** The settings: a column beside the list, and a sheet from below on phones. */
export function Side({ sheet, tab, onTab, now, all, one }: SideProps) {
  useEffect(() => {
    // A sheet that is open while the window grows becomes the column again.
    const wide = window.matchMedia("(min-width: 1001px)");
    const close = () => {
      if (wide.matches && sheet.current?.matches(":popover-open")) sheet.current.hidePopover();
    };
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, [sheet]);

  const byKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    onTab(tab === "all" ? "one" : "all");
    event.currentTarget.querySelector<HTMLElement>('[aria-selected="false"]')?.focus();
  };
  return (
    <aside ref={sheet} id="settings" popover="auto" className="dock-side" aria-label={t("Settings")}>
      <div className="side-inner">
        <header className="side-head">
          <div className="side-tabs" role="tablist" aria-label={t("Settings for")} onKeyDown={byKey}>
            {TABS.map(({ id, label }) => (
              <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => onTab(id)}>
                {label}
              </button>
            ))}
          </div>
          <p className="side-now nums">{now}</p>
          <button type="button" className="icon-btn side-close" popoverTarget="settings" popoverTargetAction="hide" aria-label={t("Close the settings")}>
            <X size={21} strokeWidth={1.9} aria-hidden="true" />
          </button>
        </header>
        <div className="side-scroll">
          <div role="tabpanel" id="panel-all" aria-labelledby="tab-all" hidden={tab !== "all"}>
            {all}
          </div>
          <div role="tabpanel" id="panel-one" aria-labelledby="tab-one" hidden={tab !== "one"}>
            {one}
          </div>
        </div>
      </div>
    </aside>
  );
}
