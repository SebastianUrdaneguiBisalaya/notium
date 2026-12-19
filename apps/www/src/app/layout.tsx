import type { Metadata, Viewport } from "next";
import { translate } from "@notium/i18n";
import { authorWebsite, siteUrl } from "../lib/links";
import { requestLocale } from "../lib/locale";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await requestLocale();
  const title = translate(locale, "www.meta.title");
  const description = translate(locale, "www.meta.description");
  return {
    metadataBase: new URL(siteUrl),
    title,
    description,
    applicationName: "Notium",
    authors: [{ name: "Sebastian Urdanegui Bisalaya", url: authorWebsite }],
    creator: "Sebastian Urdanegui Bisalaya",
    category: "productivity",
    alternates: { canonical: "/" },
    robots: {
      index: true,
      follow: true,
      googleBot: { "max-image-preview": "large", "max-snippet": -1 },
    },
    openGraph: {
      type: "website",
      url: "/",
      siteName: "Notium",
      locale: locale === "es" ? "es_ES" : "en_US",
      title,
      description,
    },
    twitter: { card: "summary_large_image", title, description },
  };
}

export const viewport: Viewport = { themeColor: "#ffffff" };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await requestLocale();
  return (
    <html lang={locale} className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
