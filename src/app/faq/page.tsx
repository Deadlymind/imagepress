import type { Metadata } from "next";
import Link from "next/link";
import { faq } from "@/lib/faq";

export const metadata: Metadata = {
  title: "Frequently asked questions",
  description: "Answers about ImagePress, the free in-browser image compressor: privacy, supported formats, target file size, PNG compression, transparency, metadata and batch limits.",
  alternates: { canonical: "/faq/" },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: faq.flatMap(({ questions }) => questions).map(({ q, a }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })),
};

export default function FaqPage() {
  return (
    <div className="page wrap">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <header className="page-head">
        <h1 className="pressed">Frequently asked questions</h1>
      </header>
      <div className="faq">
        <nav className="faq-index" aria-label="Groups of questions">
          {faq.map(({ id, title }) => (
            <a key={id} href={`#${id}`}>
              {title}
            </a>
          ))}
          <Link className="btn btn-red" href="/compress/">
            Open the compressor
          </Link>
        </nav>
        <div>
          {faq.map(({ id, title, questions }) => (
            <section key={id} id={id} className="faq-group" aria-labelledby={`${id}-title`}>
              <h2 id={`${id}-title`} className="h3">
                {title}
              </h2>
              {questions.map(({ q, a }) => (
                <details key={q}>
                  <summary>{q}</summary>
                  <p>{a}</p>
                </details>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
