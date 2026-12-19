export const notes = [
  { id: "adr", title: "www.app.note", body: "www.app.noteMarkdown" },
  { id: "debug", title: "www.app.debug", body: "www.app.debugMarkdown" },
  { id: "api", title: "www.app.api", body: "www.app.apiMarkdown" },
  { id: "release", title: "www.app.release", body: "www.app.releaseMarkdown" },
  { id: "snippets", title: "www.app.snippets", body: "www.app.snippetsMarkdown" },
  { id: "standup", title: "www.app.standup", body: "www.app.standupMarkdown" },
] as const;

export type Note = (typeof notes)[number];
