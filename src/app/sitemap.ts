import type { MetadataRoute } from "next";
import { loadServices } from "@/lib/db";
import { SITE_URL } from "@/lib/site-url";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const services = await loadServices().catch(() => []);
  const routes = ["", "/services", "/about", "/contact"];

  return [
    ...routes.map((route) => ({
      url: `${SITE_URL}${route}`,
      lastModified: new Date(),
    })),
    ...services.map((service) => ({
      url: `${SITE_URL}/services/${service.id}`,
      lastModified: new Date(),
    })),
  ];
}
