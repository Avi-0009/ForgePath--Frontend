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
    <h2 className="text-sm font-bold">Queued test history</h2>
    <p className="mt-2 text-xs text-app-muted">Saved approvals survive page refreshes. Worker execution is not available in this release; queued jobs can be cancelled here.</p>
    {error && <p role="alert" className="mt-3 text-xs text-status-amber">{error}</p>}
    {loading ? <p role="status" className="mt-3 text-xs">Loading jobs…</p> : !jobs.length && <p className="mt-3 text-xs text-app-muted">No queued test history on this page.</p>}
    <ul className="mt-3 space-y-3">{jobs.map((job) => <li key={job.id} className="rounded-lg border border-app-line p-3 text-xs">
      <p>{job.runner} · {job.status.replaceAll("_", " ")} · {new Date(job.created_at).toLocaleString()}</p>
      <p className="mt-1 break-all text-app-muted">Snapshot: {job.snapshot_id}</p>
      <p className="mt-1 break-all text-app-muted">Job: {job.id}</p>
      {job.status === "queued" && <button type="button" className="btn mt-2" disabled={pending !== null} onClick={() => void cancel(job)}>Cancel queued job</button>}
    </li>)}</ul>
    <div className="mt-3 flex gap-2">
      <button type="button" className="btn" disabled={loading || offset === 0} onClick={() => { setLoading(true); setJobs([]); setOffset((value) => Math.max(0, value - 25)); }}>Previous</button>
      <button type="button" className="btn" disabled={loading || jobs.length < 25} onClick={() => { setLoading(true); setJobs([]); setOffset((value) => value + 25); }}>Next</button>
    </div>
  </section>;
};

export default ProjectTestJobsPanel;
