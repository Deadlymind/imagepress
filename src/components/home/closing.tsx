"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ACCEPT_ATTR } from "@/lib/image/formats";
import { closePress } from "@/lib/image/press-once";
import { detectEncoderSupport } from "@/lib/image/support";
import type { EncoderSupport } from "@/lib/image/types";
import { setPendingFiles } from "@/lib/pending-files";

/** The plain facts, and the way in once more. */
export function Closing() {
  const router = useRouter();
  const field = useRef<HTMLInputElement>(null);
  const [support, setSupport] = useState<EncoderSupport | null>(null);

  useEffect(() => {
    let active = true;
    void detectEncoderSupport().then((found) => {
      if (active) setSupport(found);
    });
    return () => {
      active = false;
      // The last section of the page to go also ends the workers of the others.
      closePress();
    };
  }, []);

  return (
    <section className="closing" aria-labelledby="closing-title">
      <div className="wrap closing-grid">
        <div>
          <h2 id="closing-title" className="pressed h2">
            Put a whole folder under it
          </h2>
          <div className="closing-doors">
            <button type="button" className="btn btn-red btn-big" onClick={() => field.current?.click()}>
              Press your own images
            </button>
            <Link href="/compress/">Look around with three samples first</Link>
          </div>
          <input
            ref={field}
            type="file"
            hidden
            multiple
            accept={ACCEPT_ATTR}
            aria-label="Press your own images"
            onChange={(event) => {
              const files = [...(event.currentTarget.files ?? [])];
              if (!files.length) return;
              setPendingFiles(files);
              router.push("/compress/");
            }}
          />
        </div>
        <dl className="specs">
          <div>
            <dt>Opens</dt>
            <dd>JPEG, PNG, WebP, AVIF, GIF, BMP and SVG</dd>
          </div>
          <div>
            <dt>Writes</dt>
            <dd>{support?.avif === false ? "JPEG, PNG and WebP. This browser cannot write AVIF." : support?.avif ? "JPEG, PNG, WebP and AVIF" : "JPEG, PNG and WebP, and AVIF where the browser can"}</dd>
          </div>
          <div>
            <dt>Takes</dt>
            <dd>Up to 100 MB per file, and as many files as your device has memory for</dd>
          </div>
          <div>
            <dt>Costs</dt>
            <dd>Nothing. No account, no watermark, no daily limit</dd>
          </div>
          <div>
            <dt>Sends away</dt>
            <dd>Nothing. Once it is open, it works without a connection</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
