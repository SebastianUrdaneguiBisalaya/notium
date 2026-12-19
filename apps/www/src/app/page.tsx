import { Landing } from "../features/landing/components/landing";
import { StructuredData } from "../features/seo/components/structured-data";
import { requestLocale } from "../lib/locale";

export default async function Home() {
  const locale = await requestLocale();
  return (
    <>
      <StructuredData locale={locale} />
      <Landing locale={locale} />
    </>
  );
}
