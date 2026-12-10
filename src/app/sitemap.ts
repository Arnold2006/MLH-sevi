import type { MetadataRoute } from "next";
import { loadServices } from "@/lib/db";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const services = await loadServices().catch(() => []);
  const routes = ["", "/services", "/about", "/contact"];

  return [
    ...routes.map((route) => ({
      url: `${siteUrl}${route}`,
      lastModified: new Date(),
    })),
    ...services.map((service) => ({
      url: `${siteUrl}/services/${service.id}`,
      lastModified: new Date(),
    })),
  ];
}
