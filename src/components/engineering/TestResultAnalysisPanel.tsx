import { useEffect, useState } from "react";
import FailureInvestigationPanel from "./FailureInvestigationPanel";
import RepairWorkflowPanel from "./RepairWorkflowPanel";
import { getTestJobAnalysis, type JobAnalysis, type ProjectTestJob, type RunReport, type ReportedCounts } from "../../Api/ProjectTestJobs";
import { projectTestError } from "../../Api/Engineering";
import { createWorkspaceRequestGuard } from "../../store/useWorkspaceStore";
import { analysisMatchesJob } from "./testResultAnalysis";

const countFields = ["passed", "failed", "skipped", "errors", "xfailed", "xpassed", "deselected", "cancelled", "todo"] as const;
const Counts = ({ counts, unit, delta = false }: { counts: ReportedCounts; unit: string; delta?: boolean }) => (
  <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
    {countFields.filter((key, i) => i < 3 || counts[key] !== 0).map((key) => <span key={key} className={key === "failed" || key === "errors" ? "text-status-amber" : "text-app-text"}>
      {delta && counts[key] > 0 ? "+" : ""}{counts[key]} {key}
    </span>)}<span className="text-app-muted">({unit} counts)</span>
  </p>
);

const Report = ({ report }: { report: RunReport }) => <div className="space-y-1">
  {report.summary.counts && report.summary.unit ? <Counts counts={report.summary.counts} unit={report.summary.unit} /> :
    <p className="text-status-amber">Structured results unavailable.</p>}
  {report.summary.reason && <p className="text-app-muted">{report.summary.reason}</p>}
  {report.summary.failures.length > 0 && <details className="break-words">
    <summary className="cursor-pointer text-app-accent">Reported failures ({report.summary.failures.length}{report.summary.failure_list_complete ? "" : ", partial list"})</summary>
    <ul className="mt-1 space-y-1">{report.summary.failures.map((failure) => <li key={failure.name} className="break-all">
      <p>{failure.name}</p>{failure.detail && <p className="text-app-muted">{failure.detail}</p>}
    </li>)}</ul>
  </details>}
</div>;

const AnalysisContent = ({ analysis }: { analysis: JobAnalysis }) => {
  const comparison = analysis.comparison;
  return <div className="mt-2 space-y-3 break-words border-t border-app-line pt-3">
    <h3 className="font-semibold">Structured test results</h3>
    <Report report={analysis.report} />
    {comparison && <div className="space-y-2 border-t border-app-line pt-2">
      <h4 className="font-semibold">Saved snapshot vs proposed patch</h4>
      <p className="text-app-muted">Latest prior saved-snapshot attempt with the same snapshot ID, SHA-256, runner and timeout. Historical comparison; not current patch approval.</p>
      {comparison.baseline && <div className="space-y-1">
        <p className="break-all text-app-muted">Baseline job: {comparison.baseline.job_id}</p>
        <p className="text-app-muted">{comparison.baseline.runner} · {comparison.baseline.status} · timeout {comparison.baseline.timeout_seconds}s
          {comparison.baseline.finished_at && <> · {new Date(comparison.baseline.finished_at).toLocaleString()}</>}</p>
        <Report report={comparison.baseline} />
      </div>}
      {comparison.reason && <p className="text-status-amber">{comparison.reason}</p>}
      {comparison.delta && analysis.report.summary.unit && <div className="space-y-1">
        <p className="font-semibold">Change (proposed minus saved)</p>
        <Counts counts={comparison.delta} unit={analysis.report.summary.unit} delta />
      </div>}
      {comparison.failure_comparison_available && <div className="space-y-2">
        <p>{comparison.resolved.length} no longer reported failed · {comparison.introduced.length} newly reported failed · {comparison.persistent.length} persistent</p>
        <p className="text-app-muted">{comparison.persistent.filter((failure) => failure.detail_status === "changed").length} persistent failures with changed reported details</p>
        {comparison.resolved.length > 0 && <details><summary className="cursor-pointer text-app-accent">No longer reported failed</summary><ul className="mt-1 space-y-1">{comparison.resolved.map((name) => <li key={name} className="break-all">{name}</li>)}</ul></details>}
        {comparison.introduced.length > 0 && <details><summary className="cursor-pointer text-app-accent">Newly reported failures</summary><ul className="mt-1 space-y-1">{comparison.introduced.map((name) => <li key={name} className="break-all">{name}</li>)}</ul></details>}
        {comparison.persistent.length > 0 && <ul className="space-y-2">{comparison.persistent.map((failure) => <li key={failure.name} className="break-all">
          <p>{failure.name}</p>
          {failure.detail_status === "changed" ? <><p className="text-status-amber">Reported failure details changed</p><p className="text-app-muted">Before: {failure.before}</p><p className="text-app-muted">After: {failure.after}</p></> :
            <p className="text-app-muted">{failure.detail_status === "same" ? "Reported summary unchanged" : "Failure detail comparison unavailable"}</p>}
        </li>)}</ul>}
      </div>}
    </div>}
    <p className="text-app-muted">Parsed runner output is not independent proof of correctness or of identical test coverage. A missing failure may mean a test was changed or not run. Raw logs remain the source of these summaries.</p>
  </div>;
};

const TestResultAnalysis = ({ token, projectId, job }: { token: string; projectId: string; job: ProjectTestJob }) => {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<JobAnalysis | null>(null);
  const [error, setError] = useState("");
  const jobId = job.id;
  useEffect(() => {
    if (!open) return;
    let active = true;
    const current = createWorkspaceRequestGuard();
    getTestJobAnalysis(token, projectId, jobId).then((data) => {
      if (active && current()) setResult(data);
    }).catch(async (cause) => {
      const message = await projectTestError(cause);
      if (active && current()) setError(message);
    });
    return () => { active = false; };
  }, [open, token, projectId, jobId]);
  const matches = result !== null && analysisMatchesJob(result, job, projectId);
  return <div className="mt-3 text-xs">
    <button type="button" className="btn" aria-expanded={open} onClick={() => { setResult(null); setError(""); setOpen((previous) => !previous); }}>
      {open ? "Hide structured results" : "View structured results"}
    </button>
    {open && (error ? <p role="alert" className="mt-2 text-status-amber">{error}</p> : result && matches ? <><AnalysisContent analysis={result} /><FailureInvestigationPanel key={`${projectId}:${jobId}`} token={token} projectId={projectId} job={job} analysis={result} /><RepairWorkflowPanel key={`repair:${projectId}:${jobId}`} token={token} projectId={projectId} job={job} /></> :
      result ? <p role="alert" className="mt-2 text-status-amber">The returned analysis does not match this job.</p> :
      <p role="status" className="mt-2 text-app-muted">Reading recorded test output…</p>)}
  </div>;
};

export default TestResultAnalysis;
