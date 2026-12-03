import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const source = read("src/components/shared/snapshotInventory.ts");
const { verifiedSnapshotInventory: verify, snapshotInventoryText: label } = await import(`data:text/javascript;base64,${Buffer.from(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64")}`);
const snapshot = { project_id: "one", snapshot_id: "snap", file_count: 29, total_bytes: 17775 };

test("saved inventory accepts exact project metadata and preserves counts", () => {
  assert.deepEqual(verify(snapshot, "one", "snap"), snapshot);
  assert.match(label(snapshot), /^29 saved source files · /);
  assert.equal(label(snapshot, true), "29 saved source files");
});
test("inventory from a different project or snapshot is never displayed", () => {
  assert.equal(verify(snapshot, "two"), null);
  assert.equal(verify(snapshot, "one", "other"), null);
});
test("missing or malformed inventory is not presented as zero files", () => {
  for (const value of [null, {}, { ...snapshot, file_count: -1 }, { ...snapshot, file_count: "29" }, { ...snapshot, total_bytes: NaN }, { ...snapshot, snapshot_id: "" }]) assert.equal(verify(value, "one"), null);
});
test("zero and singular count remain distinct from unavailable metadata", () => {
  assert.equal(label(verify({ ...snapshot, file_count: 0, total_bytes: 0 }, "one"), true), "0 saved source files");
  assert.equal(label({ ...snapshot, file_count: 1 }, true), "1 saved source file");
});
test("inventory reads are authenticated and preserve existing availability semantics", () => {
  const api = read("src/Api/ProjectActivation.ts");
  const section = api.slice(api.indexOf("export const readSnapshotAvailability"));
  assert.match(section, /requestWithTokenRefresh/);
  assert.match(section, /apiClient\.get/);
  assert.match(section, /Project snapshot not found/);
  assert.doesNotMatch(section, /apiClient\.(post|put|patch)/);
});
test("all inventory placements use selected or explicitly active project identity", () => {
  assert.match(read("src/components/repositories/LocalFolderPicker.tsx"), /verifiedSnapshotInventory\(snapshotInfo\?\.snapshot, project\.id\)/);
  assert.match(read("src/components/engineering/TestTargetDetails.tsx"), /SnapshotInventoryLabel projectId=\{projectId\} expectedSnapshotId=\{page\.snapshot_id\}/);
  assert.match(read("src/pages/InvestigationPage.tsx"), /SnapshotInventoryLabel projectId=\{sourceRoot\}/);
  assert.match(read("src/pages/CodeIntelligencePage.tsx"), /SnapshotInventoryLabel projectId=\{selectedSource\}/);
  assert.match(read("src/components/layout/AppHeader.tsx"), /SnapshotInventoryLabel projectId=\{activeProjectId\} compact activeLabel/);
});
test("inventory polling discards stale sessions and stops on disposal", () => {
  const component = read("src/components/shared/SnapshotInventoryLabel.tsx");
  assert.match(component, /createWorkspaceRequestGuard\(\)/);
  assert.match(component, /if \(!active \|\| !current\(\)\) return/);
  assert.match(component, /clearTimeout\(timer\)/);
  assert.match(component, /JSON\.stringify\(\[userId, sessionVersion, projectId, expectedSnapshotId\]\)/);
});
