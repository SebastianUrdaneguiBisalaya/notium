import type { MetadataRoute } from "next";
import { translate } from "@notium/i18n";
import { requestLocale } from "../lib/locale";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const locale = await requestLocale();
  return {
    name: "Notium",
    short_name: "Notium",
    description: translate(locale, "www.meta.description"),
    start_url: "/",
    display: "browser",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [{ src: "/icon.png", sizes: "512x512", type: "image/png" }],
  };
}
