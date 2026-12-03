import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const helper = ts.transpileModule(read("src/components/shared/copyOutputText.ts"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const { copyOutputText } = await import(`data:text/javascript;base64,${Buffer.from(helper).toString("base64")}`);

test("copy preserves the exact output including indentation, unicode and newlines", async () => {
  const value = "  stdout\r\n+修復\n  \n";
  const writes = [];
  await copyOutputText(value, { writeText: async (text) => { writes.push(text); } });
  assert.deepEqual(writes, [value]);
});

test("empty output never reaches the clipboard", async () => {
  await assert.rejects(copyOutputText("", { writeText: () => assert.fail("unexpected write") }), /No output/);
});

test("clipboard permission rejection is not treated as success", async () => {
  await assert.rejects(copyOutputText("stdout", { writeText: async () => { throw new Error("denied"); } }), /denied/);
});

test("missing clipboard fails explicitly", async () => {
  await assert.rejects(copyOutputText("stdout", {}), /Clipboard unavailable/);
});

test("persistent and direct test output copy the raw streams, not placeholders", () => {
  const jobs = read("src/components/engineering/ProjectTestJobsPanel.tsx");
  assert.match(jobs, /<CopyTextButton text=\{job\.stdout\} label="stdout"/);
  assert.match(jobs, /<CopyTextButton text=\{job\.stderr\} label="stderr"/);
  assert.match(read("src/pages/TestLabPage.tsx"), /<CopyTextButton text=\{text\} label=\{label\}/);
});

test("repair and patch copy controls use current and archived output", () => {
  const repair = read("src/components/engineering/RepairWorkflowPanel.tsx");
  assert.match(repair, /<CopyableOutput text=\{state\.current_patch\.diff\}/);
  assert.match(repair, /<CopyableOutput text=\{item\.parent_diff\}/);
  assert.match(repair, /<CopyableOutput text=\{JSON\.stringify\(/);
  for (const path of ["src/components/engineering/ProjectWorkflowQueue.tsx", "src/components/reviews/ProjectReviewTasksPanel.tsx", "src/pages/ApprovalsPage.tsx"]) {
    assert.match(read(path), /<CopyableOutput text=\{[^}]+\.diff\}/);
  }
});

test("copy UI is explicit, accessible, and reports errors", () => {
  const source = read("src/components/shared/CopyableOutput.tsx");
  assert.match(source, /type="button"/);
  assert.match(source, /aria-label=\{`Copy \$\{label\}`\}/);
  assert.match(source, /role="status"/);
  assert.match(source, /Copy failed/);
  assert.match(source, /disabled=\{!text/);
  assert.doesNotMatch(source, /localStorage|sessionStorage|useEffect\(/);
});
