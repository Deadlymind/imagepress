import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: { absolute: "Page not found · ImagePress" }, robots: { index: false } };

export default function NotFound() {
  return (
    <div className="page wrap lost">
      <h1 className="pressed">This page could not be found</h1>
      <p className="lead">The link may be broken, or the page may have moved.</p>
      <p className="closing-doors">
        <Link className="btn btn-red" href="/compress/">
          Open the compressor
        </Link>
        <Link href="/">Home</Link>
      </p>
    </div>
  );
}
