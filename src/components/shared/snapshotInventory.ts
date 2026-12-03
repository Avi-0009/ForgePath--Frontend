export type SnapshotInventory = {
  project_id: string;
  snapshot_id: string;
  file_count: number;
  total_bytes: number;
};

export const verifiedSnapshotInventory = (value: unknown, projectId: string, expectedSnapshotId?: string): SnapshotInventory | null => {
  if (!value || typeof value !== "object") return null;
  const data = value as Partial<SnapshotInventory>;
  if (data.project_id !== projectId || typeof data.snapshot_id !== "string" || !data.snapshot_id ||
      (expectedSnapshotId !== undefined && data.snapshot_id !== expectedSnapshotId) ||
      typeof data.file_count !== "number" || !Number.isSafeInteger(data.file_count) || data.file_count < 0 ||
      typeof data.total_bytes !== "number" || !Number.isSafeInteger(data.total_bytes) || data.total_bytes < 0) return null;
  return { project_id: data.project_id, snapshot_id: data.snapshot_id, file_count: data.file_count, total_bytes: data.total_bytes };
};

export const snapshotInventoryText = (snapshot: SnapshotInventory, compact = false): string =>
  `${snapshot.file_count.toLocaleString()} saved source ${snapshot.file_count === 1 ? "file" : "files"}${compact ? "" : ` · ${snapshot.total_bytes.toLocaleString()} bytes`}`;
