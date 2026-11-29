import { apiClient } from "./Auth";
import { requestWithTokenRefresh } from "./AuthenticatedRequest";
import type { TestRunner } from "./Engineering";

export type ProjectTestJob = {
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
  stdout: string | null;
  stderr: string | null;
  stdout_truncated: boolean;
  stderr_truncated: boolean;
  error_message: string | null;
};

const base = (projectId: string) => `projects/${encodeURIComponent(projectId)}/tests/jobs`;

export const submitProjectTestJob = (
  token: string, projectId: string, requestId: string,
  snapshotId: string, runner: TestRunner, timeoutSeconds: number,
): Promise<ProjectTestJob> => requestWithTokenRefresh(token, (accessToken) =>
  apiClient.post(base(projectId), {
    headers: { Authorization: `Bearer ${accessToken}` },
    json: { request_id: requestId, expected_snapshot_id: snapshotId, runner, timeout_seconds: timeoutSeconds, approval: "run" },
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
