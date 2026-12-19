import { translate } from "@notium/i18n";
import type { Locale } from "@notium/i18n";
import { authorWebsite, repository, siteUrl } from "../../../lib/links";

const questions = ["account", "storage", "sync", "leave", "cost"] as const;

/** Describes the app and its frequently asked questions to search engines. */
export function StructuredData({ locale }: { locale: Locale }) {
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "SoftwareApplication",
        name: "Notium",
        url: siteUrl,
        description: translate(locale, "www.meta.description"),
        applicationCategory: "ProductivityApplication",
        operatingSystem: "macOS, Windows",
        downloadUrl: `${siteUrl}/#download`,
        license: `${repository}/blob/main/LICENSE`,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        author: {
          "@type": "Person",
          name: "Sebastian Urdanegui Bisalaya",
          url: authorWebsite,
        },
      },
      {
        "@type": "FAQPage",
        inLanguage: locale,
        mainEntity: questions.map((id) => ({
          "@type": "Question",
          name: translate(locale, `www.faq.${id}.q`),
          acceptedAnswer: {
            "@type": "Answer",
            text: translate(locale, `www.faq.${id}.a`),
          },
        })),
      },
    ],
  };
  // Escaping "<" keeps the JSON from closing the script element.
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
