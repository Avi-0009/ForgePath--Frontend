import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../src/components/repositories/ReconnectLocalFolder.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { verifyAndRememberLocalFolder } = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`);
const identity = { project_id: "project-a", snapshot_id: "snapshot-a", sha256: "a".repeat(64) };
const fixture = () => {
  const calls = [];
  const ops = {
    readSnapshot: async () => { calls.push("read"); return { ...identity }; },
    hashFolder: async () => { calls.push("hash"); return identity.sha256; },
    remember: async () => { calls.push("remember"); },
    isCurrent: () => true,
  };
  return { calls, ops };
};
test("matching local source restores handle only after rechecking snapshot", async () => {
  const { calls, ops } = fixture();
  assert.deepEqual(await verifyAndRememberLocalFolder(identity.project_id, ops), identity);
  assert.deepEqual(calls, ["read", "hash", "read", "remember"]);
});
test("mismatched folder never replaces existing handle", async () => {
  const { calls, ops } = fixture();
  ops.hashFolder = async () => "b".repeat(64);
  await assert.rejects(verifyAndRememberLocalFolder(identity.project_id, ops), /does not match/);
  assert.ok(!calls.includes("remember"));
});
test("wrong project identity is rejected before local scanning", async () => {
  const { calls, ops } = fixture();
  await assert.rejects(verifyAndRememberLocalFolder("project-b", ops), /different project/);
  assert.deepEqual(calls, ["read"]);
});
for (const change of [{ snapshot_id: "snapshot-b" }, { sha256: "b".repeat(64) }, { project_id: "project-b" }]) {
  test(`changed ${Object.keys(change)[0]} during verification blocks reconnection`, async () => {
    const { calls, ops } = fixture();
    let n = 0;
    ops.readSnapshot = async () => (++n === 1 ? identity : { ...identity, ...change });
    await assert.rejects(verifyAndRememberLocalFolder(identity.project_id, ops), /snapshot changed/);
    assert.ok(!calls.includes("remember"));
  });
}
test("account change during hashing prevents persistence", async () => {
  const { calls, ops } = fixture();
  let current = true;
  ops.isCurrent = () => current;
  ops.hashFolder = async () => { current = false; return identity.sha256; };
  await assert.rejects(verifyAndRememberLocalFolder(identity.project_id, ops), /session changed/);
  assert.ok(!calls.includes("remember"));
});
test("failed metadata refresh cannot remember a folder", async () => {
  const { calls, ops } = fixture();
  let n = 0;
  ops.readSnapshot = async () => { if (++n === 2) throw new Error("offline"); return identity; };
  await assert.rejects(verifyAndRememberLocalFolder(identity.project_id, ops), /offline/);
  assert.ok(!calls.includes("remember"));
});
test("browser storage failure is not reported as a successful reconnect", async () => {
  const { ops } = fixture();
  ops.remember = async () => { throw new Error("IndexedDB unavailable"); };
  await assert.rejects(verifyAndRememberLocalFolder(identity.project_id, ops), /IndexedDB/);
});
