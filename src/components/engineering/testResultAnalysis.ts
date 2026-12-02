import type { JobAnalysis, ProjectTestJob } from "../../Api/ProjectTestJobs";

export const analysisMatchesJob = (analysis: JobAnalysis, job: ProjectTestJob, projectId: string) =>
  analysis.project_id === projectId && job.project_id === projectId && analysis.snapshot_id === job.snapshot_id &&
  analysis.execution_target === job.execution_target && analysis.report.job_id === job.id &&
  analysis.report.runner === job.runner && analysis.report.timeout_seconds === job.timeout_seconds &&
  analysis.report.status === job.status && analysis.report.finished_at === job.finished_at &&
  (job.execution_target === "proposed_patch" ? Boolean(job.candidate &&
    analysis.snapshot_sha256 === job.candidate.snapshot_sha256 && analysis.comparison) : analysis.comparison === null);
