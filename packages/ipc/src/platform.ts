/** Tauri features that have no generated command. */
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";

/** Asks for one file and returns its path, or `null` if the dialog is dismissed. */
export const pickFile = (): Promise<string | null> =>
  open({ multiple: false, directory: false });

/** The URL through which the webview can load a file the app allows. */
export const fileUrl = (path: string): string => convertFileSrc(path);

/** Opens a web or mail address in the system's app for it. Rejects other schemes. */
export const openLink = (url: string): Promise<void> => openUrl(url);
