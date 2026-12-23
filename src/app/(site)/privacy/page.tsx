import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { DesignNote } from "@/design/DesignSwitch";

export const metadata: Metadata = {
  title: "Privacy policy",
  description:
    "ImagePress compresses, resizes and converts your images entirely in your browser. No uploads, no accounts, no database and no tracking.",
  alternates: { canonical: "/privacy/" },
};

const sections: { title: string; body: string[] }[] = [
  {
    title: "The short version",
    body: [
      "ImagePress never receives your images. Everything you add is decoded, resized and encoded by code running inside your own browser tab. We have no servers that process images, no database and no user accounts.",
    ],
  },
  {
    title: "What happens to your images",
    body: [
      "When you drop, choose or paste an image, your browser reads it from your device using the standard File and Clipboard APIs. The pixels are processed in background threads (Web Workers) on your device and kept in the tab's memory only while the page is open.",
      "Compressed files and ZIP archives are generated locally and saved through your browser's normal download mechanism. Closing or reloading the tab discards everything.",
      "Your original files are never modified.",
    ],
  },
  {
    title: "Data we collect",
    body: [
      "ImagePress does not collect, store or transmit your images, their file names, their metadata, or any personal information.",
      "The site is delivered as static files. Like any website, the hosting provider that serves those files may keep standard technical access logs (such as IP address, browser type and time of request) for security and reliability. These logs never contain your images.",
    ],
  },
  {
    title: "Cookies and local storage",
    body: [
      "ImagePress uses no tracking or advertising cookies. Your browser stores your language, theme and compression settings on this device. These preferences include the format, quality, dimensions, background colour and file naming options. They contain no image data. “Reset all settings” restores the default compression settings. You can clear all preferences in your browser’s site settings.",
    ],
  },
  {
    title: "Clipboard access",
    body: [
      "Pasting with Ctrl+V or ⌘V only hands ImagePress what you paste. The Paste button asks your browser for permission to read the clipboard when you press it; the clipboard is never read in the background.",
    ],
  },
  {
    title: "Third parties",
    body: [
      "No third-party analytics, advertising or tracking scripts are loaded by the application. Image encoding uses your browser's built-in encoders plus open-source libraries (UPNG.js, pako and fflate) that are bundled with the site and run locally.",
    ],
  },
  {
    title: "Working offline",
    body: [
      "Once the compressor has loaded you can disconnect from the internet and keep working. This is a simple way to verify that no image is sent anywhere.",
    ],
  },
  {
    title: "Changes to this policy",
    body: ["If this policy changes, the updated version will be published on this page with a new revision date."],
  },
];

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6 sm:py-24">
      <p className="text-sm font-medium text-brand">Privacy</p>
      <h1 className="mt-2 text-4xl font-bold tracking-tight">Privacy policy</h1>
      <p className="mt-3 text-sm text-muted-foreground">Last updated on December 22, 2026</p>
      <div className="mt-8 flex items-start gap-3 rounded-2xl border border-brand/30 bg-brand-soft/60 p-5">
        <ShieldCheck className="mt-0.5 size-5 shrink-0 text-brand" />
        <p className="text-[15px]">
          <strong>Your images stay on your device.</strong> ImagePress never receives your images and cannot view, store or share them.
        </p>
      </div>
      <div className="mt-10 space-y-10">
        {sections.map((s) => (
          <section key={s.title}>
            <h2 className="text-xl font-semibold tracking-tight">{s.title}</h2>
            <div className="mt-3 space-y-3 leading-relaxed text-muted-foreground">
              {s.body.map((p) => (
                <p key={p}>{p}</p>
              ))}
              {s.title === "Cookies and local storage" ? <DesignNote /> : null}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
