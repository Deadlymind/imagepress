import Link from "next/link";
import {
  ArrowRight,
  ClipboardPaste,
  Cpu,
  Crop,
  Download,
  FileArchive,
  FileImage,
  Gauge,
  Images,
  Lock,
  PaintBucket,
  Repeat2,
  Scaling,
  ShieldCheck,
  SlidersHorizontal,
  SplitSquareHorizontal,
  Target,
  Upload,
  WandSparkles,
  Zap,
} from "lucide-react";
import { HeroDropzone } from "@/components/landing/hero-dropzone";
import { Button } from "@/components/ui/button";
import { faqs } from "@/lib/faq";
import { siteConfig } from "@/lib/site";

const features = [
  { icon: Images, title: "Batch processing", text: "Add dozens of images at once and watch each one finish, with totals for the whole batch." },
  { icon: Repeat2, title: "Convert formats", text: "Save as JPEG, PNG or WebP, and AVIF where your browser can encode it. Or keep each original format." },
  { icon: Gauge, title: "Quality slider", text: "Trade file size against picture quality, and see the result update as you move the slider." },
  { icon: Target, title: "Target file size", text: "Need every image under 200 KB? ImagePress searches for the best quality that fits." },
  { icon: Scaling, title: "Resize four ways", text: "Limit width and height, scale by percentage, or set an exact size. Never upscaled unless you ask." },
  { icon: Crop, title: "Cover, contain, stretch", text: "Crop to fill, pad to fit or force the dimensions when you need an exact size." },
  { icon: SplitSquareHorizontal, title: "Before and after slider", text: "Wipe between the original and the compressed image to check the detail yourself." },
  { icon: PaintBucket, title: "Background colour", text: "Choose what fills transparent areas when a PNG or SVG becomes a JPEG." },
  { icon: Cpu, title: "Background threads", text: "Encoding runs in Web Workers, so the page stays smooth and any job can be cancelled." },
  { icon: FileArchive, title: "ZIP download", text: "Grab one file or the whole batch as a ZIP, with a suffix or prefix on every name." },
  { icon: SlidersHorizontal, title: "Presets that remember", text: "One-click presets for web, email, social and thumbnails. Your settings are kept for next time." },
  { icon: ClipboardPaste, title: "Paste from clipboard", text: "Copy a screenshot and press Ctrl+V. Drag and drop and the file picker work too." },
];

const steps = [
  { icon: Upload, title: "Add your images", text: "Drop, choose or paste them. JPEG, PNG, WebP, AVIF, GIF, BMP and SVG all work." },
  { icon: WandSparkles, title: "Pick a preset or tune", text: "Choose format, quality or target size, and how to resize. Results update live." },
  { icon: Download, title: "Download", text: "Save single images, or everything as one ZIP. Your originals stay untouched." },
];

/** Illustrative numbers for the hero graphic; real results depend on the images. */
const pressed = [
  { name: "team-photo.jpg", to: "team-photo-min.webp", before: "4.8 MB", after: "412 KB", pct: 91, width: 9 },
  { name: "screenshot.png", to: "screenshot-min.png", before: "1.2 MB", after: "318 KB", pct: 73, width: 27 },
  { name: "logo.svg", to: "logo-min.png", before: "38 KB", after: "21 KB", pct: 45, width: 55 },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: siteConfig.name,
  applicationCategory: "MultimediaApplication",
  operatingSystem: "Any (web browser)",
  description: siteConfig.description,
  url: siteConfig.url,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
  featureList: features.map((f) => f.title),
};

const brandButton = "h-11 bg-brand px-5 text-base text-brand-foreground hover:bg-brand/90";

export default function HomePage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* Hero */}
      <section className="relative overflow-hidden">
        <div className="bg-hatch pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_top,black_25%,transparent_72%)]" />
        <div className="relative mx-auto grid max-w-6xl gap-12 px-4 pt-16 pb-20 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:items-center lg:pt-24">
          <div className="space-y-7">
            <div className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground shadow-xs">
              <ShieldCheck className="size-3.5 text-brand" /> Free · No sign-up · Nothing is uploaded
            </div>
            <h1 className="text-4xl leading-[1.02] font-extrabold tracking-tight text-balance sm:text-5xl lg:text-6xl">
              Squeeze every image. <span className="text-brand">Keep every detail.</span>
            </h1>
            <p className="max-w-xl text-lg text-pretty text-muted-foreground">
              ImagePress compresses, resizes and converts whole batches of images right in your browser. Set a quality or a
              target file size, compare before and after, and download the lot as a ZIP.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button asChild size="lg" className={brandButton}>
                <Link href="/compress/">
                  Compress images <ArrowRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-11 px-5 text-base">
                <Link href="/compress/?sample=1">Try with sample images</Link>
              </Button>
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-muted-foreground">
              <li className="flex items-center gap-1.5">
                <Lock className="size-4" /> No uploads
              </li>
              <li className="flex items-center gap-1.5">
                <FileImage className="size-4" /> JPEG, PNG, WebP, AVIF
              </li>
              <li className="flex items-center gap-1.5">
                <Images className="size-4" /> Unlimited batches
              </li>
            </ul>
          </div>
          <div className="rounded-3xl border bg-background/70 p-3 shadow-xl shadow-black/5 backdrop-blur-sm dark:shadow-black/40">
            <HeroDropzone />
          </div>
        </div>
      </section>

      {/* The press */}
      <section className="border-y bg-muted/30">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1fr_1.15fr] lg:items-center">
          <div>
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Smaller files, same pictures</h2>
            <p className="mt-3 text-muted-foreground">
              Modern formats and a careful encoder routinely cut photos by 70–90% with no difference you can see. Every row
              shows the original size, the new size and exactly how much was saved.
            </p>
            <p className="mt-3 text-sm text-muted-foreground">
              Not convinced by a number? Open the before and after slider and inspect the pixels.
            </p>
          </div>
          <div className="overflow-hidden rounded-2xl border bg-card shadow-sm" role="img" aria-label="Example: three images compressed by 91, 73 and 45 percent">
            <div className="flex items-center justify-between border-b bg-muted/50 px-4 py-2.5 text-xs">
              <span className="font-medium">Example batch</span>
              <span className="rounded-full bg-brand-soft px-2 py-0.5 font-medium text-brand">6.0 MB → 751 KB</span>
            </div>
            <ul className="divide-y">
              {pressed.map((row) => (
                <li key={row.name} className="space-y-2 px-4 py-3.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="truncate font-mono text-[13px]">{row.to}</span>
                    <span className="shrink-0 font-mono text-xs font-semibold text-emerald-700 tabular dark:text-emerald-300">−{row.pct}%</span>
                  </div>
                  <div className="bg-hatch h-2 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${row.width}%` }} />
                  </div>
                  <div className="flex justify-between text-xs text-muted-foreground tabular">
                    <span>{row.name}</span>
                    <span>
                      <span className="line-through decoration-muted-foreground/40">{row.before}</span> → <span className="text-foreground">{row.after}</span>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-20">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="mb-12 max-w-2xl">
            <p className="text-sm font-medium text-brand">Features</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight">A full image workshop in one tab</h2>
            <p className="mt-3 text-muted-foreground">
              Everything you would open a desktop editor for, minus the install, the upload and the waiting.
            </p>
          </div>
          <div className="grid gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => (
              <div key={f.title} className="bg-background p-6">
                <div className="mb-4 flex size-9 items-center justify-center rounded-lg bg-brand-soft text-brand">
                  <f.icon className="size-4.5" />
                </div>
                <h3 className="font-sans font-medium">{f.title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section className="border-y bg-muted/30">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <h2 className="mb-10 text-center text-3xl font-bold tracking-tight">How it works</h2>
          <ol className="grid gap-6 md:grid-cols-3">
            {steps.map((s, i) => (
              <li key={s.title} className="relative rounded-2xl border bg-background p-6">
                <span className="absolute top-6 right-6 font-mono text-sm font-medium text-muted-foreground tabular">0{i + 1}</span>
                <s.icon className="mb-4 size-6 text-brand" />
                <h3 className="font-sans font-medium">{s.title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Privacy */}
      <section>
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-20 sm:px-6 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-sm font-medium text-brand">Private by design</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight">Your images never leave your device</h2>
            <p className="mt-4 text-muted-foreground">
              ImagePress is a static web app. Images are decoded and encoded by your own browser, so family photos, client
              work and unreleased product shots stay on your computer. There is no backend, no database, no account and no
              analytics. Re-encoding also strips camera and location metadata.
            </p>
            <Button asChild variant="link" className="mt-2 px-0">
              <Link href="/privacy/">
                Read the privacy policy <ArrowRight />
              </Link>
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { icon: Lock, t: "No uploads", d: "Files are read locally with the File API." },
              { icon: Zap, t: "No waiting", d: "No upload queue and no download queue. Just your own processor." },
              { icon: ShieldCheck, t: "No account", d: "Nothing to sign up for, nothing to leak." },
              { icon: FileImage, t: "Originals untouched", d: "Results are new files. Your sources are never modified." },
            ].map((x) => (
              <div key={x.t} className="rounded-xl border p-5">
                <x.icon className="mb-3 size-5 text-brand" />
                <div className="font-medium">{x.t}</div>
                <div className="mt-1 text-sm text-muted-foreground">{x.d}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ teaser */}
      <section className="border-t bg-muted/30">
        <div className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
          <h2 className="text-center text-3xl font-bold tracking-tight">Common questions</h2>
          <dl className="mt-10 space-y-6">
            {faqs.slice(0, 4).map((f) => (
              <div key={f.q} className="rounded-xl border bg-background p-5">
                <dt className="font-medium">{f.q}</dt>
                <dd className="mt-2 text-sm text-muted-foreground">{f.a}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-8 text-center">
            <Button asChild variant="outline">
              <Link href="/faq/">
                See all questions <ArrowRight />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="border-t">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-5 px-4 py-20 text-center sm:px-6">
          <h2 className="text-3xl font-bold tracking-tight text-balance">Ready to put your images on a diet?</h2>
          <p className="max-w-lg text-muted-foreground">Add a batch or explore with the samples. It takes seconds and costs nothing.</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button asChild size="lg" className={brandButton}>
              <Link href="/compress/">
                Compress images <ArrowRight />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-11 px-5 text-base">
              <Link href="/compress/?sample=1">Try with sample images</Link>
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
