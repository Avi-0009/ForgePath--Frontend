import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { test } from "node:test";
import ts from "typescript";

const sourceRoot = new URL("../src/", import.meta.url).href;
registerHooks({
  load(url, context, nextLoad) {
    if (url.startsWith(sourceRoot) && url.endsWith(".ts")) {
      return {
        format: "module",
        shortCircuit: true,
        source: ts.transpileModule(readFileSync(new URL(url), "utf8"), {
          compilerOptions: {
            module: ts.ModuleKind.ESNext,
            target: ts.ScriptTarget.ES2022,
          },
        }).outputText,
      };
    }
    return nextLoad(url, context);
  },
});

const {
  appendConversationTurn,
  canAskConversationQuestion,
  canAuthorizeConversationRun,
  conversationCostLabel,
  hasUsableConversationContext,
  isSemanticRetrievalAvailable,
  shouldReloadConversation,
} = await import("../src/components/investigation/conversationFlow.ts");

const thread = (overrides = {}) => ({
  id: "thread-one",
  project_id: "project-one",
  snapshot_id: "snapshot-one",
  title: "New conversation",
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  revision: 0,
  stale: false,
  turns: [],
  ...overrides,
});

const preview = (overrides = {}) => ({
  project_id: "project-one",
  conversation_id: "thread-one",
  snapshot_id: "snapshot-one",
  revision: 0,
  selected_files: [{ path: "src/main.ts", start_line: 1, end_line: 5 }],
  context_status: "ready",
  ...overrides,
});

test("a natural question can create its first conversation automatically", () => {
  assert.equal(canAskConversationQuestion("Explain this codebase", null, null), true);
  assert.equal(canAskConversationQuestion("  ", null, null), false);
  assert.equal(canAskConversationQuestion("Explain this", "preview", null), false);
});

test("stale and exhausted conversations cannot accept new questions", () => {
  assert.equal(canAskConversationQuestion("Explain this", null, thread({ stale: true })), false);
  assert.equal(canAskConversationQuestion("Explain this", null, thread({ revision: 20 })), false);
});

test("authorization requires current nonempty source context", () => {
  assert.equal(canAuthorizeConversationRun(preview(), thread()), true);
  assert.equal(canAuthorizeConversationRun(preview({ selected_files: [] }), thread()), false);
  assert.equal(canAuthorizeConversationRun(preview({ context_status: "empty" }), thread()), false);
  assert.equal(canAuthorizeConversationRun(preview({ revision: 1 }), thread()), false);
  assert.equal(canAuthorizeConversationRun(preview({ snapshot_id: "old" }), thread()), false);
  assert.equal(canAuthorizeConversationRun(preview({ project_id: "other" }), thread()), false);
  assert.equal(canAuthorizeConversationRun(preview({ conversation_id: "other" }), thread()), false);
});

test("a nonempty preview from an older compatible backend remains usable", () => {
  const compatiblePreview = preview({ context_status: undefined });
  assert.equal(hasUsableConversationContext(compatiblePreview), true);
  assert.equal(canAuthorizeConversationRun(compatiblePreview, thread()), true);
  assert.equal(hasUsableConversationContext(preview({ selected_files: [] })), false);
  assert.equal(hasUsableConversationContext(preview({ context_status: "empty" })), false);
});

test("semantic retrieval is offered only for the previewed indexed snapshot", () => {
  assert.equal(isSemanticRetrievalAvailable(
    { status: "ready", snapshot_id: "snapshot-one" }, preview(),
  ), true);
  assert.equal(isSemanticRetrievalAvailable(
    { status: "not_indexed", snapshot_id: "snapshot-one" }, preview(),
  ), false);
  assert.equal(isSemanticRetrievalAvailable(
    { status: "reindex_required", snapshot_id: "snapshot-one" }, preview(),
  ), false);
  assert.equal(isSemanticRetrievalAvailable(
    { status: "ready", snapshot_id: "newer-snapshot" }, preview(),
  ), false);
  assert.equal(isSemanticRetrievalAvailable(null, preview()), false);
  assert.equal(conversationCostLabel(false), "up to 2 AI completions");
  assert.match(conversationCostLabel(true), /embedding query/);
});

test("a successful response is appended without depending on a second GET", () => {
  const turn = {
    ordinal: 1,
    question: "Explain this codebase",
    report: {},
    created_at: "2026-01-02T00:00:00Z",
  };
  const updated = appendConversationTurn(thread(), turn, 1);
  assert.equal(updated.revision, 1);
  assert.equal(updated.turns.length, 1);
  assert.equal(updated.title, "Explain this codebase");
  assert.equal(updated.updated_at, turn.created_at);
});

test("only missing and conflicting conversation state triggers a reload", () => {
  assert.equal(shouldReloadConversation(404), true);
  assert.equal(shouldReloadConversation(409), true);
  assert.equal(shouldReloadConversation(422), false);
  assert.equal(shouldReloadConversation(502), false);
  assert.equal(shouldReloadConversation(null), false);
});

test("the investigation page exposes one persistent conversation workflow", () => {
  const page = readFileSync(new URL("../src/pages/InvestigationPage.tsx", import.meta.url), "utf8");
  const panel = readFileSync(
    new URL("../src/components/investigation/ProjectConversationPanel.tsx", import.meta.url),
    "utf8",
  );
  assert.equal((page.match(/<ProjectConversationPanel/g) ?? []).length, 1);
  assert.doesNotMatch(page, /PreviewContextInvestigation|RunContextInvestigation/);
  assert.match(panel, /Ask ForgePath/);
  assert.match(panel, /Authorize codebase investigation/);
  assert.match(panel, /Semantic retrieval is unavailable/);
});

test("file investigation sends the snapshot loaded with its source list", () => {
  const page = readFileSync(new URL("../src/pages/InvestigationPage.tsx", import.meta.url), "utf8");
  assert.match(page, /setSourceSnapshotId\(result\.snapshot_id\)/);
  assert.match(page, /expected_snapshot_id: sourceSnapshotId/);
  assert.match(page, /!sourceSnapshotId \|\| !selectedFile/);
});
