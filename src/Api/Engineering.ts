import { HTTPError } from "ky";

import { apiClient } from "./Auth";
import { requestWithTokenRefresh } from "./AuthenticatedRequest";
import type { WorkflowDetail } from "./AgentRuns";

export type TestRunner = "pytest" | "npm" | "go";
export type Decision = "approve" | "reject" | "cancel" | "select_file";

export interface TestExecutionResult {
  execution_id: string;
  workspace_root: string;
  runner: TestRunner;
  status: "passed" | "failed" | "timed_out" | "error";
  command: string[];
  exit_code: number | null;
  duration_ms: number;
  stdout: string;
  stderr: string;
  stdout_truncated: boolean;
  stderr_truncated: boolean;
  started_at: string;
  finished_at: string;
}

export type ProjectTestExecutionResult = Omit<TestExecutionResult, "workspace_root"> & {
  project_id: string;
  snapshot_id: string;
};

export type ProjectTestSnapshot = {
  project_id: string;
  snapshot_id: string;
  file_count: number;
  total_bytes: number;
  sha256: string;
};

const authenticated = requestWithTokenRefresh;

export const getProjectTestSnapshot = (
  token: string,
  projectId: string,
): Promise<ProjectTestSnapshot> =>
  authenticated(token, (validToken) =>
    apiClient.get(`projects/${encodeURIComponent(projectId)}/snapshot`, {
      headers: { Authorization: `Bearer ${validToken}` },
    }).json<ProjectTestSnapshot>(),
  );

export const executeProjectTests = (
  token: string,
  projectId: string,
  expectedSnapshotId: string,
  runner: TestRunner,
  timeoutSeconds: number,
): Promise<ProjectTestExecutionResult> =>
  authenticated(token, (validToken) =>
    apiClient.post(`projects/${encodeURIComponent(projectId)}/tests/run`, {
      headers: { Authorization: `Bearer ${validToken}` },
      json: {
        expected_snapshot_id: expectedSnapshotId,
        runner,
        timeout_seconds: timeoutSeconds,
        approval: "run",
      },
      timeout: (timeoutSeconds + 90) * 1000,
    }).json<ProjectTestExecutionResult>(),
  );

export const executeLocalTests = async (
  token: string,
  workspaceRoot: string,
  runner: TestRunner,
  timeoutSeconds: number,
): Promise<TestExecutionResult> =>
  authenticated(token, (validToken) =>
    apiClient.post("test-execution/run", {
      headers: { Authorization: `Bearer ${validToken}` },
      json: {
        workspace_root: workspaceRoot,
        runner,
        timeout_seconds: timeoutSeconds,
        approval: "run",
      },
      timeout: (timeoutSeconds + 30) * 1000,
    }).json<TestExecutionResult>(),
  );

export const resumeWorkflow = async (
  token: string,
  threadId: string,
  action: Decision,
  selectedFile?: string,
): Promise<WorkflowDetail> =>
  authenticated(token, (validToken) =>
    apiClient.post(`agent/workflows/${encodeURIComponent(threadId)}/resume`, {
      headers: { Authorization: `Bearer ${validToken}` },
      json: action === "select_file"
        ? { action, selected_file: selectedFile }
        : { action },
      timeout: 300_000,
    }).json<WorkflowDetail>(),
  );

export const engineeringError = async (error: unknown): Promise<string> => {
  if (error instanceof HTTPError) {
    if (error.response.status === 401) return "Session expired. Sign in again.";
    if (error.response.status === 403) return "You are not permitted to use this workspace.";
    if (error.response.status === 404) return "This workflow or workspace no longer exists.";
    if (error.response.status === 409) return "The checkpoint changed. Refresh before making a decision.";
    if (error.response.status === 503) return "The test runner or agent runtime is unavailable.";
    try {
      const data: unknown = await error.response.clone().json();
      if (data && typeof data === "object" && "detail" in data && typeof data.detail === "string") return data.detail;
    } catch { /* keep fallback */ }
    return `Request failed (HTTP ${error.response.status}).`;
  }
  return error instanceof Error ? error.message : "An unexpected error occurred.";
};

export const projectTestError = async (error: unknown): Promise<string> => {
  if (error instanceof HTTPError) {
    if (error.response.status === 404) return "Project or saved snapshot unavailable. Open Repositories and activate the source folder again.";
    if (error.response.status === 409) return "The project snapshot changed. Refresh and approve the new snapshot before running tests.";
    if (error.response.status === 503) {
      try {
        const data: unknown = await error.response.clone().json();
        if (data && typeof data === "object" && "detail" in data && typeof data.detail === "string") return data.detail;
      } catch { /* keep fallback */ }
      return "Isolated test execution is unavailable. Try again later.";
    }
  }
  return engineeringError(error);
};
