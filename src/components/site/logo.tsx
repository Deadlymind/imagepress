import Link from "next/link";
import { cn } from "@/lib/utils";

/** Two press plates squeezing a picture. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-7 shrink-0", className)}>
      <rect width="32" height="32" rx="8" className="fill-brand" />
      <path d="M7 7.5h18M7 24.5h18" className="stroke-brand-foreground" strokeWidth="2.6" strokeLinecap="round" />
      <rect x="9.5" y="11.5" width="13" height="9" rx="2" className="fill-brand-foreground" />
      <path d="m11.5 18.5 3-3.4 2.3 2.4 1.5-1.5 2.2 2.5z" className="fill-brand" />
      <circle cx="18.9" cy="14.2" r="1.1" className="fill-brand" />
    </svg>
  );
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link translate="no" href="/" className={cn("flex items-center gap-2 font-heading text-[17px] font-bold tracking-tight", className)}>
      <LogoMark />
      <span>
        Image<span className="text-brand">Press</span>
      </span>
    </Link>
  );
}
