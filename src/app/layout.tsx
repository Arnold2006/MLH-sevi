import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { loadSite } from "@/lib/db";
import { SITE_URL } from "@/lib/site-url";

export const dynamic = "force-dynamic";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export async function generateMetadata(): Promise<Metadata> {
  const site = await loadSite();
  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: `${site.businessName} | ${site.tagline}`,
      template: `%s | ${site.businessName}`,
    },
    description: site.heroSubtext,
  };
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="da" className={inter.variable}>
      <body className="flex min-h-screen flex-col">{children}</body>
    </html>
  );
}
