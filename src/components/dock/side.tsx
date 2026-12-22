"use client";
import { X } from "lucide-react";
import { type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef } from "react";
import { t } from "@/i18n";
import { tally } from "@/lib/dock/stores";
import type { Totals } from "@/lib/dock/totals";
import { verdictOf } from "@/lib/dock/words";
import { useStored } from "@/lib/stored";
import { useLocale } from "@/use-locale";

export type Tab = "all" | "one";
const TABS: readonly { id: Tab; label: string }[] = [
  { id: "all", label: "All images" },
  { id: "one", label: "This image" },
];

interface SideProps {
  sheet: RefObject<HTMLElement | null>;
  tab: Tab;
  onTab: (tab: Tab) => void;
  /** For small screens, where the sheet lies over the scale. */
  totals: Totals;
  all: ReactNode;
  one: ReactNode;
}

/** The settings: a column beside the list, and a sheet from below on phones. */
export function Side({ sheet, tab, onTab, totals, all, one }: SideProps) {
  const lang = useLocale();
  const { figure, headline } = verdictOf(totals, useStored(tally), lang);
  const scroller = useRef<HTMLDivElement>(null);
  /** How far down each of the two pages was. */
  const places = useRef<Record<Tab, number>>({ all: 0, one: 0 });
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = places.current[tab];
  }, [tab]);
  const turnTo = (next: Tab) => {
    if (scroller.current) places.current[tab] = scroller.current.scrollTop;
    onTab(next);
  };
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
    turnTo(tab === "all" ? "one" : "all");
    event.currentTarget.querySelector<HTMLElement>('[aria-selected="false"]')?.focus();
  };
  return (
    <aside ref={sheet} id="settings" popover="auto" className="dock-side" aria-label={t("Settings")}>
      <div className="side-inner">
        <header className="side-head">
          <div className="side-tabs" role="tablist" aria-label={t("Settings for")} onKeyDown={byKey}>
            {TABS.map(({ id, label }) => (
              <button key={id} type="button" role="tab" id={`tab-${id}`} aria-selected={tab === id} aria-controls={`panel-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => turnTo(id)}>
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="icon-btn side-close" popoverTarget="settings" popoverTargetAction="hide" aria-label={t("Close the settings")}>
            <X size={21} strokeWidth={1.9} aria-hidden="true" />
          </button>
        </header>
        <div ref={scroller} className="side-scroll">
          <div role="tabpanel" id="panel-all" aria-labelledby="tab-all" hidden={tab !== "all"}>
            {all}
          </div>
          <div role="tabpanel" id="panel-one" aria-labelledby="tab-one" hidden={tab !== "one"}>
            {one}
          </div>
        </div>
        {/* The scale itself, below the sheet, is what screen readers hear. */}
        <div className="side-foot on-steel nums" aria-hidden="true" style={{ "--left": totals.before ? Math.min(1, totals.after / totals.before) : 0 } as CSSProperties}>
          <div className="weight-bar">
            <i />
          </div>
          <p>
            <b>{figure}</b>
            <span>{headline}</span>
          </p>
        </div>
      </div>
    </aside>
  );
}
