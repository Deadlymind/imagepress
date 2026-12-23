"use client";
import { Menu, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef } from "react";
import { LanguageMenu } from "@/app/language";
import { DesignSwitch } from "@/design/DesignSwitch";
import { LoadoutButton } from "@/kit";
import { pages, siteConfig } from "@/lib/site";

export function Beam() {
  const path = usePathname();
  const { resolvedTheme, setTheme } = useTheme();
  const links = useRef<HTMLElement>(null);
  const close = () => {
    if (links.current?.matches(":popover-open")) links.current.hidePopover();
  };
  return (
    <header className="beam on-steel">
      <a className="skip" href="#content">
        Skip to content
      </a>
      <div className="wrap beam-row">
        <Link className="beam-name" href="/" translate="no">
          <img src="/kit/icons/imagepress.svg" alt="" width={34} height={34} />
          <span>{siteConfig.name}</span>
        </Link>
        {/* On wide screens this is a plain row; on phones it opens as a popover, with the other design at its end. */}
        <nav ref={links} id="pages" popover="auto" className="beam-links" aria-label="Main">
          {pages.map(({ href, label }) => (
            <Link key={href} href={href} onClick={close} aria-current={path === href ? "page" : undefined}>
              {label}
            </Link>
          ))}
          <DesignSwitch here="new" row />
        </nav>
        <DesignSwitch here="new" />
        <LanguageMenu />
        <button type="button" className="icon-btn" aria-label="Change theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          <Sun className="theme-sun" size={20} strokeWidth={1.9} aria-hidden="true" />
          <Moon className="theme-moon" size={20} strokeWidth={1.9} aria-hidden="true" />
        </button>
        <button type="button" className="icon-btn beam-menu" popoverTarget="pages" aria-label="Open menu">
          <Menu size={22} strokeWidth={1.9} aria-hidden="true" />
        </button>
        <LoadoutButton />
      </div>
    </header>
  );
}
