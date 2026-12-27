import type { MetadataRoute } from "next";

// The address of the site is only known when it runs.
export const dynamic = "force-dynamic";

const robots = (): MetadataRoute.Robots => ({
  rules: { userAgent: "*", allow: "/" },
  sitemap: `${process.env.APP_URL}/sitemap.xml`,
});
export default robots;
