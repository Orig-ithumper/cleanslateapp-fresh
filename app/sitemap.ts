import type { MetadataRoute } from "next";
import { siteOrigin } from "../lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const origin = siteOrigin();
  const paths = ["", "/disclaimer", "/terms", "/privacy", "/state-status"];
  return paths.map((path) => ({
    url: `${origin}${path}`,
    changeFrequency: "monthly",
    priority: path === "" ? 1 : 0.4,
  }));
}
