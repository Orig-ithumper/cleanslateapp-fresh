import type { MetadataRoute } from "next";
import { siteOrigin } from "../lib/site";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/", "/checkout", "/confirmation", "/pay", "/intake/received", "/founder"],
    },
    sitemap: `${siteOrigin()}/sitemap.xml`,
  };
}
