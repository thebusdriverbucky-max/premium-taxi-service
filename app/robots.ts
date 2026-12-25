import { MetadataRoute } from "next";
import { getAppBaseUrl } from "@/lib/app-url";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getAppBaseUrl();
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // /_next stays open: search engines need the styles and scripts to see the page.
      disallow: ["/admin", "/api", "/dashboard"],
    },
    ...(baseUrl ? { sitemap: `${baseUrl}/sitemap.xml` } : {}),
  };
}
