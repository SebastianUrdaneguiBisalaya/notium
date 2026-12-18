import { createContext } from "react";

/** The workspace of the open canvas, which its cards read from. */
export const CanvasWorkspace = createContext("");

/** The data format of a note or canvas dragged from the sidebar. */
export const libraryDragType = "application/x-notium-item";
