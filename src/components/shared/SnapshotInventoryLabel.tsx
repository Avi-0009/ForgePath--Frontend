import { useEffect, useState } from "react";
import { readSnapshotAvailability } from "../../Api/ProjectActivation";
import { useAuthStore } from "../../store/useAuthStore";
import { createWorkspaceRequestGuard, useWorkspaceStore } from "../../store/useWorkspaceStore";
import { snapshotInventoryText, verifiedSnapshotInventory, type SnapshotInventory } from "./snapshotInventory";

type Props = { projectId: string | null | undefined; expectedSnapshotId?: string; compact?: boolean; activeLabel?: boolean };
type View = { status: "checking" | "ready" | "missing" | "unavailable"; snapshot: SnapshotInventory | null };

const SnapshotInventoryRead = ({ token, projectId, expectedSnapshotId, compact, activeLabel }: Props & { token: string; projectId: string }) => {
  const [view, setView] = useState<View>({ status: "checking", snapshot: null });
  useEffect(() => {
    let active = true;
    const current = createWorkspaceRequestGuard();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = async () => {
      try {
        const result = await readSnapshotAvailability(token, projectId);
        if (!active || !current()) return;
        const snapshot = verifiedSnapshotInventory(result.snapshot, projectId, expectedSnapshotId);
        setView({ status: snapshot && result.state === "ready" ? "ready" : result.state === "missing" ? "missing" : "unavailable", snapshot });
      } catch {
        if (active && current()) setView({ status: "unavailable", snapshot: null });
      } finally {
        if (active && current()) timer = setTimeout(() => void read(), 15000);
      }
    };
    void read();
    return () => { active = false; if (timer !== undefined) clearTimeout(timer); };
  }, [token, projectId, expectedSnapshotId]);
  const text = view.status === "ready" && view.snapshot ? snapshotInventoryText(view.snapshot, compact) :
    view.status === "missing" ? "No saved snapshot" : view.status === "checking" ? "Checking source inventory…" : "Source inventory unavailable";
  return <span className="text-2xs text-app-muted" title={view.snapshot && view.status === "ready" ? `Saved snapshot ${view.snapshot.snapshot_id} · ${view.snapshot.total_bytes.toLocaleString()} bytes. Eligible saved source only; not live folder contents.` : undefined}>{activeLabel ? "Active project · " : ""}{text}</span>;
};

export const SnapshotInventoryLabel = ({ projectId, expectedSnapshotId, compact, activeLabel }: Props) => {
  const token = useAuthStore((state) => state.token);
  const userId = useAuthStore((state) => state.user?.id);
  const sessionVersion = useWorkspaceStore((state) => state.sessionVersion);
  if (!token || !userId || !projectId) return null;
  return <SnapshotInventoryRead key={JSON.stringify([userId, sessionVersion, projectId, expectedSnapshotId])} token={token} projectId={projectId} expectedSnapshotId={expectedSnapshotId} compact={compact} activeLabel={activeLabel} />;
};
