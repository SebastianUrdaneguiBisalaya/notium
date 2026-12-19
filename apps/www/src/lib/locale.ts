import { headers } from "next/headers";
import { systemLocale } from "@notium/i18n";

export async function requestLocale() {
  const headerList = await headers();
  const languages = (headerList.get("accept-language") ?? "en")
    .split(",")
    .map((language) => language.split(";")[0]?.trim() ?? "");
  return systemLocale(languages);
}
