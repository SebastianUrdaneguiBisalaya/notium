import { translate } from "@notium/i18n";
import type { Locale, MessageKey } from "@notium/i18n";
import type {
  AttachmentError,
  CanvasError,
  DocumentError,
  ExportError,
  ImportError,
  MaintenanceError,
  PreferencesError,
  SearchError,
  WorkspaceError,
} from "@notium/ipc";

type IpcError =
  | AttachmentError
  | CanvasError
  | DocumentError
  | ExportError
  | ImportError
  | MaintenanceError
  | PreferencesError
  | SearchError
  | WorkspaceError;

const errorKeys = {
  attachmentNotFound: "errors.attachmentNotFound",
  canvasNotFound: "errors.canvasNotFound",
  cardNotFound: "errors.cardNotFound",
  database: "errors.database",
  destinationUnavailable: "errors.destinationUnavailable",
  documentNotFound: "errors.documentNotFound",
  folderCycle: "errors.folderCycle",
  folderNotFound: "errors.folderNotFound",
  inUse: "errors.inUse",
  invalidCanvas: "errors.invalidCanvas",
  invalidContent: "errors.invalidContent",
  invalidName: "errors.invalidName",
  invalidNote: "errors.invalidNote",
  invalidPalette: "errors.invalidPalette",
  invalidTimeZone: "errors.invalidTimeZone",
  invalidTitle: "errors.invalidTitle",
  invalidViewport: "errors.invalidViewport",
  locationUnavailable: "errors.locationUnavailable",
  notInTrash: "errors.notInTrash",
  parentUnavailable: "errors.parentUnavailable",
  revisionConflict: "errors.revisionConflict",
  revisionLimitReached: "errors.revisionLimitReached",
  revisionNotFound: "errors.revisionNotFound",
  saveInterrupted: "errors.saveInterrupted",
  sourceUnavailable: "errors.sourceUnavailable",
  storage: "errors.storage",
  unsupportedImport: "errors.unsupportedImport",
  workspaceNotFound: "errors.workspaceNotFound",
} satisfies Record<IpcError["code"], MessageKey>;

function isErrorCode(value: string): value is keyof typeof errorKeys {
  return Object.hasOwn(errorKeys, value);
}

/** Converts an untrusted rejection into a typed, localized error message. */
export function ipcErrorMessage(error: unknown, locale: Locale): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    isErrorCode(error.code)
  ) {
    return translate(locale, errorKeys[error.code]);
  }
  return translate(locale, "errors.unexpected");
}
