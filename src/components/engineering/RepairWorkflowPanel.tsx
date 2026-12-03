import { CopyableOutput } from "../shared/CopyableOutput";
import { useEffect, useRef, useState } from "react";
import { approveTestRepair, generateTestRepair, getRepairState, type ProjectTestJob, type RepairState } from "../../Api/ProjectTestJobs";
import { projectTestError } from "../../Api/Engineering";
import { createWorkspaceRequestGuard } from "../../store/useWorkspaceStore";

const RepairWorkflowPanel = ({ token, projectId, job }: { token: string; projectId: string; job: ProjectTestJob }) => {
  const [state, setState] = useState<RepairState | null>(null);
  const [consent, setConsent] = useState(false);
  const [inspected, setInspected] = useState(false);
  const [remaining, setRemaining] = useState(false);
  const [busy, setBusy] = useState<"load" | "generate" | "approve" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const locked = useRef(false);
  const alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  if (job.execution_target !== "proposed_patch" || !job.candidate || job.runner !== "pytest" || !["passed", "failed"].includes(job.status)) return null;
  const read = async () => {
    const data = await getRepairState(token, projectId, job.id);
    if (data.project_id !== projectId || data.job_id !== job.id || data.task_id !== job.candidate?.task_id || data.snapshot_id !== job.snapshot_id ||
        (data.current && data.current_patch?.proposed_sha256 !== job.candidate?.proposed_sha256)) throw new Error("Returned repair state does not match the job.");
    return data;
  };
  const resetConsent = () => { setConsent(false); setInspected(false); setRemaining(false); };
  const perform = async (kind: "load" | "generate" | "approve") => {
    if (locked.current) return;
    locked.current = true;
    const guard = createWorkspaceRequestGuard();
    const current = () => alive.current && guard();
    const selected = state;
    setBusy(kind); setError(""); setNotice(""); resetConsent();
    try {
      if (kind === "generate") {
        if (!selected?.can_generate || !selected.investigation || !consent) return;
        const saved = selected.investigation;
        const result = await generateTestRepair(token, projectId, job.id, { investigation_id: saved.id,
          context_sha256: saved.result.context_sha256, approval: "generate_repair" });
        if (!current()) return;
        if (result.task_id !== selected.task_id || result.snapshot_id !== job.snapshot_id || result.parent_job_id !== job.id ||
            result.candidate.proposed_sha256 === job.candidate?.proposed_sha256 || result.patch.proposed_sha256 !== result.candidate.proposed_sha256) {
          throw new Error("Repair response identity mismatch. Reload the saved workflow before taking action.");
        }
        setNotice("Repair saved as a new unapproved proposal. Inspect the new diff, then refresh Test Lab and select the new proposal by its SHA-256. Run pytest with the same timeout as this job.");
      } else if (kind === "approve") {
        if (!selected?.current || !selected.current_patch || !selected.approval_check?.eligible || selected.approval_check.job_id !== job.id ||
            !inspected || (selected.approval_check.remaining_failures.length > 0 && !remaining)) return;
        const result = await approveTestRepair(token, projectId, selected.task_id, { status: "approved", expected_snapshot_id: job.snapshot_id,
          expected_proposed_sha256: selected.current_patch.proposed_sha256, repair_test_job_id: job.id,
          acknowledge_remaining_failures: remaining });
        if (!current()) return;
        if (result.id !== selected.task_id || result.patch_status !== "approved" || result.patch?.proposed_sha256 !== selected.current_patch.proposed_sha256) {
          throw new Error("Approval response identity mismatch. Refresh before continuing.");
        }
        setNotice("Test-bound repair approval recorded. No local files were modified. Refresh Approvals / review tasks to access the existing apply and download actions.");
      }
      if (current()) { const data = await read(); if (current()) setState(data); }
    } catch (cause) {
      const message = await projectTestError(cause);
      if (current()) { setError(message); setState(null); }
    } finally {
      locked.current = false;
      if (current()) setBusy(null);
    }
  };
  const check = state?.approval_check;
  const approved = state?.patch_status === "approved" && state.approval?.evidence.job_id === job.id && check?.eligible && check.job_id === job.id;
  return <div className="mt-3 space-y-2 break-words border-t border-app-line pt-3 text-xs">
    <h4 className="font-semibold">Repair proposal and tested approval</h4>
    <p className="text-app-muted">Investigate a failed current proposal above, then load its saved investigation here. Generation does not run tests, approve, or modify project files. Test approval is a separate explicit decision.</p>
    <button type="button" className="btn" disabled={Boolean(busy)} onClick={() => void perform("load")}>Load / refresh repair workflow</button>
    {busy && <p role="status" className="text-app-muted">{busy === "generate" ? "Generating repair via your configured provider. Charges may apply; do not submit again." : "Verifying saved repair workflow…"}</p>}
    {error && <p role="alert" className="text-status-amber">{error}</p>}
    {notice && <p role="status" className="text-app-text">{notice}</p>}
    {state && <div className="space-y-2">
      {!state.current && <p className="text-status-amber">This job is historical. Its tested proposal is no longer the current revision. Its results are preserved and cannot approve the new revision.</p>}
      {state.investigation && <div className="space-y-1 border border-app-line rounded-lg p-2">
        <p className="font-semibold">Saved investigation · unverified AI interpretation</p>
        <p className="break-all">{state.investigation.context.failure_name}</p>
        <p>{state.investigation.result.diagnosis.summary}</p><p>{state.investigation.result.diagnosis.likely_cause}</p>
        <p className="break-all text-app-muted">Context SHA-256: {state.investigation.result.context_sha256}</p>
        <details><summary className="cursor-pointer text-app-accent">Exact repair context to send to AI</summary>
          <CopyableOutput text={JSON.stringify({ context: state.investigation.context, diagnosis: state.investigation.result.diagnosis }, null, 2)} label="repair context"><pre tabIndex={0} className="max-h-72 overflow-auto whitespace-pre-wrap wrap-break-words rounded bg-app-bg p-2 font-mono text-2xs">{JSON.stringify({ context: state.investigation.context, diagnosis: state.investigation.result.diagnosis }, null, 2)}</pre></CopyableOutput>
        </details>
        {state.can_generate && <>
          <p className="text-status-amber">This is a separate billable AI request with the displayed source and saved diagnosis. The old proposal and test evidence will be archived; the revised proposal will require fresh testing.</p>
          <label className="flex gap-2 items-start"><input type="checkbox" checked={consent} disabled={Boolean(busy)} onChange={(e) => setConsent(e.target.checked)} />I reviewed the repair context and authorize sending it to the configured provider.</label>
          <button type="button" className="btn btn-primary" disabled={!consent || Boolean(busy)} onClick={() => void perform("generate")}>Authorize AI repair generation</button>
        </>}
      </div>}
      {!state.can_generate && <p className="text-app-muted">{state.reason}</p>}
      {state.revision_id && state.current_patch && <div className="space-y-2 border-t border-app-line pt-2">
        <p className="font-semibold">Current repair proposal · {state.patch_status}</p>
        <p>{state.current_patch.summary}</p>
        <p className="break-all text-app-muted">SHA-256: {state.current_patch.proposed_sha256}</p>
        <CopyableOutput text={state.current_patch.diff} label="current repair diff"><pre tabIndex={0} className="max-h-80 overflow-auto whitespace-pre rounded bg-app-bg p-2 font-mono text-2xs">{state.current_patch.diff}</pre></CopyableOutput>
        {state.history.length > 0 && <details><summary className="cursor-pointer text-app-accent">Archived proposal revisions ({state.history.length})</summary>
          {state.history.map((item) => <div key={item.id} className="my-2 space-y-1 border-t border-app-line pt-2"><p className="break-all">Parent job: {item.parent_job_id}</p><p className="break-all text-app-muted">Archived SHA-256: {item.parent_sha256}</p><p className="break-all text-app-muted">Replacement SHA-256: {item.proposed_sha256}</p><CopyableOutput text={item.parent_diff} label="archived proposal diff"><pre className="max-h-56 overflow-auto whitespace-pre bg-app-bg p-2 font-mono text-2xs">{item.parent_diff}</pre></CopyableOutput></div>)}
        </details>}
      </div>}
      {check && <div className="space-y-2 border-t border-app-line pt-2">
        <p className="font-semibold">Exact repair test approval</p><p>{check.reason}</p>
        {check.job_id && <p className="break-all text-app-muted">Latest matching test: {check.job_id}</p>}
        {check.parent_job_id && <p className="break-all text-app-muted">Investigated parent test: {check.parent_job_id}</p>}
        {check.eligible && <><p>{check.before_passed} passed / {check.before_failed} failed → {check.after_passed} passed / {check.after_failed} failed</p>
          {check.remaining_failures.length > 0 && <><p className="text-status-amber">Full suite remains failed. Unresolved reported failures:</p><ul className="list-disc pl-5 break-all">{check.remaining_failures.map((name) => <li key={name}>{name}</li>)}</ul></>}
          <p className="text-app-muted">Reported counts and failure names do not prove identical coverage or correctness. Inspect the exact diff and raw test logs before approving.</p>
          {approved ? <p className="font-semibold">Approved against this exact test · no files applied.</p> : state.current && check.job_id === job.id && (state.patch_status === "ready" || state.patch_status === "approved") ? <>
            <label className="flex gap-2 items-start"><input type="checkbox" checked={inspected} disabled={Boolean(busy)} onChange={(e) => setInspected(e.target.checked)} />I inspected the current diff and recorded test results.</label>
            {check.remaining_failures.length > 0 && <label className="flex gap-2 items-start"><input type="checkbox" checked={remaining} disabled={Boolean(busy)} onChange={(e) => setRemaining(e.target.checked)} />I acknowledge that the listed failures remain and this is not a full-suite pass.</label>}
            <button type="button" className="btn btn-primary" disabled={Boolean(busy) || !inspected || (check.remaining_failures.length > 0 && !remaining)} onClick={() => void perform("approve")}>Approve this tested repair</button>
          </> : <p className="text-app-muted">Open the latest exact repair job to approve its evidence.</p>}
        </>}
      </div>}
    </div>}
  </div>;
};

export default RepairWorkflowPanel;
