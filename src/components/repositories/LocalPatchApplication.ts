import {
  prepareProjectReviewTaskPatchApplication,
  type ProjectPatchApplication,
  type ProjectReviewTask,
} from "../../Api/ProjectReviewTasks";
import {
  uploadProjectSnapshot,
  type SnapshotReceipt,
} from "../../Api/ProjectActivation";
import {
  collectLocalSnapshot,
  computeSnapshotSha256,
  decodeSourceBytes,
  sha256Text,
  verifyLocalPatchSnapshot,
} from "./LocalSnapshot";
import {
  getSavedFolder,
  requestFolderWritePermission,
} from "./SavedFolderAccess";
import type { ReadOnlyFolder } from "./ReadOnlyFolder";

type WritableFileHandle = FileSystemFileHandle & {
  createWritable: (options?: { keepExistingData?: boolean }) => Promise<{
    write: (data: string) => Promise<void>;
    close: () => Promise<void>;
    abort?: () => Promise<void>;
  }>;
};

const safePathParts = (relativePath: string): string[] => {
  if (!relativePath || relativePath.includes("\\") || relativePath.includes(":")) {
    throw new Error("The patch contains an unsafe file path.");
  }
  const parts = relativePath.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || part.startsWith("."))) {
    throw new Error("The patch contains an unsafe file path.");
  }
  return parts;
};

const existingFileHandle = async (
  root: FileSystemDirectoryHandle,
  relativePath: string,
): Promise<FileSystemFileHandle> => {
  const parts = safePathParts(relativePath);
  let directory = root;
  for (const part of parts.slice(0, -1)) {
    directory = await directory.getDirectoryHandle(part, { create: false });
  }
  return directory.getFileHandle(parts.at(-1)!, { create: false });
};

const readNormalizedFile = async (
  handle: FileSystemFileHandle,
  relativePath: string,
): Promise<string> => {
  const file = await handle.getFile();
  const extension = relativePath.toLowerCase().split(".").at(-1) ?? "";
  const content = decodeSourceBytes(new Uint8Array(await file.arrayBuffer()), extension);
  if (content === null) throw new Error("The target file is not supported text source.");
  return content;
};

const requireCurrent = (isCurrent: () => boolean) => {
  if (!isCurrent()) throw new Error("The session or project selection changed. Inspect the local folder before retrying; synchronization was stopped.");
};

// One local patch operation per project, including different tasks in the same
// source tree. Web Locks cover cooperating tabs on this origin. The set covers
// duplicate calls in this tab and the fallback when Web Locks are unavailable.
const activeApplications = new Set<string>();
const withLocalPatchLock = async <T>(key: string, operation: () => Promise<T>): Promise<T> => {
  const busy = () => new Error("A local patch operation is already in progress for this project.");
  if (activeApplications.has(key)) throw busy();
  activeApplications.add(key);
  try {
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (!locks) return await operation();
    return await locks.request(key, { ifAvailable: true }, async (lock) => {
      if (!lock) throw busy();
      return operation();
    });
  } finally {
    activeApplications.delete(key);
  }
};

const replaceFile = async (handle: FileSystemFileHandle, content: string, isCurrent: () => boolean): Promise<void> => {
  requireCurrent(isCurrent);
  const writable = await (handle as WritableFileHandle).createWritable({
    keepExistingData: false,
  });
  if (!isCurrent()) {
    await writable.abort?.();
    requireCurrent(isCurrent);
  }
  // Once writing starts, finish the file operation; never initiate a second
  // write or upload if the originating session has since become stale.
  try {
    await writable.write(content);
    await writable.close();
  } catch (error) {
    try { await writable.abort?.(); } catch { /* Preserve the original failure. */ }
    throw error;
  }
};

export const applyApprovedPatchToSavedFolder = async (
  token: string,
  userId: string,
  projectId: string,
  task: ProjectReviewTask,
  isCurrent: () => boolean = () => true,
): Promise<SnapshotReceipt> => withLocalPatchLock(`forgepath:local-patch:${projectId}`, async () => {
  requireCurrent(isCurrent);
  return applyLockedPatch(token, userId, projectId, task, isCurrent);
});

const validateAuthorization = (authorization: ProjectPatchApplication, projectId: string, task: ProjectReviewTask) => {
  if (authorization.project_id !== projectId || authorization.task_id !== task.id) {
    throw new Error("The server returned a mismatched patch authorization.");
  }
  if (authorization.snapshot_id !== task.snapshot_id ||
      authorization.relative_path !== task.path ||
      authorization.proposed_sha256 !== task.patch?.proposed_sha256) {
    throw new Error("The server returned a changed patch authorization. Refresh this task.");
  }
};

export const synchronizeManuallyAppliedPatch = async (
  token: string,
  projectId: string,
  task: ProjectReviewTask,
  folder: ReadOnlyFolder,
  isCurrent: () => boolean,
): Promise<SnapshotReceipt> => withLocalPatchLock(`forgepath:local-patch:${projectId}`, async () => {
  requireCurrent(isCurrent);
  const authorization = await prepareProjectReviewTaskPatchApplication(token, projectId, task);
  requireCurrent(isCurrent);
  validateAuthorization(authorization, projectId, task);
  const snapshot = await collectLocalSnapshot(folder);
  const verified = await verifyLocalPatchSnapshot(snapshot.files, authorization);
  if (!verified.alreadyWritten) {
    throw new Error("The approved patch is missing from the selected folder. Apply the downloaded diff locally, then select the folder again.");
  }
  // The bound upload rechecks current approval, evidence, base snapshot and
  // exact source transition under the server's project lock.
  return synchronizeApprovedPatch(token, projectId, task, authorization.snapshot_id,
    snapshot, verified.updatedSha256, isCurrent);
});

const applyLockedPatch = async (
  token: string,
  userId: string,
  projectId: string,
  task: ProjectReviewTask,
  isCurrent: () => boolean,
): Promise<SnapshotReceipt> => {
  const savedFolder = await getSavedFolder(userId, projectId).catch(() => {
    throw new Error("Saved folder access is unavailable. Download the approved diff and use read-only synchronization after applying it locally.");
  });
  requireCurrent(isCurrent);
  if (!savedFolder) {
    throw new Error("Reconnect this project's local folder before applying the patch.");
  }

  const authorization = await prepareProjectReviewTaskPatchApplication(
    token,
    projectId,
    task,
  );
  validateAuthorization(authorization, projectId, task);

  requireCurrent(isCurrent);
  const currentSnapshot = await collectLocalSnapshot(savedFolder.handle);
  const verified = await verifyLocalPatchSnapshot(currentSnapshot.files, authorization);

  requireCurrent(isCurrent);
  // A recovery upload never needs permission to write a local file.
  if (!verified.alreadyWritten && await requestFolderWritePermission(savedFolder.handle) !== "granted") {
    throw new Error("Write access to the selected local folder was not granted.");
  }

  requireCurrent(isCurrent);
  const confirmedAuthorization = await prepareProjectReviewTaskPatchApplication(
    token,
    projectId,
    task,
  );
  if (confirmedAuthorization.project_id !== projectId ||
      confirmedAuthorization.task_id !== task.id ||
      confirmedAuthorization.snapshot_id !== authorization.snapshot_id ||
      confirmedAuthorization.snapshot_sha256 !== authorization.snapshot_sha256 ||
      confirmedAuthorization.relative_path !== authorization.relative_path ||
      confirmedAuthorization.original_sha256 !== authorization.original_sha256 ||
      confirmedAuthorization.proposed_sha256 !== authorization.proposed_sha256 ||
      confirmedAuthorization.proposed_code !== authorization.proposed_code) {
    throw new Error("The approved patch changed during verification. Refresh this task.");
  }

  requireCurrent(isCurrent);
  const latestLocal = await collectLocalSnapshot(savedFolder.handle);
  const confirmedLocal = await verifyLocalPatchSnapshot(latestLocal.files, confirmedAuthorization);
  if (confirmedLocal.alreadyWritten !== verified.alreadyWritten ||
      confirmedLocal.updatedSha256 !== verified.updatedSha256) {
    throw new Error("The local folder changed during verification. Refresh the task before retrying.");
  }

  requireCurrent(isCurrent);
  if (verified.alreadyWritten) {
    // Exact approved overlay is already present; do not rewrite or roll it back.
    return synchronizeApprovedPatch(token, projectId, task, authorization.snapshot_id,
      latestLocal, verified.updatedSha256, isCurrent);
  }

  const target = await existingFileHandle(savedFolder.handle, authorization.relative_path);
  const originalContent = await readNormalizedFile(target, authorization.relative_path);
  if (await sha256Text(originalContent) !== authorization.original_sha256) {
    throw new Error("The target file changed before the patch could be applied.");
  }
  if (await sha256Text(authorization.proposed_code) !== authorization.proposed_sha256) {
    throw new Error("The authorized patch failed its integrity check.");
  }

  try {
    await replaceFile(target, authorization.proposed_code, isCurrent);
    requireCurrent(isCurrent);
    const writtenContent = await readNormalizedFile(target, authorization.relative_path);
    if (await sha256Text(writtenContent) !== authorization.proposed_sha256) {
      throw new Error("The browser could not verify the updated file.");
    }
  } catch (error) {
    // Never overwrite an unrelated edit during rollback, and never start a
    // rollback write under a stale session. Original content is already safe.
    requireCurrent(isCurrent);
    try {
      const observed = await readNormalizedFile(target, authorization.relative_path);
      const observedHash = await sha256Text(observed);
      if (observedHash !== authorization.original_sha256) {
        if (observedHash !== authorization.proposed_sha256) {
          throw new Error("The file changed outside the approved patch. Manual inspection is required.", { cause: error });
        }
        await replaceFile(target, originalContent, isCurrent);
      }
      const restoredContent = await readNormalizedFile(target, authorization.relative_path);
      if (await sha256Text(restoredContent) !== authorization.original_sha256) {
        throw new Error("The restored file did not match its original hash.", { cause: error });
      }
    } catch (restoreError) {
      throw new Error(
        "Patch verification failed and ForgePath could not restore the original file. Inspect it immediately.",
        { cause: restoreError },
      );
    }
    throw error;
  }

  requireCurrent(isCurrent);
  let updatedSnapshot;
  try {
    updatedSnapshot = await collectLocalSnapshot(savedFolder.handle);
  } catch (error) {
    // Never overwrite an unrelated edit during rollback, and never start a
    // rollback write under a stale session. Original content is already safe.
    requireCurrent(isCurrent);
    try {
      const observed = await readNormalizedFile(target, authorization.relative_path);
      const observedHash = await sha256Text(observed);
      if (observedHash !== authorization.original_sha256) {
        if (observedHash !== authorization.proposed_sha256) {
          throw new Error("The file changed outside the approved patch. Manual inspection is required.", { cause: error });
        }
        await replaceFile(target, originalContent, isCurrent);
      }
      const restoredContent = await readNormalizedFile(target, authorization.relative_path);
      if (await sha256Text(restoredContent) !== authorization.original_sha256) {
        throw new Error("The restored file did not match its original hash.", { cause: error });
      }
    } catch (restoreError) {
      throw new Error(
        "The updated folder was unsafe to snapshot and ForgePath could not restore the original file. Inspect it immediately.",
        { cause: restoreError },
      );
    }
    throw new Error(
      "The patch was rolled back because the updated folder could not form a safe snapshot.",
      { cause: error },
    );
  }
  // Never publish additional local edits as part of this approved transition.
  if (await computeSnapshotSha256(updatedSnapshot.files) !== verified.updatedSha256) {
    throw new Error("The local file was updated, but the source tree changed during application. Nothing was synchronized. Inspect the local folder before retrying.");
  }
  return synchronizeApprovedPatch(token, projectId, task, authorization.snapshot_id,
    updatedSnapshot, verified.updatedSha256, isCurrent);
};

const synchronizeApprovedPatch = async (
  token: string,
  projectId: string,
  task: ProjectReviewTask,
  baseSnapshotId: string,
  snapshot: Awaited<ReturnType<typeof collectLocalSnapshot>>,
  expectedSha256: string,
  isCurrent: () => boolean,
): Promise<SnapshotReceipt> => {
  requireCurrent(isCurrent);
  if (!task.patch) throw new Error("The approved patch is missing.");
  try {
    const receipt = await uploadProjectSnapshot(
      token, projectId, snapshot.files, snapshot.assetPaths, baseSnapshotId,
      { taskId: task.id, proposedSha256: task.patch.proposed_sha256 },
    );
    requireCurrent(isCurrent);
    if (receipt.project_id !== projectId || receipt.sha256 !== expectedSha256 ||
        !receipt.applied_patch_task_ids.includes(task.id)) {
      throw new Error("The server did not confirm this exact patch synchronization.");
    }
    return receipt;
  } catch (error) {
    const reason = error instanceof Error ? error.message : "snapshot upload failed";
    throw new Error(
      `The approved local change is present, but ForgePath could not confirm snapshot synchronization: ${reason}. ` +
      "Refresh the task first. If already applied, no further action is needed. " +
      "If still approved on the same snapshot, retry synchronization from the exact patched folder.",
      { cause: error },
    );
  }
};
