import { Landing } from "../features/landing/components/landing";
import { requestLocale } from "../lib/locale";

export default async function Home() {
  return <Landing locale={await requestLocale()} />;
}
