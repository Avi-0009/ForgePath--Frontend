/** Reconnect only a folder matching the current eligible-source snapshot. */
type SnapshotIdentity = {
  project_id: string;
  snapshot_id: string;
  sha256: string;
};

type ReconnectOperations = {
  readSnapshot: () => Promise<SnapshotIdentity>;
  hashFolder: () => Promise<string>;
  remember: () => Promise<void>;
  isCurrent: () => boolean;
};

export const verifyAndRememberLocalFolder = async (
  projectId: string,
  operations: ReconnectOperations,
): Promise<SnapshotIdentity> => {
  const ensureCurrent = () => {
    if (!operations.isCurrent()) throw new Error("The account session changed. Reconnect again.");
  };
  ensureCurrent();
  const expected = await operations.readSnapshot();
  ensureCurrent();
  if (expected.project_id !== projectId) throw new Error("The snapshot belongs to a different project.");
  const actualHash = await operations.hashFolder();
  ensureCurrent();
  if (actualHash !== expected.sha256) {
    throw new Error("The selected folder does not match the active source snapshot. Nothing was reconnected or uploaded.");
  }
  // A different snapshot ID is a conflict even if its eligible source hash is identical.
  const latest = await operations.readSnapshot();
  ensureCurrent();
  if (latest.project_id !== projectId || latest.snapshot_id !== expected.snapshot_id || latest.sha256 !== expected.sha256) {
    throw new Error("The active snapshot changed during verification. Reconnect again.");
  }
  await operations.remember();
  ensureCurrent();
  return latest;
};
