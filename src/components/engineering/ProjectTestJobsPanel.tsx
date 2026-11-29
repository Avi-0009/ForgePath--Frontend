import { useEffect, useState } from "react";
import { cancelProjectTestJob, listProjectTestJobs, type ProjectTestJob } from "../../Api/ProjectTestJobs";
import { engineeringError } from "../../Api/Engineering";
import { createWorkspaceRequestGuard } from "../../store/useWorkspaceStore";

const ProjectTestJobsPanel = ({ token, projectId, revision }: { token: string; projectId: string; revision: number }) => {
  const [jobs, setJobs] = useState<ProjectTestJob[]>([]);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const isCurrent = createWorkspaceRequestGuard();
    const allowed = () => active && isCurrent();
    const load = async () => {
      try {
        const rows = await listProjectTestJobs(token, projectId, offset);
        if (allowed()) { setJobs(rows); setError(""); }
      } catch (cause) {
        const message = await engineeringError(cause);
        if (allowed()) setError(message);
      } finally {
        if (allowed()) { setLoading(false); timer = setTimeout(() => void load(), 5000); }
      }
    };
    void load();
    return () => { active = false; clearTimeout(timer); };
  }, [token, projectId, revision, offset, refresh]);

  const cancel = async (job: ProjectTestJob) => {
    if (pending) return;
    const isCurrent = createWorkspaceRequestGuard();
    setPending(job.id);
    try {
      await cancelProjectTestJob(token, projectId, job.id);
      if (isCurrent()) setRefresh((value) => value + 1);
    } catch (cause) {
      const message = await engineeringError(cause);
      if (isCurrent()) setError(message);
    } finally {
      if (isCurrent()) setPending(null);
    }
  };

  return <section className="rounded-panel border border-app-line bg-app-panel p-4 sm:p-5">
    <h2 className="text-sm font-bold">Project test history</h2>
    <p className="mt-2 text-xs text-app-muted">Approved jobs run in a separate worker. Status and bounded output persist across refreshes.</p>
    {error && <p role="alert" className="mt-3 text-xs text-status-amber">{error}</p>}
    {loading ? <p role="status" className="mt-3 text-xs">Loading jobs…</p> : !jobs.length && <p className="mt-3 text-xs text-app-muted">No project test jobs on this page.</p>}
    <ul className="mt-3 space-y-3">{jobs.map((job) => <li key={job.id} className="rounded-lg border border-app-line p-3 text-xs">
      <p>{job.runner} · {job.status.replaceAll("_", " ")} · {new Date(job.created_at).toLocaleString()}</p>
      <p className="mt-1 break-all text-app-muted">Snapshot: {job.snapshot_id}</p>
      <p className="mt-1 break-all text-app-muted">Job: {job.id}</p>
      {job.status === "queued" && <p className="mt-1 text-app-muted">Waiting for the Test Lab worker. Check that it is running if this persists.</p>}
      {job.started_at && <p className="mt-1 text-app-muted">Started: {new Date(job.started_at).toLocaleString()}</p>}
      {job.finished_at && <p className="mt-1 text-app-muted">Finished: {new Date(job.finished_at).toLocaleString()}</p>}
      {job.duration_ms !== null && <p className="mt-1 text-app-muted">Duration: {job.duration_ms} ms · Exit: {job.exit_code ?? "—"}</p>}
      {job.cancel_requested_at && job.status === "running" && <p role="status" className="mt-2 text-app-muted">Cancellation requested; waiting for worker cleanup.</p>}
      {job.error_message && <p role="alert" className="mt-2 text-status-amber">{job.error_message}</p>}
      {(job.status === "queued" || job.status === "running") && !job.cancel_requested_at && <button type="button" className="btn mt-2" disabled={pending !== null} onClick={() => void cancel(job)}>Cancel job</button>}
      {job.stdout !== null && <div className="mt-3"><p className="text-app-muted">stdout{job.stdout_truncated ? " (truncated)" : ""}</p><pre tabIndex={0} className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap wrap-break-words rounded bg-app-bg p-2 font-mono text-2xs">{job.stdout || "(no output)"}</pre></div>}
      {job.stderr !== null && <div className="mt-3"><p className="text-app-muted">stderr{job.stderr_truncated ? " (truncated)" : ""}</p><pre tabIndex={0} className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap wrap-break-words rounded bg-app-bg p-2 font-mono text-2xs">{job.stderr || "(no output)"}</pre></div>}
    </li>)}</ul>
    <div className="mt-3 flex gap-2">
      <button type="button" className="btn" disabled={loading || offset === 0} onClick={() => { setLoading(true); setJobs([]); setOffset((value) => Math.max(0, value - 25)); }}>Previous</button>
      <button type="button" className="btn" disabled={loading || jobs.length < 25} onClick={() => { setLoading(true); setJobs([]); setOffset((value) => value + 25); }}>Next</button>
    </div>
  </section>;
};

export default ProjectTestJobsPanel;
