import type { CandidatePage, PatchCandidate } from "../../Api/ProjectTestJobs";

export type ExecutionTarget = "saved_snapshot" | "proposed_patch";
export const canExecuteTarget = (target: ExecutionTarget) => target === "saved_snapshot";

export const candidateKey = (page: CandidatePage, item: PatchCandidate) =>
  JSON.stringify([page.project_id, page.snapshot_id, page.snapshot_sha256, item.task_id,
    item.relative_path, item.original_sha256, item.proposed_sha256]);

export const revalidateSelection = (page: CandidatePage, selected: string) =>
  page.items.some((item) => candidateKey(page, item) === selected) ? selected : "";
