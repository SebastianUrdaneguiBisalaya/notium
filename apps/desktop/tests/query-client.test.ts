import { onlineManager, QueryObserver } from "@tanstack/react-query";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Preferences_Serialize } from "@notium/ipc";
import { preferencesKey, preferencesMutationOptions } from "../src/lib/preferences";
import { createAppQueryClient } from "../src/lib/query-client";
import type { QueryNotification } from "../src/lib/query-client";

function setup() {
  const notifications: QueryNotification[] = [];
  const client = createAppQueryClient({
    language: () => "en",
    notify: (notification) => notifications.push(notification),
  });
  return { client, notifications };
}

test("shared query observers and retries produce one toast, but a later failure can notify", async () => {
  const { client, notifications } = setup();
  const error = { code: "database", detail: "internal database detail" };
  let attempts = 0;
  const options = {
    queryKey: ["shared"],
    enabled: false,
    retry: 2,
    retryDelay: 0,
    queryFn: async () => {
      attempts++;
      throw error;
    },
  };
  const first = new QueryObserver(client, options);
  const second = new QueryObserver(client, options);
  const unsubscribeFirst = first.subscribe(() => {});
  const unsubscribeSecond = second.subscribe(() => {});
  try {
    const results = await Promise.allSettled([
      first.refetch({ throwOnError: true }),
      second.refetch({ throwOnError: true }),
    ]);
    assert.ok(results.every((result) => result.status === "rejected"));
    assert.equal(attempts, 3);
    assert.equal(notifications.length, 1);
    assert.equal(first.getCurrentResult().error, error);
    assert.equal(second.getCurrentResult().error, error);

    await assert.rejects(
      first.refetch({ throwOnError: true }),
      (reason: unknown) => reason === error,
    );
    assert.equal(attempts, 6);
    assert.equal(notifications.length, 2);
    assert.notEqual(notifications[0]?.id, notifications[1]?.id);
  } finally {
    unsubscribeFirst();
    unsubscribeSecond();
    client.clear();
  }
});

test("a failed mutation notifies globally once after retries and retains the original rejection", async () => {
  const { client, notifications } = setup();
  const error = { code: "revisionConflict", detail: 2 };
  let attempts = 0;
  let localErrors = 0;
  const mutation = client.getMutationCache().build(client, {
    mutationFn: async () => {
      attempts++;
      throw error;
    },
    retry: 1,
    retryDelay: 0,
    meta: { successMessage: { en: "Saved", es: "Guardado" } },
    onError: () => {
      localErrors++;
    },
  });
  try {
    await assert.rejects(
      mutation.execute(undefined),
      (reason: unknown) => reason === error,
    );
    assert.equal(attempts, 2);
    assert.equal(localErrors, 1);
    assert.equal(mutation.state.status, "error");
    assert.equal(mutation.state.error, error);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0]?.type, "error");
  } finally {
    client.clear();
  }
});

test("local IPC reads and writes execute while the device is offline", async () => {
  const { client, notifications } = setup();
  onlineManager.setOnline(false);
  try {
    const data = await client.fetchQuery({
      queryKey: ["offline"],
      queryFn: async () => "local data",
    });
    const mutation = client
      .getMutationCache()
      .build(client, { mutationFn: async () => "local write" });
    assert.equal(data, "local data");
    assert.equal(await mutation.execute(undefined), "local write");
    assert.equal(notifications.length, 0);
  } finally {
    onlineManager.setOnline(true);
    client.clear();
  }
});

test("a successful write updates the preference cache without another read and opts into its own toast", async () => {
  const { client, notifications } = setup();
  const saved: Preferences_Serialize = {
    language: "es",
    themeMode: "dark",
    timeZone: "America/Lima",
    palette: "default",
    updatedAt: "2026-12-18T00:00:00Z",
  };
  const mutation = client.getMutationCache().build(client, {
    ...preferencesMutationOptions(client, {
      en: "Preferences saved.",
      es: "Preferencias guardadas.",
    }),
    mutationFn: async () => saved,
  });
  try {
    await mutation.execute(saved);
    assert.equal(client.getQueryData(preferencesKey), saved);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0]?.type, "success");
    assert.equal(notifications[0]?.title, "Preferences saved.");
  } finally {
    client.clear();
  }
});

test("notification language resolves when the failure happens", async () => {
  const notifications: QueryNotification[] = [];
  const client = createAppQueryClient({
    language: () => "es",
    notify: (notification) => notifications.push(notification),
  });
  try {
    await assert.rejects(
      client.fetchQuery({
        queryKey: ["spanish"],
        queryFn: async () => {
          throw { code: "invalidTimeZone" };
        },
      }),
    );
    assert.equal(notifications[0]?.title, "Elige una zona horaria IANA válida.");
  } finally {
    client.clear();
  }
});

test("a failing local success callback does not produce a premature success notification", async () => {
  const { client, notifications } = setup();
  const mutation = client.getMutationCache().build(client, {
    mutationFn: async () => "saved",
    meta: { successMessage: { en: "Saved", es: "Guardado" } },
    onSuccess: () => {
      throw new Error("cache update failed");
    },
  });
  try {
    await assert.rejects(mutation.execute(undefined));
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0]?.type, "error");
  } finally {
    client.clear();
  }
});
