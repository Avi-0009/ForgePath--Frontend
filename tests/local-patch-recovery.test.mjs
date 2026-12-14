import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";

// Execute the real hashing, folder scanning and application code. Only the
// browser file handles, server authorization and snapshot upload are simulated.
const asModule = (code) => `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
const compile = (name) => ts.transpileModule(readFileSync(new URL(`../src/components/repositories/${name}.ts`, import.meta.url), "utf8"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const folderModule = asModule(compile("ReadOnlyFolder"));
const { readOnlyFolderFromFiles } = await import(folderModule);
const snapshotModule = asModule(compile("LocalSnapshot").replace('"./ReadOnlyFolder"', JSON.stringify(folderModule)));
const { collectLocalSnapshot, computeSnapshotSha256, sha256Text } = await import(snapshotModule);
const mockModule = asModule(`
  export const prepareProjectReviewTaskPatchApplication = (...args) => globalThis.__tl093.authorize(...args);
  export const uploadProjectSnapshot = (...args) => globalThis.__tl093.upload(...args);
  export const getSavedFolder = (...args) => globalThis.__tl093.folder(...args);
  export const requestFolderWritePermission = (...args) => globalThis.__tl093.permission(...args);
`);
const appSource = compile("LocalPatchApplication")
  .replaceAll('"../../Api/ProjectReviewTasks"', JSON.stringify(mockModule))
  .replaceAll('"../../Api/ProjectActivation"', JSON.stringify(mockModule))
  .replaceAll('"./SavedFolderAccess"', JSON.stringify(mockModule))
  .replaceAll('"./LocalSnapshot"', JSON.stringify(snapshotModule));
const { applyApprovedPatchToSavedFolder: apply, synchronizeManuallyAppliedPatch: synchronize } = await import(asModule(appSource));
const selected = (path, content = "x = 1\n") => Object.assign(new File([content], path.split("/").at(-1)), { webkitRelativePath: path });

const fixture = async () => {
  const before = "value = 1\n";
  const after = "value = 2\n";
  const files = new Map([["target.py", before], ["other.py", "other = True\n"]]);
  const entries = () => [...files].map(([relative_path, content]) => ({ relative_path, content }));
  const auth = {
    project_id: "project", task_id: "task", snapshot_id: "base", relative_path: "target.py",
    snapshot_sha256: await computeSnapshotSha256(entries()),
    original_sha256: await sha256Text(before), proposed_sha256: await sha256Text(after), proposed_code: after,
  };
  const task = { id: "task", snapshot_id: "base", path: "target.py", patch: { proposed_sha256: auth.proposed_sha256 } };
  const calls = { writes: 0, uploads: 0, permissions: 0, authorizations: 0 };
  const handleFor = (name) => ({
    name, kind: "file",
    getFile: async () => { const bytes = new TextEncoder().encode(files.get(name)); return { size: bytes.byteLength, arrayBuffer: async () => bytes.buffer }; },
    createWritable: async () => ({ write: async (data) => { calls.writes++; files.set(name, data); }, close: async () => {} }),
  });
  const handle = { name: "project", kind: "directory", async *values() { for (const name of files.keys()) yield handleFor(name); }, getFileHandle: async (name) => handleFor(name) };
  const ops = {
    folder: async () => ({ handle }),
    permission: async () => { calls.permissions++; return "granted"; },
    authorize: async () => { calls.authorizations++; return { ...auth }; },
    upload: async (_token, project, payload, _assets, expected, patch) => {
      calls.uploads++;
      assert.equal(project, "project"); assert.equal(expected, "base");
      assert.deepEqual(patch, { taskId: "task", proposedSha256: auth.proposed_sha256 });
      return { project_id: project, snapshot_id: "updated", sha256: await computeSnapshotSha256(payload), applied_patch_task_ids: ["task"] };
    },
  };
  globalThis.__tl093 = ops;
  const runManual = (isCurrent = () => true) => synchronize("token", "project", task,
    readOnlyFolderFromFiles([...files].map(([name, content]) => selected(`project/${name}`, content))), isCurrent);
  return { files, auth, calls, ops, run: (isCurrent = () => true) => apply("token", "owner", "project", task, isCurrent), runManual, before, after };
};

test("read-only folder input uses the same exclusions, nested paths and asset metadata", async () => {
  const folder = readOnlyFolderFromFiles([
    selected("repo/src/app.py"), selected("repo/.env"), selected("repo/node_modules/x.js"),
    selected("repo/logo.svg", "SVG bytes must not be uploaded"),
  ]);
  const snapshot = await collectLocalSnapshot(folder);
  assert.deepEqual(snapshot.files, [{ relative_path: "src/app.py", content: "x = 1\n" }]);
  assert.deepEqual(snapshot.assetPaths, ["logo.svg"]);
});

test("read-only folder input rejects mixed roots, traversal, bare and conflicting paths", () => {
  for (const paths of [
    ["repo/a.py", "other/b.py"], ["repo/../x.py"], ["repo//x.py"], ["repo/x\\y.py"], ["a.py"],
    ["repo/a.py", "repo/a.py"], ["repo/src", "repo/src/a.py"],
  ]) assert.throws(() => readOnlyFolderFromFiles(paths.map((path) => selected(path))));
});

test("read-only patch sync uploads only the exact approved base and hash without storage or write permissions", async () => {
  const f = await fixture();
  f.ops.folder = () => assert.fail("read-only sync must not load a saved handle");
  f.files.set("target.py", f.after);
  assert.equal((await f.runManual()).snapshot_id, "updated");
  assert.deepEqual(f.calls, { writes: 0, uploads: 1, permissions: 0, authorizations: 1 });
});

test("read-only patch sync rejects missing patches, extra edits, stale snapshots and stale account state", async () => {
  const f = await fixture();
  await assert.rejects(f.runManual(), /approved patch is missing/);
  f.files.set("target.py", f.after);
  f.files.set("other.py", "unrelated = True\n");
  await assert.rejects(f.runManual(), /unrelated source changes/);
  f.auth.snapshot_id = "other-base";
  await assert.rejects(f.runManual(), /changed patch authorization/);
  await assert.rejects(f.runManual(() => false), /session or project selection changed/);
  assert.equal(f.calls.uploads, 0);
});

test("normal approved application writes once and uploads exact expected base", async () => {
  const f = await fixture();
  assert.equal((await f.run()).snapshot_id, "updated");
  assert.equal(f.files.get("target.py"), f.after);
  assert.equal(f.calls.writes, 1); assert.equal(f.calls.uploads, 1);
  assert.equal(f.calls.permissions, 1); assert.equal(f.calls.authorizations, 2);
});
test("failed upload can be retried without rewriting or requesting write permission", async () => {
  const f = await fixture(); const upload = f.ops.upload;
  f.ops.upload = async () => { f.calls.uploads++; throw new Error("network unavailable"); };
  await assert.rejects(f.run(), /could not confirm snapshot synchronization/);
  assert.equal(f.files.get("target.py"), f.after);
  f.ops.upload = upload;
  assert.equal((await f.run()).snapshot_id, "updated");
  assert.equal(f.calls.writes, 1); assert.equal(f.calls.uploads, 2); assert.equal(f.calls.permissions, 1);
});
test("already-written patch with unrelated local edits cannot sync", async () => {
  const f = await fixture(); f.files.set("target.py", f.after); f.files.set("other.py", "other = False\n");
  await assert.rejects(f.run(), /unrelated source changes/);
  assert.equal(f.calls.writes, 0); assert.equal(f.calls.uploads, 0);
});
test("already-written patch with extra source file cannot sync", async () => {
  const f = await fixture(); f.files.set("target.py", f.after); f.files.set("extra.py", "x = 1\n");
  await assert.rejects(f.run(), /unrelated source changes/);
  assert.equal(f.calls.writes, 0); assert.equal(f.calls.uploads, 0);
});
test("recovery reauthorizes and rejects changed snapshot identity", async () => {
  const f = await fixture(); f.files.set("target.py", f.after); const authorize = f.ops.authorize;
  f.ops.authorize = async () => { const auth = await authorize(); return f.calls.authorizations === 2 ? { ...auth, snapshot_id: "new-base" } : auth; };
  await assert.rejects(f.run(), /approved patch changed/);
  assert.equal(f.calls.writes, 0); assert.equal(f.calls.uploads, 0);
});
test("recovery rejects revoked approval before upload", async () => {
  const f = await fixture(); f.files.set("target.py", f.after); const authorize = f.ops.authorize;
  f.ops.authorize = async () => { const auth = await authorize(); if (f.calls.authorizations === 2) throw new Error("approval revoked"); return auth; };
  await assert.rejects(f.run(), /approval revoked/);
  assert.equal(f.calls.writes, 0); assert.equal(f.calls.uploads, 0);
});
test("recovery detects local edits during reauthorization", async () => {
  const f = await fixture(); f.files.set("target.py", f.after); const authorize = f.ops.authorize;
  f.ops.authorize = async () => { const auth = await authorize(); if (f.calls.authorizations === 2) f.files.set("other.py", "other = False\n"); return auth; };
  await assert.rejects(f.run(), /unrelated source changes/);
  assert.equal(f.calls.writes, 0); assert.equal(f.calls.uploads, 0);
});
test("unconfirmed or mismatched upload receipt is not a success", async () => {
  const f = await fixture(); f.files.set("target.py", f.after);
  f.ops.upload = async () => ({ project_id: "project", snapshot_id: "updated", sha256: "b".repeat(64), applied_patch_task_ids: ["task"] });
  await assert.rejects(f.run(), /could not confirm snapshot synchronization/);
  assert.equal(f.calls.writes, 0);
});

test("parallel application is rejected while the first operation holds the project lock", async () => {
  const f = await fixture(); const authorize = f.ops.authorize;
  let resume, started;
  const entered = new Promise((resolve) => { started = resolve; });
  const gate = new Promise((resolve) => { resume = resolve; });
  f.ops.authorize = async () => { started(); await gate; return authorize(); };
  const first = f.run(); await entered;
  try { await assert.rejects(f.run(), /already in progress/); }
  finally { resume(); await first; }
  assert.equal(f.calls.writes, 1); assert.equal(f.calls.uploads, 1);
});
test("a stale session after authorization stops before permission or writing", async () => {
  const f = await fixture(); const authorize = f.ops.authorize; let current = true;
  f.ops.authorize = async () => { const data = await authorize(); current = false; return data; };
  await assert.rejects(f.run(() => current), /session or project selection changed/);
  assert.equal(f.calls.permissions, 0); assert.equal(f.calls.writes, 0); assert.equal(f.calls.uploads, 0);
});
test("a stale session after permission stops before the second authorization", async () => {
  const f = await fixture(); let current = true;
  f.ops.permission = async () => { current = false; return "granted"; };
  await assert.rejects(f.run(() => current), /session or project selection changed/);
  assert.equal(f.calls.authorizations, 1); assert.equal(f.calls.writes, 0); assert.equal(f.calls.uploads, 0);
});
test("a stale session during recovery cannot upload the already-written file", async () => {
  const f = await fixture(); f.files.set("target.py", f.after); const authorize = f.ops.authorize; let current = true;
  f.ops.authorize = async () => { const data = await authorize(); if (f.calls.authorizations === 2) current = false; return data; };
  await assert.rejects(f.run(() => current), /session or project selection changed/);
  assert.equal(f.calls.writes, 0); assert.equal(f.calls.uploads, 0);
});
test("the lock releases after a failed upload and the exact patch can recover", async () => {
  const f = await fixture(); const upload = f.ops.upload;
  f.ops.upload = async () => { throw new Error("offline"); };
  await assert.rejects(f.run(), /could not confirm snapshot synchronization/);
  f.ops.upload = upload;
  await f.run(); assert.equal(f.calls.writes, 1); assert.equal(f.calls.uploads, 1);
});
