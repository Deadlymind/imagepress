import type { MetadataRoute } from "next";
import { appManifest } from "@/kit/manifest";
import { siteConfig } from "@/lib/site";

export const dynamic = "force-static";

export default function manifest(): MetadataRoute.Manifest {
  return appManifest("imagepress", { description: siteConfig.description, themeColor: "#36424f", backgroundColor: "#e6eaee" });
}
