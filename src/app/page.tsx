import { statSync } from "node:fs";
import { Closing } from "@/components/home/closing";
import { Contest } from "@/components/home/contest";
import { Luggage } from "@/components/home/luggage";
import { Spread } from "@/components/home/spread";
import { PressHouse } from "@/components/press/press-house";
import { siteConfig } from "@/lib/site";

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: siteConfig.name,
  applicationCategory: "MultimediaApplication",
  operatingSystem: "Any (web browser)",
  description: siteConfig.description,
  url: siteConfig.url,
  offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
};

export default function HomePage() {
  // The real weight of the photo on the press, read while the page is built.
  const { size } = statSync("public/samples/fjord-cabins.jpg");
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <PressHouse before={size}>
        <Contest />
        <Luggage />
        <Spread />
        <Closing />
      </PressHouse>
    </>
  );
}
