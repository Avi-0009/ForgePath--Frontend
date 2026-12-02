import { useEffect, useState } from "react";
import { getPatchEvidence, type PatchEvidence } from "../../Api/ProjectTestJobs";
import { projectTestError } from "../../Api/Engineering";
import { createWorkspaceRequestGuard } from "../../store/useWorkspaceStore";
import { pollTestStatus } from "./testJobStatus";
import { evidenceMatches, evidenceLabel, type SelectedCandidate } from "./testTargets";

type View = { result: PatchEvidence | null; error: string };

const PatchTestEvidence = ({ token, selection }: { token: string; selection: SelectedCandidate }) => {
  const [view, setView] = useState<View>({ result: null, error: "" });
  const { projectId, snapshotId } = selection;
  const { task_id, relative_path, snapshot_sha256, original_sha256, proposed_sha256 } = selection.identity;
  useEffect(() => {
    let active = true;
    const current = createWorkspaceRequestGuard();
    const identity = { task_id, relative_path, snapshot_sha256, original_sha256, proposed_sha256 };
    const stop = pollTestStatus(async () => {
      try {
        const result = await getPatchEvidence(token, projectId, snapshotId, identity);
        if (!active || !current()) return;
        if (!evidenceMatches(result, projectId, snapshotId, identity)) {
          throw new Error("Returned test evidence does not match this proposal.");
        }
        setView({ result, error: "" });
      } catch (cause) {
        const error = await projectTestError(cause);
        if (active && current()) setView({ result: null, error });
      }
    }, 5000);
    return () => { active = false; stop(); };
  }, [token, projectId, snapshotId, task_id, relative_path, snapshot_sha256, original_sha256, proposed_sha256]);
  const result = view.result && evidenceMatches(view.result, projectId, snapshotId, selection.identity) ? view.result : null;
  const attempt = result?.latest_attempt;
  return <div className="mt-3 space-y-1 border-t border-app-line pt-3 text-xs">
    <p className="font-semibold">Patch-bound test evidence</p>
    {view.error ? <p role="alert" className="text-status-amber">Current evidence unavailable: {view.error}</p> :
      !result ? <p role="status" className="text-app-muted">Checking exact proposal identity…</p> : <>
        <p role="status" className={result.state === "passed" ? "text-status-green" : result.state === "not_tested" ? "text-app-muted" : "text-status-amber"}>{evidenceLabel(result.state)}</p>
        {attempt && <>
          <p className="text-app-muted">Latest matching attempt: {attempt.runner} · {attempt.status.replaceAll("_", " ")} · timeout {attempt.timeout_seconds}s</p>
          <p className="text-app-muted">Exit: {attempt.exit_code ?? "—"} · Duration: {attempt.duration_ms ?? "—"}{attempt.duration_ms !== null ? " ms" : ""}</p>
          <p className="break-all text-app-muted">Job: {attempt.id}</p>
          {attempt.finished_at && <p className="text-app-muted">Finished: {new Date(attempt.finished_at).toLocaleString()}</p>}
          {(attempt.stdout_truncated || attempt.stderr_truncated) && <p className="text-status-amber">Recorded output was truncated.</p>}
          <p className="text-app-muted">See Project test history for the recorded output.</p>
        </>}
        <p className="text-app-muted">Identity checked: {new Date(result.verified_at).toLocaleString()}</p>
      </>}
    <p className="text-app-muted">Only the latest attempt for these exact snapshot and file hashes is shown. Older versions remain in history. A runner result is not patch approval or proof of correctness.</p>
  </div>;
};

export default PatchTestEvidence;
