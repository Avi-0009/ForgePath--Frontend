import { CopyableOutput } from "../shared/CopyableOutput";
import { useEffect, useRef, useState } from "react";
import {
  previewFailureInvestigation, investigateTestFailure, type InvestigationPreview,
  type InvestigationResult, type JobAnalysis, type ProjectTestJob,
} from "../../Api/ProjectTestJobs";
import { projectTestError } from "../../Api/Engineering";
import { createWorkspaceRequestGuard } from "../../store/useWorkspaceStore";
import { sameCandidate } from "./testTargets";

const FailureInvestigationPanel = ({ token, projectId, job, analysis }: {
  token: string; projectId: string; job: ProjectTestJob; analysis: JobAnalysis;
}) => {
  const [failure, setFailure] = useState("");
  const [extraOne, setExtraOne] = useState("");
  const [extraTwo, setExtraTwo] = useState("");
  const [preview, setPreview] = useState<InvestigationPreview | null>(null);
  const [result, setResult] = useState<InvestigationResult | null>(null);
  const [busy, setBusy] = useState<"preview" | "investigate" | null>(null);
  const [error, setError] = useState("");
  const locked = useRef(false);
  const alive = useRef(false);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const failures = analysis.report.summary.failures.filter((item) => Boolean(item.detail));
  const supported = job.status === "failed" && job.runner === "pytest" && job.exit_code === 1 &&
    analysis.report.summary.state === "parsed" && analysis.report.summary.failure_list_complete && failures.length > 0;
  if (!supported) return null;
  const paths = [extraOne.trim(), extraTwo.trim()].filter(Boolean);
  const selection = { failure_name: failure, additional_paths: paths };
  const valid = failures.some((item) => item.name === failure) && new Set(paths).size === paths.length;
  const clear = () => { setPreview(null); setResult(null); setError(""); };
  const requestPreview = async () => {
    if (!valid || locked.current) return;
    locked.current = true;
    const guard = createWorkspaceRequestGuard();
    const current = () => alive.current && guard();
    setBusy("preview"); clear();
    try {
      const data = await previewFailureInvestigation(token, projectId, job.id, selection);
      if (!current()) return;
      const context = data.context;
      if (context.project_id !== projectId || context.job_id !== job.id || context.snapshot_id !== job.snapshot_id ||
          context.snapshot_sha256 !== analysis.snapshot_sha256 || context.execution_target !== job.execution_target ||
          !sameCandidate(context.candidate, job.candidate) || context.failure_name !== failure ||
          JSON.stringify(context.additional_paths) !== JSON.stringify(paths) || !/^[a-f0-9]{64}$/.test(data.context_sha256)) {
        throw new Error("The returned context does not match the selected failure and job.");
      }
      setPreview(data);
    } catch (cause) {
      const message = await projectTestError(cause);
      if (current()) setError(message);
    } finally {
      locked.current = false;
      if (current()) setBusy(null);
    }
  };
  const runInvestigation = async () => {
    if (!preview || locked.current || !valid) return;
    const approved = preview;
    locked.current = true;
    const guard = createWorkspaceRequestGuard();
    const current = () => alive.current && guard();
    setBusy("investigate"); setResult(null); setError(""); setPreview(null);
    try {
      const data = await investigateTestFailure(token, projectId, job.id, {
        ...selection, context_sha256: approved.context_sha256, approval: "investigate",
      });
      if (!current()) return;
      if (data.project_id !== projectId || data.job_id !== job.id || data.snapshot_id !== job.snapshot_id ||
          data.failure_name !== failure || data.context_sha256 !== approved.context_sha256) {
        throw new Error("The returned investigation does not match the approved context.");
      }
      setResult(data);
    } catch (cause) {
      const message = await projectTestError(cause);
      if (current()) setError(message);
    } finally {
      locked.current = false;
      if (current()) setBusy(null);
    }
  };
  const context = preview?.context;
  return <div className="mt-3 space-y-2 border-t border-app-line pt-3 text-xs break-words">
    <h4 className="font-semibold">Investigate failed test</h4>
    <p className="text-app-muted">Select one reported pytest failure from a current, verified snapshot. Investigations of ready proposals are saved for later repair. No test rerun, patch generation, approval or file changes.</p>
    <label className="block">Failed test
      <select value={failure} disabled={Boolean(busy)} onChange={(event) => { setFailure(event.target.value); clear(); }}
        className="mt-1 w-full rounded-lg border border-app-line bg-app-panel2 p-2 text-app-text">
        <option value="">Choose a failed test</option>
        {failures.map((item) => <option key={item.name} value={item.name}>{item.name}</option>)}
      </select>
    </label>
    <p className="text-app-muted">The selected test file and, for a patch run, original and proposed versions of the patched file are included automatically. Optionally include up to two exact relative snapshot paths.</p>
    <label className="block">Additional source path 1 (optional)
      <input className="mt-1 w-full rounded-lg border border-app-line bg-app-panel2 p-2 text-app-text" value={extraOne} maxLength={1024} disabled={Boolean(busy)} onChange={(event) => { setExtraOne(event.target.value); clear(); }} placeholder="e.g. stockroom/application.py" />
    </label>
    <label className="block">Additional source path 2 (optional)
      <input className="mt-1 w-full rounded-lg border border-app-line bg-app-panel2 p-2 text-app-text" value={extraTwo} maxLength={1024} disabled={Boolean(busy)} onChange={(event) => { setExtraTwo(event.target.value); clear(); }} placeholder="Exact relative source path" />
    </label>
    <button type="button" className="btn" disabled={!valid || Boolean(busy)} onClick={() => void requestPreview()}>Preview investigation context</button>
    {busy && <p role="status" className="text-app-muted">{busy === "preview" ? "Verifying recorded failure and source…" : "AI investigation in progress. Do not submit another request. Leaving this page may discard the result; charges may still apply."}</p>}
    {error && <p role="alert" className="text-status-amber">{error}</p>}
    {preview && context && <div className="space-y-2 border-t border-app-line pt-2">
      <p className="font-semibold">Review data to send to AI</p>
      <p className="text-status-amber">The selected failure summary, matching baseline detail (when available), job identity and source excerpts below will be sent to your configured AI provider. Charges or platform quota may apply. No automatic retry or paid-provider fallback is added. For a ready candidate, the context and resulting diagnosis are stored in your project task for subsequent repair.</p>
      <p className="break-all">{context.failure_name}</p><p>{context.failure_detail}</p>
      {context.baseline_detail && <p className="text-app-muted">Baseline: {context.baseline_detail}</p>}
      {context.excerpts.map((source) => <details key={source.source_id}>
        <summary className="cursor-pointer break-all text-app-accent">{source.source_id} · {source.relative_path} · {source.version}{source.truncated ? " · excerpt truncated" : ""}</summary>
        <CopyableOutput text={source.text} label="source excerpt"><pre tabIndex={0} className="mt-1 max-h-56 overflow-auto whitespace-pre-wrap wrap-break-words rounded bg-app-bg p-2 font-mono text-2xs">{source.text}</pre></CopyableOutput>
      </details>)}
      <details><summary className="cursor-pointer text-app-accent">Full context to send</summary><CopyableOutput text={JSON.stringify(context, null, 2)} label="investigation context"><pre tabIndex={0} className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap wrap-break-words rounded bg-app-bg p-2 font-mono text-2xs">{JSON.stringify(context, null, 2)}</pre></CopyableOutput></details>
      <p className="break-all text-app-muted">Context SHA-256: {preview.context_sha256}</p>
      <div className="flex flex-wrap gap-2"><button type="button" className="btn" onClick={clear}>Cancel</button><button type="button" className="btn btn-primary" onClick={() => void runInvestigation()}>Authorize AI investigation</button></div>
    </div>}
    {result && <div className="space-y-2 border-t border-app-line pt-2">
      <p className="font-semibold">AI investigation · unverified interpretation</p>
      <p className="break-all text-app-muted">Provider: {result.provider} · {result.api_model} · Job: {result.job_id}</p>
      <p className="break-all text-app-muted">Context SHA-256: {result.context_sha256}</p>
      <p>{result.diagnosis.summary}</p>
      <p className="font-semibold">Likely cause</p><p>{result.diagnosis.likely_cause}</p>
      <p className="font-semibold">Patch effect</p><p>{result.diagnosis.patch_effect}</p>
      <p className="font-semibold">Evidence quotes</p>
      <ul className="space-y-1">{result.diagnosis.evidence.map((item, i) => <li key={i} className="break-all"><p className="text-app-muted">{item.source_id}</p><CopyableOutput text={item.quote} label="evidence quotation"><pre className="whitespace-pre-wrap wrap-break-words">{item.quote}</pre></CopyableOutput></li>)}</ul>
      {result.diagnosis.files_to_inspect.length > 0 && <><p className="font-semibold">Files to inspect</p><ul>{result.diagnosis.files_to_inspect.map((path, i) => <li key={i} className="break-all">{path}</li>)}</ul></>}
      <p className="font-semibold">Recommended checks</p><ul className="space-y-1">{result.diagnosis.recommended_checks.map((text, i) => <li key={i}>{text}</li>)}</ul>
      {result.diagnosis.limitations.length > 0 && <><p className="font-semibold">Limitations</p><ul className="space-y-1">{result.diagnosis.limitations.map((text, i) => <li key={i}>{text}</li>)}</ul></>}
      <p className="text-app-muted">Quotes were checked against the approved context, but AI reasoning may be wrong. For a ready candidate, load the saved investigation in Repair proposal and tested approval below. Other investigations are session-only. This is not a saved repair, patch approval, or new test evidence.</p>
    </div>}
  </div>;
};

export default FailureInvestigationPanel;
