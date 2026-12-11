import { apiClient } from "./Auth";
import { requestWithTokenRefresh } from "./AuthenticatedRequest";
import type { TestRunner } from "./Engineering";

export type ProjectTestJob = {
  execution_target: "saved_snapshot" | "proposed_patch";
  candidate: CandidateIdentity | null;
  id: string;
  project_id: string;
  snapshot_id: string;
  runner: TestRunner;
  timeout_seconds: number;
  status: "queued" | "running" | "passed" | "failed" | "timed_out" | "error" | "cancelled" | "stale";
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
  cancel_requested_at: string | null;
  exit_code: number | null;
  duration_ms: number | null;
  queue_wait_ms: number;
  phase: ProjectTestJob["status"] | "cleanup_blocked" | "awaiting_recovery" | "cancelling";
  stdout: string | null;
  stderr: string | null;
  stdout_truncated: boolean;
  stderr_truncated: boolean;
  error_message: string | null;
};

const base = (projectId: string) => `projects/${encodeURIComponent(projectId)}/tests/jobs`;

export type PatchCandidate = {
  task_id: string;
  title: string;
  relative_path: string;
  original_sha256: string;
  proposed_sha256: string;
  patch_status: "ready" | "approved";
};

export type CandidateIdentity = {
  task_id: string;
  relative_path: string;
  snapshot_sha256: string;
  original_sha256: string;
  proposed_sha256: string;
};

export type CandidatePage = {
  project_id: string;
  snapshot_id: string;
  snapshot_sha256: string;
  items: PatchCandidate[];
  next_after: string | null;
};

export const getPatchCandidates = (token: string, projectId: string, after: string | null) =>
  requestWithTokenRefresh(token, (accessToken) => apiClient.get(
    `projects/${encodeURIComponent(projectId)}/tests/patch-candidates`,
    { headers: { Authorization: `Bearer ${accessToken}` }, searchParams: after ? { after } : {} },
  ).json<CandidatePage>());

export type EvidenceState = "not_tested" | "pending" | "passed" | "failed" | "inconclusive";
export type EvidenceAttempt = Pick<ProjectTestJob, "id" | "runner" | "timeout_seconds" | "status" | "phase" |
  "created_at" | "started_at" | "finished_at" | "exit_code" | "duration_ms" | "stdout_truncated" | "stderr_truncated">;
export type PatchEvidence = {
  project_id: string;
  snapshot_id: string;
  candidate: CandidateIdentity;
  state: EvidenceState;
  latest_attempt: EvidenceAttempt | null;
  verified_at: string;
};

export const getPatchEvidence = (token: string, projectId: string, snapshotId: string, candidate: CandidateIdentity) =>
  requestWithTokenRefresh(token, (accessToken) => apiClient.get(
    `projects/${encodeURIComponent(projectId)}/tests/patch-evidence`, {
      headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store",
      searchParams: { snapshot_id: snapshotId, ...candidate },
    },
  ).json<PatchEvidence>());

export type ReportedCounts = Record<"passed" | "failed" | "skipped" | "errors" | "xfailed" | "xpassed" | "deselected" | "cancelled" | "todo", number>;
export type TestSummary = {
  state: "parsed" | "unavailable";
  format: "pytest" | "node_test" | "go_packages" | null;
  unit: "test" | "package" | null;
  reason: string | null;
  counts: ReportedCounts | null;
  failures: { name: string; detail: string | null }[];
  failure_list_complete: boolean;
};
export type RunReport = {
  job_id: string;
  status: ProjectTestJob["status"];
  runner: TestRunner;
  timeout_seconds: number;
  finished_at: string | null;
  summary: TestSummary;
};
export type JobAnalysis = {
  project_id: string;
  snapshot_id: string;
  snapshot_sha256: string;
  execution_target: ProjectTestJob["execution_target"];
  report: RunReport;
  comparison: {
    state: "compared" | "no_baseline" | "unavailable";
    reason: string | null;
    baseline: RunReport | null;
    delta: ReportedCounts | null;
    failure_comparison_available: boolean;
    resolved: string[];
    introduced: string[];
    persistent: { name: string; before: string | null; after: string | null; detail_status: "changed" | "same" | "unavailable" }[];
  } | null;
};

export const getTestJobAnalysis = (token: string, projectId: string, jobId: string) =>
  requestWithTokenRefresh(token, (accessToken) => apiClient.get(
    `${base(projectId)}/${encodeURIComponent(jobId)}/analysis`, {
      headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store",
    },
  ).json<JobAnalysis>());

export type InvestigationSelection = { failure_name: string; additional_paths: string[] };
export type InvestigationContext = {
  project_id: string; job_id: string; snapshot_id: string; snapshot_sha256: string;
  execution_target: ProjectTestJob["execution_target"]; candidate: CandidateIdentity | null;
  failure_name: string; failure_detail: string; baseline_job_id: string | null; baseline_detail: string | null;
  additional_paths: string[];
  excerpts: { source_id: string; relative_path: string; version: ProjectTestJob["execution_target"]; text: string; truncated: boolean }[];
};
export type InvestigationPreview = { context: InvestigationContext; context_sha256: string };
export type InvestigationResult = {
  context_sha256: string; project_id: string; job_id: string; snapshot_id: string; failure_name: string;
  provider: string; model_id: string; api_model: string;
  diagnosis: { summary: string; likely_cause: string; patch_effect: string;
    evidence: { source_id: string; quote: string }[]; files_to_inspect: string[];
    recommended_checks: string[]; limitations: string[] };
};
export const previewFailureInvestigation = (token: string, projectId: string, jobId: string, selection: InvestigationSelection) =>
  requestWithTokenRefresh(token, (accessToken) => apiClient.post(
    `${base(projectId)}/${encodeURIComponent(jobId)}/investigation-preview`, {
      headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", retry: 0, json: selection,
    },
  ).json<InvestigationPreview>());
export const investigateTestFailure = (token: string, projectId: string, jobId: string,
  payload: InvestigationSelection & { context_sha256: string; approval: "investigate" }) =>
  requestWithTokenRefresh(token, (accessToken) => apiClient.post(
    `${base(projectId)}/${encodeURIComponent(jobId)}/investigation`, {
      headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", retry: 0, timeout: 270_000, json: payload,
    },
  ).json<InvestigationResult>());

export type SavedRepairInvestigation = { id: string; saved_at: string; context: InvestigationContext; result: InvestigationResult };
export type RepairApprovalCheck = { eligible: boolean; reason: string; job_id: string | null; parent_job_id: string | null;
  remaining_failures: string[]; before_passed: number | null; after_passed: number | null; before_failed: number | null; after_failed: number | null;
  parent_stdout_sha256: string | null; repair_stdout_sha256: string | null };
export type RepairPatch = { relative_path: string; original_sha256: string; proposed_sha256: string; summary: string; diff: string; proposed_code: string };
export type RepairState = { project_id: string; job_id: string; task_id: string; snapshot_id: string; current: boolean; patch_status: string;
  current_patch: RepairPatch | null; investigation: SavedRepairInvestigation | null; can_generate: boolean; reason: string;
  revision_id: string | null; approval_check: RepairApprovalCheck | null;
  approval: { evidence: RepairApprovalCheck; approved_at: string; acknowledged_remaining_failures: boolean } | null;
  history: { id: string; parent_job_id: string; created_at: string; parent_sha256: string; proposed_sha256: string; parent_diff: string }[] };
export type RepairGenerated = { task_id: string; snapshot_id: string; candidate: CandidateIdentity; patch: RepairPatch; revision_id: string; parent_job_id: string };
export const getRepairState = (token: string, projectId: string, jobId: string) =>
  requestWithTokenRefresh(token, (accessToken) => apiClient.get(`${base(projectId)}/${encodeURIComponent(jobId)}/repair-state`, {
    headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", retry: 0,
  }).json<RepairState>());
export const generateTestRepair = (token: string, projectId: string, jobId: string,
  payload: { investigation_id: string; context_sha256: string; approval: "generate_repair" }) =>
  requestWithTokenRefresh(token, (accessToken) => apiClient.post(`${base(projectId)}/${encodeURIComponent(jobId)}/repair`, {
    headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", retry: 0, timeout: 270_000, json: payload,
  }).json<RepairGenerated>());
export const approveTestRepair = (token: string, projectId: string, taskId: string,
  payload: { status: "approved"; expected_snapshot_id: string; expected_proposed_sha256: string;
    repair_test_job_id: string; acknowledge_remaining_failures: boolean }) =>
  requestWithTokenRefresh(token, (accessToken) => apiClient.patch(`projects/${encodeURIComponent(projectId)}/tasks/${encodeURIComponent(taskId)}/patch`, {
    headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store", retry: 0, json: payload,
  }).json<{ id: string; patch_status: string; patch: RepairPatch | null }>());

export type TestExecutionCapabilities = {
  queued_runners: TestRunner[];
  queue_enabled: boolean;
  direct_enabled: boolean;
};

export type WorkerStatus = {
  availability: "online" | "offline" | "unknown";
  last_heartbeat_at: string | null;
};

export const getWorkerStatus = (token: string, projectId: string): Promise<WorkerStatus> =>
  requestWithTokenRefresh(token, (accessToken) => apiClient.get(
    `projects/${encodeURIComponent(projectId)}/tests/worker-status`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  ).json<WorkerStatus>());

export const getTestExecutionCapabilities = (token: string, projectId: string): Promise<TestExecutionCapabilities> =>
  requestWithTokenRefresh(token, (accessToken) => apiClient.get(
    `projects/${encodeURIComponent(projectId)}/tests/capabilities`,
    { headers: { Authorization: `Bearer ${accessToken}` }, cache: "no-store" },
  ).json<TestExecutionCapabilities>());

export const submitProjectTestJob = (
  token: string, projectId: string, requestId: string,
  snapshotId: string, runner: TestRunner, timeoutSeconds: number,
): Promise<ProjectTestJob> => requestWithTokenRefresh(token, (accessToken) =>
  apiClient.post(base(projectId), {
    headers: { Authorization: `Bearer ${accessToken}` },
    json: { execution_target: "saved_snapshot", request_id: requestId, expected_snapshot_id: snapshotId, runner, timeout_seconds: timeoutSeconds, approval: "run" },
  }).json<ProjectTestJob>(),
);

export const submitCandidateTestJob = (
  token: string, projectId: string, requestId: string,
  snapshotId: string, runner: TestRunner, timeoutSeconds: number, candidate: CandidateIdentity,
): Promise<ProjectTestJob> => requestWithTokenRefresh(token, (accessToken) =>
  apiClient.post(base(projectId), {
    headers: { Authorization: `Bearer ${accessToken}` },
    json: { execution_target: "proposed_patch", request_id: requestId, expected_snapshot_id: snapshotId,
      runner, timeout_seconds: timeoutSeconds, approval: "run", candidate },
  }).json<ProjectTestJob>(),
);

export const listProjectTestJobs = (token: string, projectId: string, offset = 0): Promise<ProjectTestJob[]> =>
  requestWithTokenRefresh(token, (accessToken) => apiClient.get(base(projectId), {
    headers: { Authorization: `Bearer ${accessToken}` }, searchParams: { offset, limit: 25 },
  }).json<ProjectTestJob[]>());

export const cancelProjectTestJob = (token: string, projectId: string, jobId: string): Promise<ProjectTestJob> =>
  requestWithTokenRefresh(token, (accessToken) => apiClient.post(`${base(projectId)}/${encodeURIComponent(jobId)}/cancel`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  }).json<ProjectTestJob>());
