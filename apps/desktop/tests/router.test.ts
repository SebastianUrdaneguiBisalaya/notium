import { createMemoryHistory } from "@tanstack/react-router";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createAppRouter } from "../src/router";

test("Home and onboarding share the root and can be opened directly or navigated between", async () => {
  const router = createAppRouter(
    createMemoryHistory({ initialEntries: ["/onboarding"] }),
  );
  await router.load();
  assert.equal(router.state.location.pathname, "/onboarding");
  assert.deepEqual(
    router.state.matches.map((match) => match.routeId),
    ["__root__", "/onboarding"],
  );
  router.history.push("/");
  await router.load();
  assert.equal(router.state.location.pathname, "/");
  router.history.push("/onboarding");
  await router.load();
  assert.equal(router.state.location.pathname, "/onboarding");
  router.history.back();
  await router.load();
  assert.equal(router.state.location.pathname, "/");
  router.history.forward();
  await router.load();
  assert.equal(router.state.location.pathname, "/onboarding");
});
