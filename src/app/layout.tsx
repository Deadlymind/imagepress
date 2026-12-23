import type { Metadata, Viewport } from "next";
import { Anybody, Hanken_Grotesk } from "next/font/google";
import { Beam } from "@/components/shell/beam";
import { Foot } from "@/components/shell/foot";
import { Shell } from "@/components/shell/shell";
import { DesignArrives } from "@/design/arrive";
import { Arrive } from "@/kit/Arrive";
import { siteConfig } from "@/lib/site";
import "./globals.css";
import { LanguageRuntime } from "./language";

const display = Anybody({ variable: "--font-display", subsets: ["latin"], axes: ["wdth"], display: "swap" });
const text = Hanken_Grotesk({ variable: "--font-text", subsets: ["latin"], display: "swap" });

const title = `${siteConfig.name} — ${siteConfig.tagline}`;
const card = { url: "/social/en.png", width: 1200, height: 630, alt: title };

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.url),
  title: { default: title, template: `%s · ${siteConfig.name}` },
  description: siteConfig.description,
  keywords: siteConfig.keywords,
  applicationName: siteConfig.name,
  alternates: { canonical: "/" },
  icons: { icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }], apple: "/icons/apple.png" },
  openGraph: { type: "website", siteName: siteConfig.name, title, description: siteConfig.description, url: "/", images: [card] },
  twitter: { card: "summary_large_image", title, description: siteConfig.description, images: [card.url] },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#36424f" },
    { media: "(prefers-color-scheme: dark)", color: "#2c3743" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className={`${display.variable} ${text.variable}`}>
      <head>
        <DesignArrives here="new" />
      </head>
      <body>
        <Arrive />
        <Shell>
          <Beam />
          <main id="content" tabIndex={-1}>
            {children}
          </main>
          <Foot />
        </Shell>
        <LanguageRuntime />
      </body>
    </html>
  );
}
