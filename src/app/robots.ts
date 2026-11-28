import type { MetadataRoute } from "next";

const SITE_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://tasklyn.com.do").replace(/\/$/, "");

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: "/",
        // Authenticated app and APIs are not useful in search results.
        disallow: ["/api/", "/dashboard", "/lists/", "/teams/", "/profile", "/settings", "/invite/", "/admin/", "/checkout"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
