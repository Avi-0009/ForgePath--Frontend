import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import ts from "typescript";

const moduleUrl = (source) => `data:text/javascript;base64,${Buffer.from(source).toString("base64")}`;
const mock = moduleUrl(`
  const fake = () => globalThis.__initialReviewFixture;
  export class HTTPError extends Error {
    constructor(status, detail) { super("HTTP failure"); this.response = { status }; this.detail = detail; }
  }
  export const useState = () => [fake().state, (value) => {
    fake().state = typeof value === "function" ? value(fake().state) : value;
  }];
  export const useEffect = (callback) => { callback(); };
  export const useRef = (current) => ({ current });
  export const getProjectTestSnapshot = (...args) => fake().read(...args);
  export const startProjectReview = (...args) => fake().post(...args);
  export const projectErrorDetail = async (error, fallback) => error.detail ?? fallback;
  export const useAuthStore = { getState: () => ({ user: { id: fake().user }, token: fake().token }) };
  export const getActiveProjectId = () => fake().project;
  export const getProjectSelectionRevision = () => fake().revision;
  export const createWorkspaceRequestGuard = () => {
    const session = fake().session;
    return () => fake().session === session;
  };
`);
const source = readFileSync(new URL("../src/components/reviews/useInitialReviewSubmission.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText.replace(/from "[^"]+"/g, `from "${mock}"`);
const { HTTPError } = await import(mock);
const { initialReviewIssue, useInitialReviewSubmission } = await import(moduleUrl(compiled));

const fixture = () => {
  const state = { user: "alice", token: "token", project: "project", revision: 0, session: 1, posts: 0 };
  globalThis.__initialReviewFixture = state;
  state.read = async () => ({ project_id: "project", snapshot_id: "snapshot" });
  state.post = async () => {
    state.posts += 1;
    return { project_id: "project", snapshot_id: "snapshot", status: "queued" };
  };
  return { state, submit: useInitialReviewSubmission("alice", "project", "snapshot").submit };
};

test("safe review messages distinguish provider, capacity, quota, worker and missing source", async () => {
  assert.equal((await initialReviewIssue(new HTTPError(409, "Configure a personal OpenAI provider before submitting a hosted review."))).settings, true);
  assert.match((await initialReviewIssue(new HTTPError(409, "Another hosted review is already active"))).message, /Wait for it to finish/);
  assert.match((await initialReviewIssue(new HTTPError(429, "anything"))).message, /Review limit reached/);
  assert.match((await initialReviewIssue(new HTTPError(503, "The hosted review worker is not ready. Try again shortly."))).message, /worker is not ready/);
  assert.equal((await initialReviewIssue(new HTTPError(409, "Upload a source snapshot before reviewing"))).retryable, false);
  assert.doesNotMatch((await initialReviewIssue(new HTTPError(500, "provider debug details"))).message, /debug/);
});

test("a second submission while in flight sends no request and a failure requires explicit retry", async () => {
  const { state, submit } = fixture();
  const post = state.post;
  state.post = async () => {
    state.posts += 1;
    throw new HTTPError(409, "Another hosted review is already active");
  };
  const first = submit("alice", "project", "snapshot", assert.fail);
  await submit("alice", "project", "snapshot", assert.fail);
  await first;
  assert.equal(state.posts, 1);
  assert.match(state.state.issue.message, /already active/);
  state.post = post;
  await submit("alice", "project", "snapshot", (result) => assert.equal(result.status, "queued"));
  assert.equal(state.posts, 2);
  assert.equal(state.state.issue, undefined);
});

test("stale snapshots, account switches and project switches stop before POST", async () => {
  for (const change of ["snapshot", "account", "project"]) {
    const { state, submit } = fixture();
    state.read = async () => {
      if (change === "account") state.session += 1;
      if (change === "project") state.revision += 1;
      return { project_id: "project", snapshot_id: change === "snapshot" ? "replacement" : "snapshot" };
    };
    await submit("alice", "project", "snapshot", assert.fail);
    assert.equal(state.posts, 0);
  }
});

test("ignores a result returned after the selected project changed", async () => {
  const { state, submit } = fixture();
  const post = state.post;
  state.post = async () => {
    state.project = "another-project";
    return post();
  };
  await submit("alice", "project", "snapshot", assert.fail);
  assert.equal(state.posts, 1);
});
