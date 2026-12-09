import type { MetadataRoute } from "next";

/** PTM is a private workspace app: nothing in it is meant for search engines. */
export default function robots(): MetadataRoute.Robots {
  return { rules: { userAgent: "*", disallow: "/" } };
}
