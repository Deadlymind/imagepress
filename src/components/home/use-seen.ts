"use client";
import { type RefObject, useEffect, useState } from "react";

/** True once the element has come close to the screen. Heavy sections start their work then, not before. */
export function useSeen(element: RefObject<HTMLElement | null>): boolean {
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const target = element.current;
    if (!target || seen) return;
    const observer = new IntersectionObserver(
      (entries) => {
        // While a page starts, several reports can arrive at once: any of them counts.
        if (entries.some((entry) => entry.isIntersecting)) setSeen(true);
      },
      { rootMargin: "35% 0px" },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [element, seen]);
  return seen;
}
