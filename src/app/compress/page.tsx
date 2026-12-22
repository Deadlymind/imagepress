import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Compress, resize and convert images",
  description: "Drop in a batch of images and compress, resize or convert them in your browser. Pick a quality or a target file size, compare before and after, and download a ZIP.",
  alternates: { canonical: "/compress/" },
};

export default function CompressPage() {
  return (
    <div className="wrap page">
      <h1 className="pressed">Compress, resize and convert images</h1>
    </div>
  );
}
