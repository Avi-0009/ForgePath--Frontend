import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import ts from "typescript";
// Initialize toast's server-safe entry before providing the storage-only window.
import "react-hot-toast";

// Transpile the actual stores in memory with the existing TypeScript dependency.
// Node 24 runs these tests without a browser, generated files, or new packages.
const sourceRoot = new URL("../src/", import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.startsWith(sourceRoot) && specifier.startsWith(".")) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.startsWith(sourceRoot) && url.endsWith(".ts")) {
      return {
        format: "module", shortCircuit: true,
        source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
          compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
        }).outputText,
      };
    }
    return nextLoad(url, context);
  },
});

function memoryStorage() {
  const items = new Map();
  return {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => items.set(key, String(value)),
    removeItem: (key) => items.delete(key),
  };
}
Object.defineProperty(globalThis, "localStorage", { value: memoryStorage(), configurable: true });
Object.defineProperty(globalThis, "sessionStorage", { value: memoryStorage(), configurable: true });
Object.defineProperty(globalThis, "window", {
  value: {
    localStorage: globalThis.localStorage,
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => true,
  },
  configurable: true,
});
sessionStorage.setItem("forgepath-workspace", JSON.stringify({ state: { patchResult: { proposed_code: "old private source" } }, version: 0 }));

const { useAuthStore } = await import("../src/store/useAuthStore.ts");
const { useWorkspaceStore, createWorkspaceRequestGuard } = await import("../src/store/useWorkspaceStore.ts");
const { getActiveProjectId, setActiveProjectId, getRememberedProjectId, getRestoreLastProject, setRestoreLastProject, forgetDeletedProject } = await import("../src/store/useActiveProjectId.ts");
const { createAccountQueryClient } = await import("../src/store/accountQueryClient.ts");
const { filterSavedFoldersForUser } = await import("../src/components/repositories/SavedFolderAccess.ts");
const alice = { id: "alice", name: "Alice", username: "alice", email: "alice@example.test" };
const bob = { ...alice, id: "bob", username: "bob" };
const privateState = {
  treeData: { name: "private-project" }, selectedFile: { name: "private.py" },
  reviewResult: { reviewed_code: "private source" },
  patchResult: { proposed_code: "private patch" }, selectedFinding: { title: "private finding" },
};
function assertEmpty() {
  for (const key of Object.keys(privateState)) assert.equal(useWorkspaceStore.getState()[key], null, key);
}
beforeEach(() => useAuthStore.getState().logout());

test("legacy browser cache is discarded without hydrating private results", () => {
  assert.equal(sessionStorage.getItem("forgepath-workspace"), null);
  assertEmpty();
});

test("logout clears every workspace field and does not persist source", () => {
  useAuthStore.getState().login(alice, "token-a");
  useWorkspaceStore.setState(privateState);
  useAuthStore.getState().logout();
  assertEmpty();
  assert.equal(sessionStorage.getItem("forgepath-workspace"), null);
  assert.equal(localStorage.getItem("forgepath-auth"), null);
  assert.equal(useAuthStore.getState().token, null);
  assert.equal(useAuthStore.getState().user, null);
});

test("direct account switch clears private data and invalidates old requests", () => {
  useAuthStore.getState().login(alice, "token-a");
  useWorkspaceStore.setState(privateState);
  const isCurrent = createWorkspaceRequestGuard();
  useAuthStore.getState().login(bob, "token-b");
  assertEmpty();
  assert.equal(isCurrent(), false);
});

test("same-account token refresh preserves workspace and outstanding requests", () => {
  useAuthStore.getState().login(alice, "token-a");
  useWorkspaceStore.setState(privateState);
  const isCurrent = createWorkspaceRequestGuard();
  useAuthStore.getState().login(alice, "refreshed-token");
  assert.equal(useWorkspaceStore.getState().patchResult, privateState.patchResult);
  assert.equal(isCurrent(), true);
});

test("late results cannot restore data after logout and same-account login", async () => {
  useAuthStore.getState().login(alice, "token-a");
  const isCurrent = createWorkspaceRequestGuard();
  let finish;
  const response = new Promise((resolve) => { finish = resolve; });
  const pending = response.then((patch) => {
    if (isCurrent()) useWorkspaceStore.getState().setPatchResult(patch);
  });
  useAuthStore.getState().logout();
  useAuthStore.getState().login(alice, "new-session");
  finish(privateState.patchResult);
  await pending;
  assertEmpty();
});

test("active project sessions persist independently for each account", () => {
  setActiveProjectId(alice.id, "project-alice");
  setActiveProjectId(bob.id, "project-bob");
  assert.equal(getActiveProjectId(alice.id), "project-alice");
  assert.equal(getActiveProjectId(bob.id), "project-bob");

  setActiveProjectId(alice.id, null);
  assert.equal(getActiveProjectId(alice.id), null);
  assert.equal(getActiveProjectId(bob.id), "project-bob");
  setActiveProjectId(bob.id, null);
});

test("query caches are physically separate across accounts", () => {
  const aliceCache = createAccountQueryClient();
  aliceCache.setQueryData(["private-projects"], ["alice-private-project"]);
  const bobCache = createAccountQueryClient();
  assert.equal(bobCache.getQueryData(["private-projects"]), undefined);
  assert.deepEqual(aliceCache.getQueryData(["private-projects"]), ["alice-private-project"]);
  aliceCache.clear();
  bobCache.clear();
});

test("remembered folder handles reject foreign and malformed ownership keys", () => {
  const handle = { name: "project" };
  const entries = [
    { id: "alice:project-a", userId: "alice", projectId: "project-a", folderName: "A", handle },
    { id: "bob:project-b", userId: "bob", projectId: "project-b", folderName: "B", handle },
    { id: "bob:project-c", userId: "alice", projectId: "project-c", folderName: "corrupt", handle },
  ];
  assert.deepEqual(
    filterSavedFoldersForUser(entries, "alice").map((entry) => entry.projectId),
    ["project-a"],
  );
});


test("authentication credentials are never persisted", () => {
  useAuthStore.getState().login(alice, "private-token");

  assert.equal(localStorage.getItem("forgepath-auth"), null);
  assert.equal(sessionStorage.getItem("forgepath-auth"), null);
  assert.equal(useAuthStore.getState().token, "private-token");
});

test("explicit logout prevents automatic session restoration", async () => {
  useAuthStore.getState().logout();

  useAuthStore.setState({
    isRestoringSession: true,
  });

  let calls = 0;

  await useAuthStore.getState().restoreSession(async () => {
    calls += 1;
    return { user: alice, token: "old-token" };
  });

  assert.equal(calls, 0);
  assert.equal(useAuthStore.getState().user, null);
  assert.equal(useAuthStore.getState().token, null);
  assert.equal(useAuthStore.getState().isRestoringSession, false);
});

test("a valid backend session is restored into memory", async () => {
  localStorage.removeItem("forgepath-signed-out");

  useAuthStore.setState({
    isRestoringSession: true,
  });

  await useAuthStore.getState().restoreSession(async () => ({
    user: alice,
    token: "restored-token",
  }));

  assert.equal(useAuthStore.getState().user.id, alice.id);
  assert.equal(useAuthStore.getState().token, "restored-token");
  assert.equal(useAuthStore.getState().isAuthenticated, true);
  assert.equal(useAuthStore.getState().isRestoringSession, false);
  assert.equal(localStorage.getItem("forgepath-auth"), null);
});

test("a failed session restoration leaves the user signed out", async () => {
  localStorage.removeItem("forgepath-signed-out");

  useAuthStore.setState({
    isRestoringSession: true,
  });

  await useAuthStore.getState().restoreSession(async () => {
    throw new Error("Session expired");
  });

  assert.equal(useAuthStore.getState().user, null);
  assert.equal(useAuthStore.getState().token, null);
  assert.equal(useAuthStore.getState().isAuthenticated, false);
  assert.equal(useAuthStore.getState().isRestoringSession, false);
});


test("concurrent session restoration uses only one request", async () => {
  localStorage.removeItem("forgepath-signed-out");

  useAuthStore.setState({
    isRestoringSession: true,
  });

  let calls = 0;

  const loadSession = async () => {
    calls += 1;

    return {
      user: alice,
      token: "restored-token",
    };
  };

  await Promise.all([
    useAuthStore.getState().restoreSession(loadSession),
    useAuthStore.getState().restoreSession(loadSession),
  ]);

  assert.equal(calls, 1);
  assert.equal(useAuthStore.getState().user.id, alice.id);
});

test("delayed session restoration cannot reverse logout", async () => {
  localStorage.removeItem("forgepath-signed-out");

  useAuthStore.setState({
    isRestoringSession: true,
  });

  let finish;

  const response = new Promise((resolve) => {
    finish = resolve;
  });

  const pending = useAuthStore
    .getState()
    .restoreSession(() => response);

  useAuthStore.getState().logout();

  finish({
    user: alice,
    token: "old-token",
  });

  await pending;

  assert.equal(useAuthStore.getState().user, null);
  assert.equal(useAuthStore.getState().token, null);
  assert.equal(
    useAuthStore.getState().isAuthenticated,
    false,
  );
});

test("delayed session restoration cannot overwrite a new account", async () => {
  localStorage.removeItem("forgepath-signed-out");

  useAuthStore.setState({
    isRestoringSession: true,
  });

  let finish;

  const response = new Promise((resolve) => {
    finish = resolve;
  });

  const pending = useAuthStore
    .getState()
    .restoreSession(() => response);

  useAuthStore.getState().login(bob, "token-b");

  finish({
    user: alice,
    token: "old-token-a",
  });

  await pending;

  assert.equal(useAuthStore.getState().user.id, bob.id);
  assert.equal(useAuthStore.getState().token, "token-b");
});

test("failed session restoration cannot clear a newer login", async () => {
  localStorage.removeItem("forgepath-signed-out");

  useAuthStore.setState({
    isRestoringSession: true,
  });

  let fail;

  const response = new Promise((_, reject) => {
    fail = reject;
  });

  const pending = useAuthStore
    .getState()
    .restoreSession(() => response);

  useAuthStore.getState().login(bob, "token-b");

  fail(new Error("Previous session expired"));

  await pending;

  assert.equal(useAuthStore.getState().user.id, bob.id);
  assert.equal(useAuthStore.getState().token, "token-b");
  assert.equal(
    useAuthStore.getState().isAuthenticated,
    true,
  );
});

test("active project is cleared on logout and remembered ID does not activate it by default", () => {
  setRestoreLastProject(alice.id, false);
  setRestoreLastProject(bob.id, false);
  useAuthStore.getState().login(alice, "token-a");
  setActiveProjectId(alice.id, "project-startup");
  useAuthStore.getState().logout();
  assert.equal(getActiveProjectId(alice.id), null);
  assert.equal(getRememberedProjectId(alice.id), "project-startup");
  assert.equal(getRestoreLastProject(alice.id), false);
  setRestoreLastProject(alice.id, true);
  assert.equal(getRestoreLastProject(alice.id), true);
  assert.equal(getRestoreLastProject(bob.id), false);
  useAuthStore.getState().login(alice, "new-token");
  assert.equal(getActiveProjectId(alice.id), null);
  forgetDeletedProject(alice.id, "project-startup");
  assert.equal(getRememberedProjectId(alice.id), null);
  setRestoreLastProject(alice.id, false);
});

test("deleting one project leaves another active project and remembered ID intact", () => {
  useAuthStore.getState().login(alice, "token-a");
  setActiveProjectId(alice.id, "keep-project");
  forgetDeletedProject(alice.id, "other-project");
  assert.equal(getActiveProjectId(alice.id), "keep-project");
  assert.equal(getRememberedProjectId(alice.id), "keep-project");
  forgetDeletedProject(alice.id, "keep-project");
  assert.equal(getActiveProjectId(alice.id), null);
  assert.equal(getRememberedProjectId(alice.id), null);
});
