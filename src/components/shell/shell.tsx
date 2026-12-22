"use client";
import { ThemeProvider } from "next-themes";
import type { ReactNode } from "react";
import { Kit } from "@/kit";
import { pages } from "@/lib/site";

const goTo = [{ href: "/", title: "Home" }, ...pages.map(({ href, title }) => ({ href, title }))];

/** What every page needs on the client: the theme and the parts all Loadout apps share. */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
      {children}
      <Kit app="imagepress" pages={goTo} />
    </ThemeProvider>
  );
}
