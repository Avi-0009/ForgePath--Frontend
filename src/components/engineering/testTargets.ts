import type { CandidateIdentity, CandidatePage, PatchCandidate, PatchEvidence, EvidenceState, TestExecutionCapabilities } from "../../Api/ProjectTestJobs";
import type { TestRunner } from "../../Api/Engineering";

export type ExecutionTarget = "saved_snapshot" | "proposed_patch";
export const canExecuteTarget = (target: ExecutionTarget, hasCandidate = false) =>
  target === "saved_snapshot" || (target === "proposed_patch" && hasCandidate);

const localRunners: readonly TestRunner[] = ["pytest", "npm", "go"];

export const testExecutionOptions = (
  capabilities: TestExecutionCapabilities | undefined, target: ExecutionTarget, preferQueue: boolean, preferredRunner: TestRunner,
) => {
  const allowDirect = capabilities?.direct_enabled === true && target === "saved_snapshot";
  const queued = !allowDirect || preferQueue;
  const runners = queued ? localRunners.filter((runner) => capabilities?.queued_runners?.includes(runner)) : localRunners;
  const runner = runners.includes(preferredRunner) ? preferredRunner : runners[0];
  const enabled = runner !== undefined && (queued ? capabilities?.queue_enabled === true : allowDirect);
  return { allowDirect, queued, runners, runner, enabled };
};

export type SelectedCandidate = {
  key: string;
  projectId: string;
  snapshotId: string;
  title: string;
  identity: CandidateIdentity;
};

export const selectCandidate = (page: CandidatePage, item: PatchCandidate): SelectedCandidate => ({
  key: candidateKey(page, item), projectId: page.project_id, snapshotId: page.snapshot_id, title: item.title,
  identity: { task_id: item.task_id, relative_path: item.relative_path, snapshot_sha256: page.snapshot_sha256,
    original_sha256: item.original_sha256, proposed_sha256: item.proposed_sha256 },
});

export const sameCandidate = (left: CandidateIdentity | null, right: CandidateIdentity | null) =>
  left === null || right === null ? left === right : left.task_id === right.task_id &&
  left.relative_path === right.relative_path && left.snapshot_sha256 === right.snapshot_sha256 &&
  left.original_sha256 === right.original_sha256 && left.proposed_sha256 === right.proposed_sha256;

export const candidateKey = (page: CandidatePage, item: PatchCandidate) =>
  JSON.stringify([page.project_id, page.snapshot_id, page.snapshot_sha256, item.task_id,
    item.relative_path, item.original_sha256, item.proposed_sha256]);

export const revalidateSelection = (page: CandidatePage, selected: string) =>
  page.items.some((item) => candidateKey(page, item) === selected) ? selected : "";

export const evidenceMatches = (evidence: PatchEvidence, projectId: string, snapshotId: string, identity: CandidateIdentity) =>
  evidence.project_id === projectId && evidence.snapshot_id === snapshotId &&
  Boolean(evidence.candidate) && sameCandidate(evidence.candidate, identity);

export const evidenceLabel = (state: EvidenceState) => ({
  not_tested: "Not tested for this exact proposal",
  pending: "Latest matching attempt pending",
  passed: "Passed · latest matching attempt",
  failed: "Failed · latest matching attempt",
  inconclusive: "Inconclusive · latest matching attempt",
})[state];
