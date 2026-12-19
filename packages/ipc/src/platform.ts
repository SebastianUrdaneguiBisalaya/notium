/** Tauri features that have no generated command. */
import { getVersion } from "@tauri-apps/api/app";
import { Channel, convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { commands } from "./bindings";
import type { DownloadProgress } from "./bindings";

/** The version running now. */
export const appVersion = (): Promise<string> => getVersion();

/** Installs the version found by the last check, then restarts the app. */
export function installUpdate(onProgress: (progress: DownloadProgress) => void) {
  const channel = new Channel<DownloadProgress>();
  channel.onmessage = onProgress;
  return commands.installUpdate(channel);
}

/** Asks for one file and returns its path, or `null` if the dialog is dismissed. */
export const pickFile = (): Promise<string | null> =>
  open({ multiple: false, directory: false });

/** Asks for files with one of the extensions; empty if the dialog is dismissed. */
export const pickFiles = async (name: string, extensions: string[]): Promise<string[]> =>
  (await open({
    multiple: true,
    directory: false,
    filters: [{ name, extensions }],
  })) ?? [];

/** Asks for a directory, or returns `null` if the dialog is dismissed. */
export const pickDirectory = (): Promise<string | null> =>
  open({ multiple: false, directory: true });

/** The URL through which the webview can load a file the app allows. */
export const fileUrl = (path: string): string => convertFileSrc(path);

/** Opens a web or mail address in the system's app for it. Rejects other schemes. */
export const openLink = (url: string): Promise<void> => openUrl(url);
