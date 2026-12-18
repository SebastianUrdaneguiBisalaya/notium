import type {
  AttachmentError,
  CanvasError,
  DocumentError,
  ExportError,
  ImportError,
  Language,
  MaintenanceError,
  PreferencesError,
  SearchError,
  WorkspaceError,
} from "@notium/ipc";

/** Notification text resolved when an operation finishes. */
export type NotificationMessage = Readonly<Record<Language, string>>;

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

const messages = {
  attachmentNotFound: {
    en: "The attachment was not found.",
    es: "No se encontró el archivo adjunto.",
  },
  canvasNotFound: { en: "The canvas was not found.", es: "No se encontró el lienzo." },
  cardNotFound: { en: "The card was not found.", es: "No se encontró la tarjeta." },
  database: {
    en: "The local database operation failed. Please try again.",
    es: "La operación de la base de datos local falló. Inténtalo de nuevo.",
  },
  destinationUnavailable: {
    en: "The export destination is unavailable.",
    es: "El destino de exportación no está disponible.",
  },
  documentNotFound: {
    en: "The document was not found.",
    es: "No se encontró el documento.",
  },
  folderCycle: {
    en: "A folder cannot be moved into itself or one of its subfolders.",
    es: "No se puede mover una carpeta dentro de sí misma o de una de sus subcarpetas.",
  },
  folderNotFound: { en: "The folder was not found.", es: "No se encontró la carpeta." },
  inUse: {
    en: "The attachment is still in use.",
    es: "El archivo adjunto todavía está en uso.",
  },
  invalidCanvas: {
    en: "The imported canvas is invalid.",
    es: "El lienzo importado no es válido.",
  },
  invalidContent: {
    en: "The canvas content is invalid.",
    es: "El contenido del lienzo no es válido.",
  },
  invalidName: { en: "Enter a valid name.", es: "Introduce un nombre válido." },
  invalidNote: {
    en: "The imported note is invalid.",
    es: "La nota importada no es válida.",
  },
  invalidPalette: {
    en: "Choose a valid color palette.",
    es: "Elige una paleta de colores válida.",
  },
  invalidTimeZone: {
    en: "Choose a valid IANA time zone.",
    es: "Elige una zona horaria IANA válida.",
  },
  invalidTitle: { en: "Enter a valid title.", es: "Introduce un título válido." },
  invalidViewport: {
    en: "The canvas viewport is invalid.",
    es: "La vista del lienzo no es válida.",
  },
  locationUnavailable: {
    en: "The selected location is unavailable.",
    es: "La ubicación seleccionada no está disponible.",
  },
  notInTrash: {
    en: "This item is not in the trash.",
    es: "Este elemento no está en la papelera.",
  },
  parentUnavailable: {
    en: "The parent folder is unavailable.",
    es: "La carpeta de destino no está disponible.",
  },
  revisionConflict: {
    en: "This item has changed. Reload it before saving again.",
    es: "Este elemento cambió. Vuelve a cargarlo antes de guardar de nuevo.",
  },
  revisionLimitReached: {
    en: "The revision limit has been reached.",
    es: "Se alcanzó el límite de revisiones.",
  },
  revisionNotFound: {
    en: "The revision was not found.",
    es: "No se encontró la revisión.",
  },
  saveInterrupted: {
    en: "Saving was interrupted. Please try again.",
    es: "Se interrumpió el guardado. Inténtalo de nuevo.",
  },
  sourceUnavailable: {
    en: "The source file or folder is unavailable.",
    es: "El archivo o la carpeta de origen no está disponible.",
  },
  storage: {
    en: "The file operation failed. Please try again.",
    es: "La operación de archivos falló. Inténtalo de nuevo.",
  },
  unsupportedImport: {
    en: "This import format is not supported.",
    es: "Este formato de importación no es compatible.",
  },
  workspaceNotFound: {
    en: "The workspace was not found.",
    es: "No se encontró el espacio de trabajo.",
  },
} satisfies Record<IpcError["code"], NotificationMessage>;

const unexpected: NotificationMessage = {
  en: "Something went wrong. Please try again.",
  es: "Ocurrió un error. Inténtalo de nuevo.",
};

function isErrorCode(value: string): value is keyof typeof messages {
  return Object.hasOwn(messages, value);
}

/** Converts an untrusted IPC rejection into a user-facing message. */
export function ipcErrorMessage(error: unknown, language: Language): string {
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string" &&
    isErrorCode(error.code)
  ) {
    return messages[error.code][language];
  }
  return unexpected[language];
}

/** Picks the first supported system language, falling back to English. */
export function systemLanguage(languages: readonly string[]): Language {
  for (const language of languages) {
    const base = language.toLowerCase().split("-")[0];
    if (base === "en" || base === "es") return base;
  }
  return "en";
}
