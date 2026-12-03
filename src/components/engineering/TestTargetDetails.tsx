import { SnapshotInventoryLabel } from "../shared/SnapshotInventoryLabel";
import { useEffect, useRef, useState } from "react";
import PatchTestEvidence from "./PatchTestEvidence";
import { getProjectTestSnapshot, projectTestError } from "../../Api/Engineering";
import { getPatchCandidates, type CandidatePage } from "../../Api/ProjectTestJobs";
import { createWorkspaceRequestGuard } from "../../store/useWorkspaceStore";
import { pollTestStatus } from "./testJobStatus";
import { candidateKey, revalidateSelection, selectCandidate, type ExecutionTarget, type SelectedCandidate } from "./testTargets";

type View = { page: CandidatePage | null; selected: string; stale: boolean; error: string };
const initialView: View = { page: null, selected: "", stale: false, error: "" };

const TestTargetDetails = ({ token, projectId, target, onCandidateChange, disabled }: {
  token: string; projectId: string; target: ExecutionTarget;
  onCandidateChange: (candidate: SelectedCandidate | null) => void; disabled: boolean;
}) => {
  const selectedRef = useRef("");
  const [view, setView] = useState(initialView);
  const [cursor, setCursor] = useState<{ after: string; snapshot: string } | null>(null);
  useEffect(() => {
    let active = true;
    const current = createWorkspaceRequestGuard();
    const stop = pollTestStatus(async () => {
      try {
        let page: CandidatePage;
        if (target === "proposed_patch") {
          page = await getPatchCandidates(token, projectId, cursor?.after ?? null);
        } else {
          const snapshot = await getProjectTestSnapshot(token, projectId);
          page = { project_id: snapshot.project_id, snapshot_id: snapshot.snapshot_id,
            snapshot_sha256: snapshot.sha256, items: [], next_after: null };
        }
        if (!active || !current()) return;
        if (page.project_id !== projectId) throw new Error("The returned project could not be verified.");
        if (cursor && cursor.snapshot !== page.snapshot_id) {
          selectedRef.current = "";
          onCandidateChange(null);
          setView({ ...initialView, stale: true });
          setCursor(null);
          return;
        }
        const previousKey = selectedRef.current;
        const selected = revalidateSelection(page, previousKey);
        selectedRef.current = selected;
        const currentItem = page.items.find((entry) => candidateKey(page, entry) === selected);
        if (previousKey && !currentItem) onCandidateChange(null);
        setView((previous) => ({ page, selected, stale: previous.stale || Boolean(previousKey && !selected), error: "" }));
      } catch (cause) {
        const error = await projectTestError(cause);
        if (active && current()) {
          if (selectedRef.current) onCandidateChange(null);
          selectedRef.current = "";
          setView((previous) => ({ ...initialView, error, stale: previous.stale || Boolean(previous.selected) }));
        }
      }
    }, 15000);
    return () => { active = false; stop(); };
  }, [token, projectId, target, cursor, onCandidateChange]);

  const { page, selected } = view;
  const item = page?.items.find((entry) => candidateKey(page, entry) === selected);
  const changePage = (after: string | null) => {
    selectedRef.current = "";
    onCandidateChange(null);
    setView(initialView);
    setCursor(after && page ? { after, snapshot: page.snapshot_id } : null);
  };
  return <div className="space-y-2 break-words text-xs">
    {target === "proposed_patch" && <p className="text-status-amber">Tests run the selected proposal in a disposable offline sandbox. Testing neither approves nor applies the patch.</p>}
    {view.error && <p role="alert">{view.error}</p>}
    {view.stale && <p role="status">The previous selection is no longer verified. Select a current proposal.</p>}
    {!page && !view.error && <p role="status">Checking the current snapshot…</p>}
    {page && <>
      <p className="break-all text-app-muted">Saved snapshot: {page.snapshot_id}</p>
      <SnapshotInventoryLabel projectId={projectId} expectedSnapshotId={page.snapshot_id} />
      {target === "proposed_patch" && <>
        {page.items.length ? <label className="block">Patch proposal
          <select className="mt-2 w-full rounded-lg border border-app-line bg-app-panel2 p-2.5 text-xs font-normal text-app-text" value={selected} disabled={disabled}
            onChange={(event) => {
              const value = event.target.value;
              const entry = page.items.find((candidate) => candidateKey(page, candidate) === value);
              selectedRef.current = entry ? value : "";
              onCandidateChange(entry ? selectCandidate(page, entry) : null);
              setView((old) => ({ ...old, selected: entry ? value : "", stale: false }));
            }}>
            <option value="">Choose a proposal</option>
            {page.items.map((entry) => <option key={entry.task_id} value={candidateKey(page, entry)}>{entry.title} · {entry.relative_path} · {entry.patch_status}</option>)}
          </select>
        </label> : <p role="status">{cursor || page.next_after ? "No eligible proposals on this page." : "No eligible proposals for this snapshot."}</p>}
        {item && <div className="space-y-1 break-all">
          <p>{item.title} · {item.relative_path} · {item.patch_status}</p>
          <p>Original {item.original_sha256.slice(0, 12)} → proposed {item.proposed_sha256.slice(0, 12)}</p>
          <details><summary className="cursor-pointer text-app-accent">Full SHA-256 hashes</summary>
            <p>Snapshot: {page.snapshot_sha256}</p><p>Original: {item.original_sha256}</p><p>Proposed: {item.proposed_sha256}</p>
          </details>
          <PatchTestEvidence key={candidateKey(page, item)} token={token} selection={selectCandidate(page, item)} />
        </div>}
        {cursor && <button type="button" className="btn" disabled={disabled} onClick={() => changePage(null)}>First page</button>}
        {page.next_after && <button type="button" className="btn" disabled={disabled} onClick={() => changePage(page.next_after)}>Next page</button>}
      </>}
    </>}
  </div>;
};

export default TestTargetDetails;
