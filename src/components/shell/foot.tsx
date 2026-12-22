import Link from "next/link";
import { siteConfig } from "@/lib/site";

export function Foot() {
  return (
    <footer className="foot on-steel">
      <div className="wrap foot-row">
        <p className="foot-promise">Your images never leave your device</p>
        <nav className="foot-links" aria-label="Footer">
          <Link href="/privacy/">Privacy</Link>
          <Link href="/faq/">FAQ</Link>
          <a href={siteConfig.source}>Source on GitHub</a>
          <a href={siteConfig.loadout} translate="no">
            Loadout
          </a>
        </nav>
      </div>
    </footer>
  );
}
