import assert from "node:assert/strict";
import { test } from "node:test";
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import ky from "ky";
import ts from "typescript";

const captured = [];
globalThis.jobTestClient = ky.create({
  prefix: "https://forgepath.invalid/api/v1",
  retry: 0,
  fetch: async (request) => {
    captured.push({ url: new URL(request.url), method: request.method,
      authorization: request.headers.get("Authorization"),
      body: ["POST", "PATCH"].includes(request.method) && request.headers.get("Content-Type")?.includes("json") ? await request.json() : null });
    return new Response(JSON.stringify({ id: "saved-job", status: "queued" }), { headers: { "Content-Type": "application/json" } });
  },
});
const sourceRoot = new URL("../src/Api/", import.meta.url).href;
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.startsWith(sourceRoot) && ["./Auth", "./AuthenticatedRequest"].includes(specifier)) {
      return { url: `${sourceRoot}${specifier.slice(2)}.ts`, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url === `${sourceRoot}Auth.ts`) return { format: "module", shortCircuit: true, source: "export const apiClient = globalThis.jobTestClient;" };
    if (url === `${sourceRoot}AuthenticatedRequest.ts`) return { format: "module", shortCircuit: true, source: 'export const requestWithTokenRefresh = (token, operation) => operation("current-token");' };
    if (url === `${sourceRoot}ProjectTestJobs.ts`) return {
      format: "module", shortCircuit: true,
      source: ts.transpileModule(readFileSync(new URL(url), "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText,
    };
    return nextLoad(url, context);
  },
});
const { submitProjectTestJob, listProjectTestJobs, cancelProjectTestJob, getWorkerStatus, getTestExecutionCapabilities, getPatchCandidates, submitCandidateTestJob, getPatchEvidence, getTestJobAnalysis } = await import("../src/Api/ProjectTestJobs.ts");
const { phaseLabel, pollTestStatus, queueTime } = await import("../src/components/engineering/testJobStatus.ts");

test("worker status is an authenticated read scoped to the selected project", async () => {
  captured.length = 0;
  await getWorkerStatus("token", "project/one");
  assert.equal(captured[0].url.pathname, "/api/v1/projects/project%2Fone/tests/worker-status");
  assert.equal(captured[0].method, "GET");
  assert.equal(captured[0].authorization, "Bearer current-token");
});

test("execution capability lookup is authenticated, project-scoped, and read-only", async () => {
  captured.length = 0;
  await getTestExecutionCapabilities("token", "project/one");
  assert.equal(captured[0].url.pathname, "/api/v1/projects/project%2Fone/tests/capabilities");
  assert.equal(captured[0].method, "GET");
  assert.equal(captured[0].authorization, "Bearer current-token");
});

test("queue duration and execution confidence use distinct fields", () => {
  assert.equal(queueTime(292000), "4m 52s");
  assert.equal(phaseLabel("queued", "online"), "queued");
  assert.equal(phaseLabel("running", "online"), "Running");
  for (const availability of ["unknown", "offline"]) {
    assert.equal(phaseLabel("running", availability), "Execution unconfirmed");
  }
  assert.match(phaseLabel("cleanup_blocked", "online"), /Cleanup blocked/);
  assert.match(phaseLabel("awaiting_recovery", "online"), /expired/);
  assert.match(phaseLabel("cancelling", "online"), /Cancellation/);
});

test("polling waits for completion and stops on view disposal", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let count = 0;
  let release;
  const stop = pollTestStatus(() => {
    count++;
    return new Promise((resolve) => { release = resolve; });
  });
  t.mock.timers.tick(10000);
  assert.equal(count, 1);
  release();
  await Promise.resolve();
  t.mock.timers.tick(5000);
  assert.equal(count, 2);
  stop();
  release();
  await Promise.resolve();
  t.mock.timers.tick(10000);
  assert.equal(count, 2);
});

test("queued approval preserves the request ID across retries and sends the approved snapshot", async () => {
  captured.length = 0;
  for (let attempt = 0; attempt < 2; attempt++) {
    await submitProjectTestJob("old-token", "project/one?x=#", "same-request", "approved-snapshot", "pytest", 120);
  }
  assert.equal(captured[0].url.pathname, "/api/v1/projects/project%2Fone%3Fx%3D%23/tests/jobs");
  assert.equal(captured[0].url.search, "");
  assert.deepEqual(captured[0].body, { execution_target: "saved_snapshot", request_id: "same-request", expected_snapshot_id: "approved-snapshot", runner: "pytest", timeout_seconds: 120, approval: "run" });
  assert.deepEqual(captured[1].body, captured[0].body);
  assert.equal(captured[0].authorization, "Bearer current-token");
});

test("job history uses bounded pagination without sending an execution request", async () => {
  captured.length = 0;
  await listProjectTestJobs("token", "project", 25);
  assert.equal(captured[0].method, "GET");
  assert.equal(captured[0].url.searchParams.get("offset"), "25");
  assert.equal(captured[0].url.searchParams.get("limit"), "25");
});

test("queued cancellation encodes both project and job identifiers", async () => {
  captured.length = 0;
  await cancelProjectTestJob("token", "p/q", "j?/#");
  assert.equal(captured[0].url.pathname, "/api/v1/projects/p%2Fq/tests/jobs/j%3F%2F%23/cancel");
  assert.equal(captured[0].method, "POST");
  assert.equal(captured[0].url.search, "");
});


test("patch candidates use an authenticated project-scoped GET and cursor", async () => {
  captured.length = 0;
  await getPatchCandidates("old-token", "project/one", "candidate-cursor");
  assert.equal(captured[0].url.pathname, "/api/v1/projects/project%2Fone/tests/patch-candidates");
  assert.equal(captured[0].method, "GET");
  assert.equal(captured[0].authorization, "Bearer current-token");
  assert.equal(captured[0].url.searchParams.get("after"), "candidate-cursor");
  assert.equal(captured[0].body, null);
});

const { canExecuteTarget, testExecutionOptions, candidateKey, revalidateSelection, selectCandidate, sameCandidate, evidenceMatches, evidenceLabel } = await import("../src/components/engineering/testTargets.ts");

test("hosted deployment displays only pytest and cannot select direct execution", () => {
  const hosted = { queued_runners: ["pytest"], queue_enabled: false, direct_enabled: false };
  const paused = testExecutionOptions(hosted, "saved_snapshot", false, "go");
  assert.deepEqual(paused, {
    allowDirect: false, queued: true, runners: ["pytest"], runner: "pytest", enabled: false,
  });
  assert.equal(testExecutionOptions({ ...hosted, queue_enabled: true }, "proposed_patch", false, "npm").enabled, true);
  assert.deepEqual(testExecutionOptions(undefined, "saved_snapshot", false, "pytest").runners, []);
  assert.equal(testExecutionOptions(undefined, "saved_snapshot", false, "pytest").enabled, false);
});

test("local deployments retain queued and direct runners and proposals stay queued", () => {
  const local = { queued_runners: ["go", "npm", "pytest"], queue_enabled: true, direct_enabled: true };
  const queued = testExecutionOptions(local, "saved_snapshot", true, "go");
  assert.deepEqual(queued.runners, ["pytest", "npm", "go"]);
  assert.equal(queued.runner, "go");
  assert.equal(queued.enabled, true);
  const direct = testExecutionOptions({ ...local, queue_enabled: false }, "saved_snapshot", false, "npm");
  assert.equal(direct.queued, false);
  assert.equal(direct.runner, "npm");
  assert.equal(direct.enabled, true);
  const candidate = testExecutionOptions(local, "proposed_patch", false, "pytest");
  assert.equal(candidate.allowDirect, false);
  assert.equal(candidate.queued, true);
});

test("candidate execution requires selection and identity binds every source hash", () => {
  assert.equal(canExecuteTarget("saved_snapshot"), true);
  assert.equal(canExecuteTarget("proposed_patch"), false);
  assert.equal(canExecuteTarget("proposed_patch", true), true);
  const item = { task_id: "task", title: "Fix", relative_path: "code.py", original_sha256: "original", proposed_sha256: "proposed", patch_status: "ready" };
  const page = { project_id: "project", snapshot_id: "snapshot", snapshot_sha256: "hash", items: [item], next_after: null };
  const key = candidateKey(page, item);
  assert.equal(revalidateSelection(page, key), key);
  for (const changed of [{ ...page, items: [] }, { ...page, project_id: "other" }, { ...page, snapshot_id: "new" }, { ...page, snapshot_sha256: "changed" }, { ...page, items: [{ ...item, proposed_sha256: "different" }] }]) {
    assert.equal(revalidateSelection(changed, key), "");
  }
});


test("candidate queue request binds all hashes and does not send source content", async () => {
  captured.length = 0;
  const item = { task_id: "task", title: "Fix", relative_path: "code.py", original_sha256: "a".repeat(64), proposed_sha256: "b".repeat(64), patch_status: "ready" };
  const page = { project_id: "project", snapshot_id: "snapshot", snapshot_sha256: "c".repeat(64), items: [item], next_after: null };
  const candidate = selectCandidate(page, item);
  assert.equal(sameCandidate(candidate.identity, {...candidate.identity}), true);
  assert.equal(sameCandidate(candidate.identity, {...candidate.identity, proposed_sha256: "changed"}), false);
  await submitCandidateTestJob("token", "project", "approval", "snapshot", "pytest", 120, candidate.identity);
  assert.equal(captured[0].method, "POST");
  assert.equal(captured[0].authorization, "Bearer current-token");
  assert.deepEqual(captured[0].body, {execution_target: "proposed_patch", request_id: "approval",
    expected_snapshot_id: "snapshot", runner: "pytest", timeout_seconds: 120, approval: "run", candidate: candidate.identity});
  assert.equal("proposed_code" in captured[0].body.candidate, false);
});


test("patch evidence requests are read-only and bind the full identity", async () => {
  captured.length = 0;
  const identity = { task_id: "task", relative_path: "dir/my file.py", snapshot_sha256: "a".repeat(64),
    original_sha256: "b".repeat(64), proposed_sha256: "c".repeat(64) };
  await getPatchEvidence("token", "project/one", "snapshot", identity);
  const request = captured[0];
  assert.equal(request.method, "GET");
  assert.equal(request.authorization, "Bearer current-token");
  assert.equal(request.url.pathname, "/api/v1/projects/project%2Fone/tests/patch-evidence");
  assert.deepEqual(Object.fromEntries(request.url.searchParams), { snapshot_id: "snapshot", ...identity });
  assert.equal(request.body, null);
});

test("patch evidence never matches another task, snapshot, project, path or hash", () => {
  const candidate = { task_id: "task", relative_path: "sample.py", snapshot_sha256: "a".repeat(64),
    original_sha256: "b".repeat(64), proposed_sha256: "c".repeat(64) };
  const evidence = { project_id: "project", snapshot_id: "snapshot", candidate,
    state: "failed", latest_attempt: null, verified_at: "2026-12-02T00:00:00Z" };
  assert.equal(evidenceMatches(evidence, "project", "snapshot", candidate), true);
  assert.equal(evidenceMatches(evidence, "other", "snapshot", candidate), false);
  assert.equal(evidenceMatches(evidence, "project", "other", candidate), false);
  for (const key of Object.keys(candidate)) {
    assert.equal(evidenceMatches({...evidence, candidate: {...candidate, [key]: "different"}}, "project", "snapshot", candidate), false);
  }
  assert.equal(evidenceMatches({...evidence, candidate: null}, "project", "snapshot", candidate), false);
  assert.match(evidenceLabel("failed"), /^Failed/);
  assert.match(evidenceLabel("passed"), /^Passed/);
  assert.match(evidenceLabel("inconclusive"), /^Inconclusive/);
  assert.match(evidenceLabel("not_tested"), /^Not tested/);
  assert.match(evidenceLabel("pending"), /pending/);
});


test("structured results are an authenticated read scoped to project and job", async () => {
  captured.length = 0;
  await getTestJobAnalysis("token", "project/one", "job/?#");
  assert.equal(captured[0].url.pathname, "/api/v1/projects/project%2Fone/tests/jobs/job%2F%3F%23/analysis");
  assert.equal(captured[0].method, "GET");
  assert.equal(captured[0].authorization, "Bearer current-token");
  assert.equal(captured[0].body, null);
});

const { analysisMatchesJob } = await import("../src/components/engineering/testResultAnalysis.ts");
test("historical analysis is rendered only for the selected job and exact snapshot", () => {
  const job = { id: "job", project_id: "project", snapshot_id: "snapshot", execution_target: "proposed_patch",
    candidate: { snapshot_sha256: "hash" }, runner: "pytest", timeout_seconds: 120, status: "failed", finished_at: "finished" };
  const analysis = { project_id: "project", snapshot_id: "snapshot", snapshot_sha256: "hash", execution_target: "proposed_patch",
    report: { job_id: "job", runner: "pytest", timeout_seconds: 120, status: "failed", finished_at: "finished" }, comparison: {} };
  assert.equal(analysisMatchesJob(analysis, job, "project"), true);
  for (const change of [{project_id:"other"}, {snapshot_id:"other"}, {snapshot_sha256:"other"}, {execution_target:"saved_snapshot"}, {comparison:null}]) {
    assert.equal(analysisMatchesJob({...analysis, ...change}, job, "project"), false);
  }
  for (const change of [{job_id:"other"}, {runner:"npm"}, {timeout_seconds:60}, {status:"passed"}, {finished_at:"other"}]) {
    assert.equal(analysisMatchesJob({...analysis, report:{...analysis.report, ...change}}, job, "project"), false);
  }
  assert.equal(analysisMatchesJob(analysis, job, "other"), false);
});


const { previewFailureInvestigation, investigateTestFailure } = await import("../src/Api/ProjectTestJobs.ts");

test("investigation preview sends only selected failure and exact paths, not source", async () => {
  captured.length = 0;
  const selection = { failure_name: "tests/test_cancel.py::test_cancel", additional_paths: ["stockroom/orders.py"] };
  await previewFailureInvestigation("token", "p/a", "j/b", selection);
  assert.equal(captured[0].url.pathname, "/api/v1/projects/p%2Fa/tests/jobs/j%2Fb/investigation-preview");
  assert.equal(captured[0].method, "POST");
  assert.equal(captured[0].authorization, "Bearer current-token");
  assert.deepEqual(captured[0].body, selection);
});

test("AI investigation binds the explicit consent to the exact preview digest", async () => {
  captured.length = 0;
  const payload = { failure_name: "test.py::test_one", additional_paths: [], context_sha256: "a".repeat(64), approval: "investigate" };
  await investigateTestFailure("token", "project", "job", payload);
  assert.equal(captured[0].url.pathname, "/api/v1/projects/project/tests/jobs/job/investigation");
  assert.equal(captured[0].method, "POST");
  assert.deepEqual(captured[0].body, payload);
  assert.equal(captured.length, 1);
});

const { getRepairState, generateTestRepair, approveTestRepair } = await import("../src/Api/ProjectTestJobs.ts");

test("repair state is owner-authenticated and read-only", async () => {
  captured.length = 0;
  await getRepairState("token", "p/a", "j/b");
  assert.equal(captured[0].url.pathname, "/api/v1/projects/p%2Fa/tests/jobs/j%2Fb/repair-state");
  assert.equal(captured[0].method, "GET");
  assert.equal(captured[0].authorization, "Bearer current-token");
});

test("repair generation sends only saved investigation identity and explicit consent", async () => {
  captured.length = 0;
  const payload = { investigation_id: "i", context_sha256: "b".repeat(64), approval: "generate_repair" };
  await generateTestRepair("token", "project", "job", payload);
  assert.equal(captured[0].url.pathname, "/api/v1/projects/project/tests/jobs/job/repair");
  assert.equal(captured[0].method, "POST");
  assert.deepEqual(captured[0].body, payload);
  assert.equal(captured.length, 1);
});

test("repair approval pins exact test and proposal hash and acknowledges residual failures", async () => {
  captured.length = 0;
  const payload = { status: "approved", expected_snapshot_id: "s", expected_proposed_sha256: "a".repeat(64),
    repair_test_job_id: "j", acknowledge_remaining_failures: true };
  await approveTestRepair("token", "p", "t", payload);
  assert.equal(captured[0].url.pathname, "/api/v1/projects/p/tasks/t/patch");
  assert.equal(captured[0].method, "PATCH");
  assert.deepEqual(captured[0].body, payload);
});
