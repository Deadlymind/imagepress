import type { Metadata } from "next";
import { SavedHere } from "@/components/pages/saved-here";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "ImagePress compresses, resizes and converts your images entirely in your browser. No uploads, no accounts, no database and no tracking.",
  alternates: { canonical: "/privacy/" },
};

const before: { title: string; body: string[] }[] = [
  {
    title: "What happens to your images",
    body: [
      "When you drop, choose or paste an image, your browser reads it from your device. The pixels are processed in background threads (Web Workers) on your device.",
      "Finished files and ZIP archives are made on your device and saved through your browser's normal download. When you send an image to another Loadout app, it goes straight from one browser tab to the other.",
      "Your original files are never modified.",
    ],
  },
];
const after: { title: string; body: string[] }[] = [
  {
    title: "Data we collect",
    body: [
      "ImagePress does not collect, store or transmit your images, their file names, their metadata, or any personal information.",
      "The site is delivered as static files. Like any website, the hosting provider that serves those files may keep standard technical access logs (such as IP address, browser type and time of request) for security and reliability. These logs never contain your images.",
    ],
  },
  {
    title: "Clipboard access",
    body: ["Pasting with Ctrl+V or ⌘V only hands ImagePress what you paste. The Paste button asks your browser for permission to read the clipboard when you press it; the clipboard is never read in the background."],
  },
  {
    title: "Third parties",
    body: ["No third-party analytics, advertising or tracking scripts are loaded by the application. Image encoding uses your browser's built-in encoders plus open-source libraries (UPNG.js, pako and fflate) that are bundled with the site and run locally."],
  },
  {
    title: "Working offline",
    body: ["Once the compressor has loaded you can disconnect from the internet and keep working. This is a simple way to verify that no image is sent anywhere."],
  },
  {
    title: "Changes to this policy",
    body: ["If this policy changes, the updated version will be published on this page with a new revision date."],
  },
];

const Part = ({ title, body }: { title: string; body: string[] }) => (
  <section>
    <h2 className="h3">{title}</h2>
    {body.map((text) => (
      <p key={text}>{text}</p>
    ))}
  </section>
);

export default function PrivacyPage() {
  return (
    <div className="page wrap">
      <header className="page-head">
        <h1 className="pressed">Privacy policy</h1>
        <p className="lead">ImagePress never receives your images and cannot view, store or share them.</p>
        <p className="quiet small">Last updated on December 22, 2026</p>
      </header>
      <div className="policy">
        {before.map((part) => (
          <Part key={part.title} {...part} />
        ))}
        <SavedHere />
        {after.map((part) => (
          <Part key={part.title} {...part} />
        ))}
      </div>
    </div>
  );
}
