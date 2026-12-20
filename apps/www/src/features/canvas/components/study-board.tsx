import { Position } from "@xyflow/react";
import { useTranslation } from "@notium/i18n/react";
import { Board, card, edge } from "./board";

const color = {
  red: "#ef4444",
  orange: "#f97316",
  yellow: "#eab308",
  green: "#22c55e",
  cyan: "#06b6d4",
  purple: "#a855f7",
};

const { Top, Bottom, Right, Left } = Position;

/** The exam notes of a software engineering student, laid out on one canvas. */
export function StudyBoard() {
  const t = useTranslation();
  const nodes = [
    card("requirements", 0, 0, 260, 330, {
      kind: "group",
      title: t("www.study.requirements"),
      color: color.cyan,
    }),
    card("design", 350, 0, 520, 330, {
      kind: "group",
      title: t("www.study.design"),
      color: color.purple,
    }),
    card("data", 0, 390, 260, 360, {
      kind: "group",
      title: t("www.study.data"),
      color: color.green,
    }),
    card("testing", 350, 390, 520, 360, {
      kind: "group",
      title: t("www.study.testing"),
      color: color.orange,
    }),
    card("stories", 20, 20, 220, 130, {
      kind: "note",
      title: t("www.study.stories"),
      body: t("www.study.storiesBody"),
      color: color.cyan,
    }),
    card("quality", 20, 170, 220, 70, {
      kind: "text",
      title: t("www.study.quality"),
      color: color.yellow,
    }),
    card("cases", 20, 255, 220, 60, { kind: "text", title: t("www.study.cases") }),
    card("layers", 370, 20, 220, 110, {
      kind: "note",
      title: t("www.study.layers"),
      body: t("www.study.layersBody"),
      color: color.purple,
    }),
    card("solid", 630, 20, 220, 130, {
      kind: "note",
      title: t("www.study.solid"),
      body: t("www.study.solidBody"),
      color: color.cyan,
    }),
    card("patterns", 370, 200, 220, 80, {
      kind: "text",
      title: t("www.study.patterns"),
      color: color.green,
    }),
    card("cohesion", 630, 210, 220, 60, {
      kind: "text",
      title: t("www.study.cohesion"),
      color: color.orange,
    }),
    card("exam", 630, 610, 220, 70, {
      kind: "text",
      title: t("www.study.exam"),
      color: color.red,
    }),
    card("model", 20, 420, 220, 130, {
      kind: "note",
      title: t("www.study.model"),
      body: t("www.study.modelBody"),
      color: color.green,
    }),
    card("query", 20, 580, 220, 150, {
      kind: "note",
      title: t("www.study.query"),
      body: "SELECT name\nFROM student\nJOIN enrollment\nUSING (student_id);",
    }),
    card("pyramid", 370, 430, 220, 80, {
      kind: "text",
      title: t("www.study.pyramid"),
      color: color.red,
    }),
    card("pipeline", 630, 430, 220, 100, {
      kind: "note",
      title: t("www.study.pipeline"),
      body: "lint → test → build → deploy",
      color: color.cyan,
    }),
    card("link", 370, 580, 220, 44, {
      kind: "link",
      title: "https://refactoring.guru",
    }),
  ];
  const edges = [
    edge("stories", "layers"),
    edge("layers", "solid"),
    edge("pipeline", "exam", Bottom, Top),
    edge("layers", "patterns", Bottom, Top),
    edge("solid", "cohesion", Bottom, Top),
    edge("patterns", "model", Bottom, Top, t("www.study.persists")),
    edge("model", "query", Bottom, Top),
    edge("query", "pyramid", Right, Left, t("www.study.verifies")),
    edge("pyramid", "pipeline"),
  ];

  return <Board nodes={nodes} edges={edges} />;
}
