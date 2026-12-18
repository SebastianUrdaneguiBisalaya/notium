function block(event: DragEvent): void {
  if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
}

/**
 * A file dropped outside the editor would otherwise replace the app with the file.
 */
export function blockFileDrops(target: Window): void {
  target.addEventListener("dragover", block);
  target.addEventListener("drop", block);
}
