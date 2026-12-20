import { useTranslation } from "@notium/i18n/react";
import { Board, card, edge } from "./board";

export function FeatureBoard() {
  const t = useTranslation();
  const nodes = [
    card("group", -20, -30, 260, 270, {
      kind: "group",
      title: t("www.mock.canvas.group"),
    }),
    card("note", 0, 0, 220, 130, {
      kind: "note",
      title: t("www.app.note"),
      body: t("www.app.folder"),
    }),
    card("text", 0, 160, 220, 60, {
      kind: "text",
      title: t("www.mock.canvas.card"),
      color: "#eab308",
    }),
    card("api", 330, 10, 230, 100, {
      kind: "note",
      title: t("www.app.api"),
      body: "GET /projects",
      color: "#06b6d4",
    }),
    card("link", 330, 170, 230, 44, { kind: "link", title: "https://docs.rs/turso" }),
  ];

  return <Board nodes={nodes} edges={[edge("note", "api"), edge("text", "link")]} />;
}
