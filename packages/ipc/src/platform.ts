/** Tauri features that have no generated command. */
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";

/** Asks for one file and returns its path, or `null` if the dialog is dismissed. */
export const pickFile = (): Promise<string | null> =>
  open({ multiple: false, directory: false });

/** The URL through which the webview can load a file the app allows. */
export const fileUrl = (path: string): string => convertFileSrc(path);
