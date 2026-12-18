import assert from "node:assert/strict";
import { test } from "node:test";
import { ipcErrorMessage, systemLanguage } from "../src/lib/ipc-errors";

test("known error codes are translated without displaying internal IPC details", () => {
  const error = { code: "database", detail: "SQL /private/internal/path" };
  assert.equal(
    ipcErrorMessage(error, "en"),
    "The local database operation failed. Please try again.",
  );
  assert.equal(
    ipcErrorMessage({ code: "invalidTitle" }, "es"),
    "Introduce un título válido.",
  );
});

test("unexpected rejection values receive a fallback instead of crashing the error handler", () => {
  for (const error of [
    undefined,
    null,
    42,
    "native error",
    new Error("native error"),
    {},
    { code: "toString" },
    { code: 1 },
  ]) {
    assert.equal(ipcErrorMessage(error, "en"), "Something went wrong. Please try again.");
  }
});

test("system language respects supported language order and falls back to English", () => {
  assert.equal(systemLanguage(["fr-FR", "es-PE", "en-US"]), "es");
  assert.equal(systemLanguage(["en-GB", "es"]), "en");
  assert.equal(systemLanguage([]), "en");
  assert.equal(systemLanguage(["ja"]), "en");
});
