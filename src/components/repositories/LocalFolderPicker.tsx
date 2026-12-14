import { snapshotInventoryText, verifiedSnapshotInventory } from "../shared/snapshotInventory";
import { CopyableOutput } from "../shared/CopyableOutput";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import NativeModal from "../accessibility/NativeModal";
import { createWorkspaceRequestGuard } from "../../store/useWorkspaceStore";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock3,
  BookOpen,
  Ellipsis,
  FileCode2,
  Folder,
  FolderOpen,
  LoaderCircle,
  LockKeyhole,
  X,
} from "lucide-react";
import { useAuthStore } from "../../store/useAuthStore";
import {
  createProject,
  readSnapshotAvailability,
  deleteProject,
  projectErrorDetail,
  type SnapshotAvailabilityInfo,
  getProject,
  getLatestProjectReview,
  uploadProjectSnapshot,
  listProjects,
  type ActivatedProject,
  type ProjectReview,
  type SnapshotReceipt,
} from "../../Api/ProjectActivation";
import { collectLocalSnapshot, computeSnapshotSha256 } from "./LocalSnapshot";
import { verifyAndRememberLocalFolder } from "./ReconnectLocalFolder";
import { folderEntries, getNativeDirectoryPicker, readOnlyFolderFromFiles, supportsDirectoryInput, type FolderEntry, type LocalFolder } from "./ReadOnlyFolder";
import {
  folderPermission,
  forgetFolder,
  listSavedFolders,
  saveFolder,
  type SavedFolderAccess,
} from "./SavedFolderAccess";
import { forgetDeletedProject, getActiveProjectId, getProjectSelectionRevision, setActiveProjectId, useActiveProjectId, useRestoreLastProject } from "../../store/useActiveProjectId";
import { getProjectTestSnapshot } from "../../Api/Engineering";
import { useInitialReviewSubmission } from "../reviews/useInitialReviewSubmission";

const nativeAccessDeniedByBrowser = (cause: unknown) =>
  cause instanceof DOMException && (cause.name === "NotAllowedError" || cause.name === "SecurityError");

type Entry = {
  name: string;
  kind: "file" | "directory";
  handle: FolderEntry;
};

type FolderLocation = {
  name: string;
  handle: LocalFolder;
};

const MAX_ENTRIES = 300;
const MAX_PREVIEW_BYTES = 512 * 1024;

const blockedDirectories = new Set([
  ".git",
  ".svn",
  ".hg",
  "node_modules",
  "dist",
  "build",
  ".next",
  ".nuxt",
  ".venv",
  "venv",
  "__pycache__",
  ".pytest_cache",
  "coverage",
  "vendor",
  "target",
]);

const blockedFileNames = new Set([
  ".env",
  ".npmrc",
  ".pypirc",
  ".netrc",
  "id_rsa",
  "id_ed25519",
  "credentials",
  "credentials.json",
  "secrets.json",
  "config.json.secret",
]);

const blockedExtensions = [
  ".pem",
  ".key",
  ".p12",
  ".pfx",
  ".jks",
  ".keystore",
  ".sqlite",
  ".db",
  ".exe",
  ".dll",
  ".bin",
  ".zip",
  ".7z",
  ".rar",
];

const allowedPreviewExtensions = new Set([
  "ts",
  "tsx",
  "js",
  "jsx",
  "mjs",
  "cjs",
  "py",
  "go",
  "rs",
  "java",
  "kt",
  "c",
  "h",
  "cpp",
  "hpp",
  "cs",
  "rb",
  "php",
  "swift",
  "html",
  "css",
  "scss",
  "json",
  "yaml",
  "yml",
  "toml",
  "md",
  "txt",
  "sql",
  "sh",
  "ps1",
  "xml",
  "vue",
  "svelte",
]);

const isBlocked = (
  name: string,
  kind: "file" | "directory",
): boolean => {
  const lower = name.toLowerCase();

  if (kind === "directory") {
    return (
      blockedDirectories.has(lower) ||
      lower === ".ssh" ||
      lower === ".aws" ||
      lower === ".azure" ||
      lower === ".config"
    );
  }

  return (
    blockedFileNames.has(lower) ||
    lower.startsWith(".env.") ||
    lower.includes("secret") ||
    lower.includes("credential") ||
    lower.includes("private_key") ||
    blockedExtensions.some((extension) =>
      lower.endsWith(extension),
    )
  );
};

const isPreviewable = (name: string): boolean => {
  const extension = name.toLowerCase().split(".").at(-1);
  return Boolean(
    extension && allowedPreviewExtensions.has(extension),
  );
};

const listDirectory = async (
  directory: LocalFolder,
): Promise<{ entries: Entry[]; truncated: boolean }> => {
  const entries: Entry[] = [];
  let truncated = false;

  for await (const handle of folderEntries(directory)) {
    if (isBlocked(handle.name, handle.kind)) {
      continue;
    }

    if (entries.length >= MAX_ENTRIES) {
      truncated = true;
      break;
    }

    entries.push({
      name: handle.name,
      kind: handle.kind,
      handle,
    });
  }

  entries.sort((a, b) => {
    if (a.kind !== b.kind) {
      return a.kind === "directory" ? -1 : 1;
    }
    return a.name.localeCompare(b.name);
  });

  return { entries, truncated };
};

type LocalFolderPickerProps = {
  refreshSignal?: number;
};

const LocalFolderPicker = ({ refreshSignal = 0 }: LocalFolderPickerProps) => {
  const token = useAuthStore((state) => state.token);
  const userId = useAuthStore((state) => state.user?.id);
  const activeProjectId = useActiveProjectId();
  const restoreLastProject = useRestoreLastProject();
  const [availability, setAvailability] = useState<{ userId: string; items: Record<string, SnapshotAvailabilityInfo> } | null>(null);
  const [availabilityRevision, setAvailabilityRevision] = useState(0);
  const [recoveryProjectId, setRecoveryProjectId] = useState<string | null>(null);
  const reconnectingRef = useRef(false);
  const readOnlyInput = useRef<HTMLInputElement>(null);
  const readOnlySelection = useRef<((files: File[]) => Promise<void>) | null>(null);
  const canSelectReadOnly = supportsDirectoryInput();
  const canOpenNative = Boolean(getNativeDirectoryPicker());
  const [nativeDenied, setNativeDenied] = useState(false);
  const activationInFlight = useRef(false);
  const mountedPicker = useRef(false);
  useEffect(() => {
    mountedPicker.current = true;
    return () => { mountedPicker.current = false; };
  }, []);
  const [reconnectNotice, setReconnectNotice] = useState<{ error: boolean; message: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ActivatedProject | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const deletingRef = useRef(false);
  const [activeSnapshotId, setActiveSnapshotId] = useState<string | null>(null);
  const submission = useInitialReviewSubmission(userId, activeProjectId, activeSnapshotId);
  const reviewRevision = useRef(0);
  const [locations, setLocations] = useState<FolderLocation[]>([]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selectedFile, setSelectedFile] = useState("");
  const [preview, setPreview] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [loadedProject, setActiveProject] =
    useState<ActivatedProject | null>(null);

  const activeProject =
    token && loadedProject?.id === activeProjectId
      ? loadedProject
      : null;

  const [receipt, setReceipt] = useState<SnapshotReceipt | null>(null);
  const [loadedReview, setReview] =
    useState<ProjectReview | null>(null);

  const review =
    token &&
    activeProject &&
    loadedReview?.project_id === activeProject.id &&
    loadedReview.snapshot_id === activeSnapshotId
      ? loadedReview
      : null;

  const [pendingProjectId, setPendingProjectId] = useState<string | null>(null);
  const [activationMessage, setActivationMessage] = useState("");
  const [projectsLoading, setProjectsLoading] = useState(Boolean(token));
  const [projectsError, setProjectsError] = useState("");

  const [ownedProjectsData, setOwnedProjectsData] =
    useState<{
      userId: string;
      items: ActivatedProject[];
    } | null>(null);

  const ownedProjects =
    ownedProjectsData &&
    userId &&
    ownedProjectsData.userId === userId
      ? ownedProjectsData.items
      : [];

  const [targetData, setTargetData] =
    useState<{
      userId: string;
      value: string;
    } | null>(null);

  const projectTarget =
    targetData &&
    userId &&
    targetData.userId === userId
      ? targetData.value
      : "";

  const setProjectTarget = (value: string) => {
    setTargetData(
      userId ? { userId, value } : null
    );
  };

  const [preparedSnapshot, setPreparedSnapshot] = useState<{
    handle: LocalFolder;
    files: number;
    sha256: string;
    assetPaths: string[];
    bytes: number;
    skipped: number;
    skippedUnrecognizedText: string[];
    directories: number;
  } | null>(null);

  const [savedData, setSavedData] = useState<{
    userId: string;
    folders: SavedFolderAccess[];
    permissions: Record<string, PermissionState>;
  } | null>(null);

  const savedFolders = userId && savedData?.userId === userId
    ? savedData.folders
    : [];
  const unlinkedSavedFolders = projectsLoading || ownedProjectsData?.userId !== userId
    ? []
    : projectsError
      ? savedFolders
      : savedFolders.filter((folder) => !ownedProjects.some((project) => project.id === folder.projectId));

  useEffect(() => {
    if (!userId || !token) return;
    let cancelled = false;

    void (async () => {
      try {
        const folders = await listSavedFolders(userId);
        const permissions: Record<string, PermissionState> = {};
        await Promise.all(folders.map(async (folder) => {
          try {
            permissions[folder.id] = await folderPermission(folder.handle);
          } catch {
            permissions[folder.id] = "denied";
          }
        }));
        if (!cancelled) setSavedData({ userId, folders, permissions });
      } catch {
        if (!cancelled) setError("Saved folder access is unavailable in this browser. Use a fresh folder selection to continue.");
      }
    })();

    return () => { cancelled = true; };
  }, [token, userId, refreshSignal]);

  const root = locations[0];
  const current = locations.at(-1);

  useEffect(() => {
    if (!token || !userId) {
      return;
    }

    let mounted = true;

    void listProjects(token)
      .then(({ items }) => {
        if (mounted) {
          setOwnedProjectsData({
            userId,
            items: items.filter(
              (project) => project.status !== "archived"
            ),
          });
          setProjectsError("");
        }
      })
      .catch(() => {
        if (mounted) {
          setOwnedProjectsData({
            userId,
            items: [],
          });
          setProjectsError("Could not load your previous project sessions.");
        }
      })
      .finally(() => {
        if (mounted) setProjectsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [token, userId, refreshSignal, availabilityRevision]);

  useEffect(() => {
    if (!token || !userId || !ownedProjectsData || ownedProjectsData.userId !== userId) return;
    let cancelled = false;
    const guard = createWorkspaceRequestGuard();
    const projects = ownedProjectsData.items;
    void (async () => {
      await Promise.resolve();
      if (cancelled || !guard()) return;
      setAvailability({ userId, items: {} });
      for (let start = 0; start < projects.length; start += 6) {
        if (cancelled || !guard()) return;
        const results = await Promise.all(projects.slice(start, start + 6).map(async (project) =>
          [project.id, await readSnapshotAvailability(token, project.id)] as const));
        if (cancelled || !guard()) return;
        setAvailability((previous) => ({ userId, items: { ...(previous?.userId === userId ? previous.items : {}), ...Object.fromEntries(results) } }));
      }
    })();
    return () => { cancelled = true; };
  }, [token, userId, ownedProjectsData, availabilityRevision, refreshSignal]);

  useEffect(() => {
    if (!token || !userId) {
      return;
    }
    const savedId = activeProjectId;
    if (!savedId) {
      return;
    }

    let mounted = true;

    const guard = createWorkspaceRequestGuard();
    void (async () => {
      try {
        const project = await getProject(token, savedId);
        if (project.status !== "ready") throw new Error("Project not ready");
        const snapshot = await getProjectTestSnapshot(token, savedId);
        if (mounted && guard() && getActiveProjectId(userId) === savedId) {
          setActiveProject(project);
          setActiveSnapshotId(snapshot.snapshot_id);
        }
      } catch {
        if (mounted && guard() && getActiveProjectId(userId) === savedId) {
          setActiveProjectId(userId, null);
          setActiveProject(null);
          setActiveSnapshotId(null);
          setReceipt(null);
          setReview(null);
          setActivationMessage("The selected project is unavailable. Check its snapshot in previous sessions.");
        }
      }
    })();
    return () => { mounted = false; };
  }, [token, userId, activeProjectId]);

  useEffect(() => {
    if (!token || !activeProject?.id) {
      return;
    }
    let mounted = true;
    const refresh = async () => {
      const revision = reviewRevision.current;
      try {
        const latest = await getLatestProjectReview(token, activeProject.id);
        if (mounted && revision === reviewRevision.current) setReview(latest);
      } catch {
        // No completed or running review yet. Project activation remains valid.
      }
    };
    void refresh();
    const poll = window.setInterval(() => void refresh(), 4000);
    return () => { mounted = false; window.clearInterval(poll); };
  }, [activeProject?.id, token]);

  const previewSelection = async () => {
    if (!current || loading) return;

    setLoading(true);
    setError("");
    setPreparedSnapshot(null);

    try {
      const snapshot = await collectLocalSnapshot(current.handle);
      const sha256 = await computeSnapshotSha256(snapshot.files);

      setPreparedSnapshot({
        handle: current.handle,
        files: snapshot.files.length,
        sha256,
        assetPaths: snapshot.assetPaths,
        bytes: snapshot.totalBytes,
        skipped: snapshot.skippedFiles,
        skippedUnrecognizedText: snapshot.skippedUnrecognizedText,
        directories: snapshot.scannedDirectories,
      });
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Unable to preview this folder.",
      );
    } finally {
      setLoading(false);
    }
  };

  const confirmSelection = async () => {
    const restoring = recoveryProjectId !== null;
    if (
      !current ||
      !token ||
      !userId ||
      !projectTarget ||
      activationInFlight.current ||
      loading ||
      preparedSnapshot?.handle !== current.handle ||
      (recoveryProjectId !== null && (projectTarget !== recoveryProjectId || current.handle !== root?.handle))
    ) {
      return;
    }

    const sessionCurrent = createWorkspaceRequestGuard();
    const guard = () => mountedPicker.current && sessionCurrent();
    let selectionRevision = getProjectSelectionRevision(userId);
    const isCurrent = () => guard() && getProjectSelectionRevision(userId) === selectionRevision;
    activationInFlight.current = true;
    setLoading(true);
    setError("");
    setActivationMessage("Preparing eligible source files locally…");

    try {
      const snapshot = await collectLocalSnapshot(current.handle);
      const sha256 = await computeSnapshotSha256(snapshot.files);
      if (!isCurrent()) return;

      if (
        sha256 !== preparedSnapshot.sha256 ||
        snapshot.files.length !== preparedSnapshot.files ||
        snapshot.totalBytes !== preparedSnapshot.bytes ||
        JSON.stringify(snapshot.assetPaths) !== JSON.stringify(preparedSnapshot.assetPaths) ||
        JSON.stringify(snapshot.skippedUnrecognizedText) !==
          JSON.stringify(preparedSnapshot.skippedUnrecognizedText)
      ) {
        setPreparedSnapshot(null);
        setProjectTarget(recoveryProjectId ?? "");

        throw new Error(
          "Files changed since preview. Preview the folder again before confirming.",
        );
      }

      setActivationMessage(
        `Uploading ${snapshot.files.length} permitted files…`,
      );

      const projectId =
        recoveryProjectId ?? pendingProjectId ??
        (projectTarget === "new"
          ? (await createProject(token, current.name)).id
          : projectTarget);

      if (!isCurrent()) return;
      setPendingProjectId(projectId);

      const uploaded = await uploadProjectSnapshot(
        token,
        projectId,
        snapshot.files,
        snapshot.assetPaths,
        restoring ? "missing" : undefined,
      );

      if (!isCurrent()) return;
      const project = await getProject(token, projectId);
      if (!isCurrent()) return;
      setActiveSnapshotId(uploaded.snapshot_id);
      setReview(null);
      setActiveProjectId(userId, project.id);
      selectionRevision = getProjectSelectionRevision(userId);
      setReceipt(uploaded);
      setActiveProject(project);

      setOwnedProjectsData((previous) => ({
        userId,
        items: [
          project,
          ...(
            previous?.userId === userId
              ? previous.items
              : []
          ).filter(
            (item) => item.id !== project.id
          ),
        ],
      }));

      setProjectTarget(project.id);
      setPreparedSnapshot(null);
      setPendingProjectId(null);

      const handle = current.handle;
      if (!("readOnly" in handle)) {
        try {
          await saveFolder(userId, project.id, handle);
          if (!isCurrent()) return;
          const id = `${userId}:${project.id}`;
          setSavedData((previous) => ({
            userId,
            folders: [{ id, userId, projectId: project.id, folderName: current.name, handle },
              ...(previous?.userId === userId ? previous.folders : []).filter((item) => item.projectId !== project.id)],
            permissions: { ...(previous?.userId === userId ? previous.permissions : {}), [id]: "granted" },
          }));
        } catch {
          if (isCurrent()) setError("Project saved, but this browser could not remember the folder handle.");
        }
      }

      if (!isCurrent()) return;
      if (restoring) {
        setRecoveryProjectId(null);
        setAvailabilityRevision((value) => value + 1);
        setActivationMessage("Snapshot restored to the existing project. A new snapshot version is active. Earlier history remains tied to its original version; no AI review was requested.");
        return;
      }
      setActivationMessage(
        "Project activated. Source snapshot saved." +
          (uploaded.applied_patch_count > 0
            ? ` Detected ${uploaded.applied_patch_count} approved patch${uploaded.applied_patch_count === 1 ? "" : "es"} in this snapshot.`
            : ""),
      );
      await submission.submit(userId, project.id, uploaded.snapshot_id, recordReview);
    } catch (cause) {
      if (!isCurrent()) return;
      const message = await projectErrorDetail(cause,
        cause instanceof Error && !("response" in cause)
          ? cause.message
          : "Project activation failed. Please check the backend and retry.");
      if (!isCurrent()) return;
      setError(message);
      if (restoring) setAvailabilityRevision((value) => value + 1);

      setActivationMessage("");
    } finally {
      activationInFlight.current = false;
      if (guard()) setLoading(false);
    }
  };

  const recordReview = (result: ProjectReview) => {
    reviewRevision.current += 1;
    setReview(result);
  };

  const retryInitialReview = () => {
    if (!userId || !activeProject || !activeSnapshotId || !submission.issue?.retryable || submission.pending ||
        (review && review.status !== "failed" && review.status !== "interrupted")) return;
    if (!window.confirm("Retry the initial review of this saved snapshot? AI charges may apply.")) return;
    void submission.submit(userId, activeProject.id, activeSnapshotId, recordReview);
  };

  const forgetActiveProject = () => {
    if (userId) setActiveProjectId(userId, null);
    setActiveProject(null);
    setActiveSnapshotId(null);
    setReceipt(null);
    setReview(null);
    setActivationMessage("Active-project preference cleared. The saved project was not deleted.");
  };

  const openProjectSession = async (projectId: string) => {
    if (!token || !userId || loading) return;
    setLoading(true);
    setError("");
    setActivationMessage("");
    const guard = createWorkspaceRequestGuard();
    try {
      const project = await getProject(token, projectId);
      if (project.status !== "ready") throw new Error("Project is not ready");
      const snapshot = await getProjectTestSnapshot(token, project.id);
      if (!guard()) return;
      clearSelection();
      setActiveSnapshotId(snapshot.snapshot_id);
      setActiveProjectId(userId, project.id);
      setActiveProject(project);
      setProjectTarget(project.id);
      setReceipt(null);
      setReview(null);
      setActivationMessage(
        `Opened ${project.name}. Its saved snapshot and workflow history are now active.`,
      );
    } catch {
      setError(
        "Could not open this project session. Verify that its saved snapshot is available, or activate the source folder again."
      );
    } finally {
      setLoading(false);
    }
  };

  const reopenSavedFolder = async (folder: SavedFolderAccess) => {
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      // Request access only in response to the user's click.
      const permission = await folderPermission(folder.handle, true);
      if (permission !== "granted") {
        throw new Error("Folder access was not granted. Select it again with Open local folder.");
      }
      const result = await listDirectory(folder.handle);
      setLocations([{ name: folder.folderName, handle: folder.handle }]);
      setEntries(result.entries);
      setTruncated(result.truncated);
      setSelectedFile("");
      setPreview("");
      setPreparedSnapshot(null);
      setPendingProjectId(null);
      setRecoveryProjectId(null);
      setProjectTarget(folder.projectId);
      setSavedData((previous) => {
        if (!previous || previous.userId !== userId) return previous;
        return {
          ...previous,
          permissions: { ...previous.permissions, [folder.id]: "granted" },
        };
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Saved folder is unavailable.");
    } finally {
      setLoading(false);
    }
  };

  const disconnectSavedFolder = async (folder: SavedFolderAccess) => {
    if (!userId || loading) return;
    try {
      await forgetFolder(userId, folder.projectId);
      setSavedData((previous) => {
        if (!previous || previous.userId !== userId) return previous;
        return {
          ...previous,
          folders: previous.folders.filter((item) => item.id !== folder.id),
        };
      });
      if (locations.some((location) => location.handle === folder.handle)) {
        clearSelection();
      }
    } catch {
      setError("Could not forget the saved folder handle.");
    }
  };

  const selectReadOnlyFolder = (onSelect: (folder: LocalFolder) => Promise<void>) => {
    const isCurrent = createWorkspaceRequestGuard();
    readOnlySelection.current = async (files) => {
      if (isCurrent()) await onSelect(readOnlyFolderFromFiles(files));
    };
    readOnlyInput.current?.click();
  };

  const reconnectLocalFolder = async (projectId: string, selected?: LocalFolder) => {
    if (!token || !userId || loading || deletingRef.current || reconnectingRef.current) return;
    const guard = createWorkspaceRequestGuard();
    const picker = getNativeDirectoryPicker();
    setReconnectNotice(null);
    if (!selected && !picker) return;
    reconnectingRef.current = true;
    setLoading(true);
    try {
      // The picker must be invoked directly from the user gesture, before any await.
      const handle = selected ?? await picker!.call(window, { id: "forgepath-local-repository", mode: "read" });
      if (!guard()) return;
      if (!selected) setNativeDenied(false);
      let remembered = false;
      const verified = await verifyAndRememberLocalFolder(projectId, {
        readSnapshot: () => getProjectTestSnapshot(token, projectId),
        hashFolder: async () => computeSnapshotSha256((await collectLocalSnapshot(handle)).files),
        remember: async () => {
          if ("readOnly" in handle) return;
          try {
            await saveFolder(userId, projectId, handle);
            remembered = true;
          } catch {
            // Snapshot verification is useful even when storage is blocked.
          }
        },
        isCurrent: guard,
      });
      if (!guard()) return;
      if (remembered && !("readOnly" in handle)) {
        const id = `${userId}:${projectId}`;
        setSavedData((previous) => ({
          userId,
          folders: [{ id, userId, projectId, folderName: handle.name, handle },
            ...(previous?.userId === userId ? previous.folders : []).filter((folder) => folder.projectId !== projectId)],
          permissions: { ...(previous?.userId === userId ? previous.permissions : {}), [id]: "granted" },
        }));
      }
      const result = remembered ? "Local folder reconnected to" : "Selected folder matches";
      setReconnectNotice({ error: false, message: `${result} snapshot ${verified.snapshot_id.slice(0, 8)}. ${remembered ? "" : "The browser did not save folder access. "}No snapshot uploaded and no AI review started.` });
    } catch (cause) {
      if (!guard()) return;
      if (cause instanceof DOMException && cause.name === "AbortError") return;
      if (!selected && nativeAccessDeniedByBrowser(cause)) {
        setNativeDenied(true);
        setReconnectNotice({ error: true, message: "The browser denied native folder access. If available, use Verify folder (read-only) to check the snapshot." });
        return;
      }
      const fallback = !selected && canSelectReadOnly ? " Use Verify folder (read-only) to check without a saved handle." : "";
      setReconnectNotice({ error: true, message: (cause instanceof Error ? cause.message : "Unable to reconnect the local folder.") + fallback });
    } finally {
      reconnectingRef.current = false;
      if (guard()) setLoading(false);
    }
  };

  const openFolder = async (restoreId?: string, selected?: LocalFolder) => {
    if (loading || deletingRef.current) return;
    const guard = createWorkspaceRequestGuard();
    const picker = getNativeDirectoryPicker();
    if (!selected && !picker) return;

    try {
      // Call the picker directly from the click handler.
      const handle = selected ?? await picker!.call(window, {
        id: "forgepath-local-repository",
        mode: "read",
      });

      if (!guard()) return;
      if (!selected) setNativeDenied(false);
      setLoading(true);
      setError("");
      setSelectedFile("");
      setPreview("");
      setPendingProjectId(null);
      setPreparedSnapshot(null);

      const result = await listDirectory(handle);
      if (!guard()) return;
      setRecoveryProjectId(restoreId ?? null);
      setProjectTarget(restoreId ?? "");

      setLocations([
        { name: handle.name, handle },
      ]);
      setEntries(result.entries);
      setTruncated(result.truncated);
    } catch (cause) {
      if (
        cause instanceof DOMException &&
        cause.name === "AbortError"
      ) {
        return;
      }

      if (!guard()) return;
      if (!selected && nativeAccessDeniedByBrowser(cause)) {
        setNativeDenied(true);
        setError("");
        return;
      }
      const fallback = !selected && canSelectReadOnly ? " Choose the read-only folder option to continue." : "";
      setError(
        (cause instanceof Error
          ? cause.message
          : "Unable to open the selected folder.") + fallback,
      );
    } finally {
      if (guard()) setLoading(false);
    }
  };

  const enterFolder = async (entry: Entry) => {
    if (entry.handle.kind !== "directory" || loading) return;

    try {
      setLoading(true);
      setError("");

      const handle =
        entry.handle;
      const result = await listDirectory(handle);

      setLocations((previous) => [
        ...previous,
        { name: entry.name, handle },
      ]);
      setEntries(result.entries);
      setTruncated(result.truncated);
      setSelectedFile("");
      setPreview("");
      setPendingProjectId(null);
    } catch {
      setError("Unable to read this folder.");
    } finally {
      setLoading(false);
    }
  };

  const navigateTo = async (index: number) => {
    const location = locations[index];
    if (!location || loading) return;

    try {
      setLoading(true);
      setError("");

      const result = await listDirectory(location.handle);

      setLocations((previous) =>
        previous.slice(0, index + 1),
      );
      setEntries(result.entries);
      setTruncated(result.truncated);
      setSelectedFile("");
      setPreview("");
      setPendingProjectId(null);
    } catch {
      setError("Unable to navigate to this folder.");
    } finally {
      setLoading(false);
    }
  };

  const openFile = async (entry: Entry) => {
    if (
      entry.handle.kind !== "file" ||
      isBlocked(entry.name, "file")
    ) {
      return;
    }

    if (!isPreviewable(entry.name)) {
      setError("This file type is not enabled for preview.");
      return;
    }

    try {
      setLoading(true);
      setError("");

      const handle = entry.handle;
      const file = await handle.getFile();

      if (file.size > MAX_PREVIEW_BYTES) {
        setError(
          "This file is too large for the local preview.",
        );
        return;
      }

      const text = await file.text();

      if (text.includes("\0")) {
        setError("Binary file preview is not permitted.");
        return;
      }

      setSelectedFile(entry.name);
      setPreview(text);
    } catch {
      setError("Unable to preview this file.");
    } finally {
      setLoading(false);
    }
  };

  const clearSelection = () => {
    setLocations([]);
    setEntries([]);
    setSelectedFile("");
    setPreview("");
    setError("");
    setTruncated(false);
    setPendingProjectId(null);
    setPreparedSnapshot(null);
    setRecoveryProjectId(null);
    setProjectTarget("");
  };

  const confirmDeleteProject = async () => {
    if (!token || !userId || !deleteTarget || deletingRef.current || loading) return;
    const project = deleteTarget;
    const guard = createWorkspaceRequestGuard();
    deletingRef.current = true;
    setDeleting(true);
    setDeleteError("");
    try {
      await deleteProject(token, project.id);
      if (!guard()) return;
      forgetDeletedProject(userId, project.id);
      setOwnedProjectsData((previous) => previous?.userId === userId
        ? { ...previous, items: previous.items.filter((item) => item.id !== project.id) } : previous);
      setSavedData((previous) => previous?.userId === userId
        ? { ...previous, folders: previous.folders.filter((item) => item.projectId !== project.id) } : previous);
      if (projectTarget === project.id || pendingProjectId === project.id || recoveryProjectId === project.id) clearSelection();
      if (activeProjectId === project.id) {
        setActiveProject(null);
        setActiveSnapshotId(null);
        setReview(null);
        setReceipt(null);
      }
      setDeleteTarget(null);
      setAvailabilityRevision((value) => value + 1);
      setActivationMessage(`${project.name} removed from ForgePath. Original local files were not modified.`);
      try { await forgetFolder(userId, project.id); }
      catch { if (guard()) setError("Project deleted, but this browser could not remove the saved folder handle. Disconnect it manually if it remains visible."); }
    } catch (cause) {
      if (guard()) {
        setDeleteError(await projectErrorDetail(cause, "Deletion could not be confirmed. Refresh the list and retry if the project remains."));
        setAvailabilityRevision((value) => value + 1);
      }
    } finally {
      deletingRef.current = false;
      if (guard()) setDeleting(false);
    }
  };

  return (
    <section className="min-w-0 overflow-hidden rounded-panel border border-app-line bg-app-panel shadow-panel">
      {canSelectReadOnly && <input ref={readOnlyInput} type="file" hidden {...{ webkitdirectory: "" }}
        onChange={(event) => {
          const files = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          const select = readOnlySelection.current;
          readOnlySelection.current = null;
          if (files.length && select) {
            void select(files).catch((cause) => setError(cause instanceof Error ? cause.message : "Unable to read this folder."));
          }
        }} />}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-app-line p-4 sm:p-5">
        <div>
          <h2 className="text-[13px] font-bold text-app-text">
            Local folder explorer
          </h2>
          <p className="mt-1 text-2xs text-app-muted">
            Browse a repository in its original location
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {root && (
            <button
              type="button"
              onClick={clearSelection}
              className="btn"
            >
              <X size={14} />
              Clear
            </button>
          )}

          {canOpenNative && <button
            type="button"
            onClick={() => void openFolder()}
            disabled={loading}
            className="btn btn-primary disabled:opacity-50"
          >
            {loading ? (
              <LoaderCircle
                size={15}
                className="animate-spin"
              />
            ) : (
              <FolderOpen size={15} />
            )}
            Open local folder
          </button>}
          {canSelectReadOnly && <button type="button" className={canOpenNative ? "btn" : "btn btn-primary"} disabled={loading}
            onClick={() => selectReadOnlyFolder((folder) => openFolder(undefined, folder))}>
            Import folder (read-only)
          </button>}
        </div>
      </div>

      <div className="p-4 sm:p-5">
        {(!canOpenNative || nativeDenied) && (
          <div className="mb-4 rounded-lg border border-app-line bg-app-panel2 p-3 text-xs text-app-muted">
            <p role="status">
              <strong className="text-app-text">{nativeDenied ? "Native folder access was denied." : "Native folder access is unavailable in this browser."}</strong>
              {" "}{canSelectReadOnly
                ? "Use Import folder (read-only) to preview and upload a snapshot. To make a change locally, download the approved diff and synchronize after applying it."
                : "Use HTTPS or localhost with browser folder selection, or open a saved session."}
            </p>
            <details className="mt-2">
              <summary className="cursor-pointer text-app-accent">Optional native access in Brave</summary>
              <p className="mt-2">If you want native folder access, open <code className="break-all">brave://flags/#file-system-access-api</code> in Brave, enable File System Access API if it is listed, then relaunch. This experimental setting varies by version. You can use read-only import with Shields enabled.</p>
            </details>
          </div>
        )}
        <section
          className="mb-4 rounded-lg border border-app-line bg-app-panel2 p-3"
          aria-label="Previous ForgePath project sessions"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-semibold text-app-text">
                Previous project sessions
              </h3>
              <p className="mt-1 text-2xs text-app-muted">
                Stored privately on the backend and available after signing in on another browser.
              </p>
            </div>
            <span className="rounded-md border border-app-line px-2 py-1 text-micro text-app-muted">
              {ownedProjects.length} saved
            </span>
          </div>

          <div className="mt-3 rounded-md border border-app-line bg-app-bg p-3 text-2xs text-app-muted">
            {!activeProjectId && <p className="mb-1 font-semibold text-app-text">No active project. Open a saved session or select a local folder.</p>}
            <span>Automatic project restoration is {restoreLastProject ? "enabled" : "disabled (default)"}. </span>
            <Link to="/settings#workspace-startup" className="font-semibold text-app-accent underline underline-offset-2">Manage startup preferences</Link>
          </div>
          {reconnectNotice && (
            <p role={reconnectNotice.error ? "alert" : "status"} className={`mt-3 text-xs ${reconnectNotice.error ? "text-status-amber" : "text-status-green"}`}>
              {reconnectNotice.message}
            </p>
          )}
          {projectsLoading ? (
            <p role="status" className="mt-3 flex items-center gap-2 text-2xs text-app-muted">
              <LoaderCircle size={13} className="animate-spin" />
              Loading previous sessions…
            </p>
          ) : projectsError ? (
            <p role="alert" className="mt-3 text-2xs text-status-amber">
              {projectsError}
            </p>
          ) : ownedProjects.length === 0 ? (
            <p className="mt-3 rounded-md border border-dashed border-app-line p-3 text-2xs text-app-muted">
              No saved sessions yet. Open a local folder and confirm its first snapshot to create one.
            </p>
          ) : (
            <div role="region" aria-label="Scrollable project sessions" tabIndex={0}
              className="mt-3 max-h-[min(32rem,65dvh)] divide-y divide-app-line overflow-y-auto overscroll-contain rounded-lg border border-app-line bg-app-bg [scrollbar-gutter:stable] focus-visible:outline-2 focus-visible:outline-app-accent">
              {ownedProjects.map((project) => {
                const isActive = project.id === activeProjectId;
                const snapshotInfo = availability?.userId === userId ? availability?.items[project.id] : undefined;
                const snapshotState = snapshotInfo?.state ?? "checking";
                const inventory = verifiedSnapshotInventory(snapshotInfo?.snapshot, project.id);
                const snapshotLabel = snapshotState === "ready" ? "Snapshot available"
                  : snapshotState === "missing" ? (project.status === "created" ? "No snapshot yet" : "Restore required")
                  : snapshotState === "unavailable" ? "Snapshot unavailable — retry" : "Checking snapshot…";
                const savedFolder = savedFolders.find(
                  (folder) => folder.projectId === project.id,
                );
                return (
                  <article key={project.id} className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <BookOpen size={17} className="mt-0.5 shrink-0 text-app-muted" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <h4 className="wrap-break-word text-sm font-semibold text-app-accent">
                            {project.name}
                          </h4>
                          <span className="rounded-full border border-app-line px-2 py-0.5 text-micro text-app-muted">Private</span>
                        </div>
                        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 wrap-break-word text-2xs text-app-muted">
                          <span>{savedFolder ? `Local folder: ${savedFolder.folderName}` : "Local folder not connected"}</span>
                          {savedFolder && <span className="text-micro text-app-dim">
                            · {savedData?.permissions[savedFolder.id] === "granted" ? "Permission available" : "Permission must be confirmed"}
                          </span>}
                        </p>
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-micro text-app-muted">
                          <span className="inline-flex items-center gap-1.5">
                            <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${snapshotState === "ready" ? "bg-status-green" : "bg-app-dim"}`} />
                            {snapshotLabel}
                          </span>
                          {snapshotState === "ready" && <span title={inventory ? `Saved snapshot ${inventory.snapshot_id}` : undefined}>{inventory ? snapshotInventoryText(inventory) : "Source inventory unavailable"}</span>}
                          {isActive && snapshotState === "ready" && <span className="font-medium text-status-green">Active session</span>}
                          <span className="inline-flex items-center gap-1">
                            <Clock3 size={11} aria-hidden="true" />
                            Updated {new Date(project.updated_at).toLocaleString()}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-start gap-2 sm:justify-end">
                      {snapshotState === "missing" ? (canOpenNative &&
                        <button type="button" disabled={loading || deleting} className="btn text-xs"
                          onClick={() => void openFolder(project.id)}>{project.status === "created" ? "Attach folder" : "Restore snapshot"}</button>
                      ) : snapshotState === "unavailable" ? (
                        <button type="button" disabled={loading || deleting} className="btn text-xs"
                          onClick={() => setAvailabilityRevision((value) => value + 1)}>Retry availability</button>
                      ) : !(isActive && snapshotState === "ready") && (
                        <button type="button" disabled={loading || deleting || snapshotState !== "ready"}
                          onClick={() => void openProjectSession(project.id)} className="btn text-xs disabled:opacity-50">
                          Open session
                        </button>
                      )}
                      {snapshotState === "missing" && canSelectReadOnly && (
                        <button type="button" disabled={loading || deleting} className="btn text-xs"
                          onClick={() => selectReadOnlyFolder((folder) => openFolder(project.id, folder))}>
                          {project.status === "created" ? "Attach folder (read-only)" : "Restore snapshot (read-only)"}
                        </button>
                      )}
                      {snapshotState === "ready" && canOpenNative && (
                        <button type="button" disabled={loading || deleting} className="btn text-xs"
                          aria-label={`Reconnect local folder for ${project.name} (${project.id.slice(0, 8)})`}
                          onClick={() => void reconnectLocalFolder(project.id)}>
                          <FolderOpen size={13} aria-hidden="true" /> Reconnect local folder
                        </button>
                      )}
                      {snapshotState === "ready" && canSelectReadOnly && (
                        <button type="button" disabled={loading || deleting} className="btn text-xs"
                          aria-label={`Verify folder (read-only) for ${project.name} (${project.id.slice(0, 8)})`}
                          onClick={() => selectReadOnlyFolder((folder) => reconnectLocalFolder(project.id, folder))}>
                          Verify folder (read-only)
                        </button>
                      )}
                      <details className="relative" onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          event.currentTarget.removeAttribute("open");
                          event.currentTarget.querySelector("summary")?.focus();
                        }
                      }}>
                        <summary className="btn ml-auto w-fit cursor-pointer list-none text-xs [&::-webkit-details-marker]:hidden"
                          aria-label={`More actions for ${project.name}`} title="More actions">
                          <Ellipsis size={16} aria-hidden="true" />
                        </summary>
                        <div className="mt-1 min-w-44 rounded-md border border-app-line bg-app-panel2 p-1">
                          {savedFolder && (
                            <>
                              <button type="button" disabled={loading || deleting}
                                className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-xs text-app-text hover:bg-app-panel3 disabled:opacity-50"
                                aria-label={`Open remembered folder for ${project.name}`}
                                onClick={(event) => {
                                  const details = event.currentTarget.closest("details");
                                  details?.removeAttribute("open");
                                  details?.querySelector("summary")?.focus();
                                  void reopenSavedFolder(savedFolder);
                                }}>
                                {savedData?.permissions[savedFolder.id] === "granted" ? "Open remembered folder" : "Restore folder permission"}
                              </button>
                              <button type="button" disabled={loading || deleting}
                                className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-xs text-app-text hover:bg-app-panel3 disabled:opacity-50"
                                aria-label={`Disconnect local folder for ${project.name}`}
                                onClick={(event) => {
                                  const details = event.currentTarget.closest("details");
                                  details?.removeAttribute("open");
                                  details?.querySelector("summary")?.focus();
                                  void disconnectSavedFolder(savedFolder);
                                }}>
                                Disconnect local folder
                              </button>
                              <div className="my-1 border-t border-app-line" />
                            </>
                          )}
                          <button type="button" disabled={loading || deleting} className="flex w-full items-center gap-2 rounded px-3 py-2 text-left text-xs text-status-red hover:bg-app-panel3 disabled:opacity-50"
                            aria-label={`Delete ${project.name} (${project.id.slice(0, 8)})`}
                            onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); setDeleteError(""); setDeleteTarget(project); }}>
                            Delete repository
                          </button>
                        </div>
                      </details>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {unlinkedSavedFolders.length > 0 && (
            <div className="mt-3 rounded-md border border-app-line p-3" aria-label="Other remembered folder references">
              <h4 className="text-xs font-semibold text-app-text">{projectsError ? "Remembered folders (sessions unavailable)" : "Unlinked folder references"}</h4>
              <p className="mt-1 text-micro text-app-muted">These references are not shown in the repository list. Disconnect only forgets the browser reference; it does not delete files or projects.</p>
              <div className="mt-2 space-y-2">
                {unlinkedSavedFolders.map((folder) => (
                  <div key={folder.id} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 wrap-break-word text-xs text-app-muted">{folder.folderName}</span>
                    <div className="flex flex-wrap gap-2">
                      {projectsError && <button type="button" className="btn text-xs" disabled={loading || deleting}
                        onClick={() => void reopenSavedFolder(folder)}>Open remembered folder</button>}
                      <button type="button" className="btn text-xs" disabled={loading || deleting}
                        onClick={() => void disconnectSavedFolder(folder)}>Disconnect</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <div className="mb-4 flex items-start gap-2 rounded-lg border border-status-blue-line bg-status-blue-bg p-3">
          <LockKeyhole
            size={16}
            className="shrink-0 text-status-blue"
          />
          <p className="text-2xs leading-relaxed text-status-blue">
            Browsing is read-only. Confirm selection to upload an eligible-code
            snapshot to your private ForgePath project. Original files are never modified.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-lg border border-status-amber-line bg-status-amber-bg p-3 text-xs text-status-amber"
          >
            <AlertTriangle
              size={16}
              className="shrink-0"
            />
            {error}
          </div>
        )}

        {!root ? (
          <div className="px-4 py-10 text-center">
            <Folder
              size={27}
              className="mx-auto text-app-accent"
            />
            <h3 className="mt-3 text-sm font-semibold text-app-text">
              Choose your existing project folder
            </h3>
            <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-app-muted">
              Browse to a repository on any accessible
              drive. You do not need to move or copy it.
            </p>
          </div>
        ) : (
          <>
            {"readOnly" in root.handle && <p className="mb-3 text-xs text-app-muted">
              Read-only selection. ForgePath uses these files for preview and confirmed uploads. Select the folder again after editing or reloading.
            </p>}
            <div
              aria-label="Folder location"
              className="mb-3 flex flex-wrap items-center gap-1 text-2xs"
            >
              {locations.map((location, index) => (
                <div
                  key={`${index}:${location.name}`}
                  className="flex items-center gap-1"
                >
                  {index > 0 && (
                    <ChevronRight
                      size={13}
                      className="text-app-dim"
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => void navigateTo(index)}
                    className="rounded-md px-2 py-1 font-mono text-app-accent hover:bg-app-panel3"
                  >
                    {location.name}
                  </button>
                </div>
              ))}
            </div>

            <div className="max-h-80 overflow-y-auto rounded-lg border border-app-line">
              {entries.length === 0 ? (
                <p className="p-7 text-center text-xs text-app-muted">
                  No supported files or subfolders are visible.
                </p>
              ) : (
                entries.map((entry) => (
                  <button
                    key={`${entry.kind}:${entry.name}`}
                    type="button"
                    disabled={loading}
                    onClick={() =>
                      entry.kind === "directory"
                        ? void enterFolder(entry)
                        : void openFile(entry)
                    }
                    className="flex w-full min-w-0 items-center gap-3 border-b border-app-line-faint px-3 py-2.5 text-left text-xs text-app-text last:border-b-0 hover:bg-app-row-hover disabled:opacity-50"
                  >
                    {entry.kind === "directory" ? (
                      <Folder
                        size={16}
                        className="shrink-0 text-app-accent"
                      />
                    ) : (
                      <FileCode2
                        size={16}
                        className="shrink-0 text-app-muted"
                      />
                    )}

                    <span className="min-w-0 flex-1 truncate font-mono">
                      {entry.name}
                    </span>

                    {entry.kind === "directory" && (
                      <ChevronRight
                        size={14}
                        className="shrink-0 text-app-dim"
                      />
                    )}
                  </button>
                ))
              )}
            </div>

            {truncated && (
              <p className="mt-2 text-2xs text-status-amber">
                This folder exceeds the listing limit.
                Only the first permitted entries are shown.
              </p>
            )}

            {selectedFile && (
              <section className="mt-4 overflow-hidden rounded-lg border border-app-line">
                <div className="border-b border-app-line bg-app-panel2 px-3 py-2">
                  <h3 className="break-all font-mono text-2xs font-semibold text-app-text">
                    {selectedFile}
                  </h3>
                  <p className="mt-1 text-micro text-app-muted">
                    Read-only file preview
                  </p>
                </div>

                <CopyableOutput text={preview} label="source preview"><pre className="max-h-96 overflow-auto whitespace-pre p-3 font-mono text-2xs leading-5 text-app-mono-text">
                  <code>{preview}</code>
                </pre></CopyableOutput>
              </section>
            )}

            <p className="mt-4 text-micro leading-relaxed text-app-dim">
              Selected folder: {current?.name ?? root.name}
              {current && locations.length > 1
                ? ` · Browsing ${current.name}`
                : ""}
            </p>

            <div className="mt-4 space-y-3 rounded-lg border border-app-line bg-app-panel2 p-4">
              <h3 className="text-xs font-semibold text-app-text">
                Activate selected codebase
              </h3>

              <p className="text-2xs leading-relaxed text-app-muted">
                Preview permitted source files locally before uploading.
                {recoveryProjectId
                  ? " Select the original project root and preview eligible files. Restoration creates a new snapshot under the existing project without starting an AI review. Older history remains linked to the previous snapshot."
                  : " Confirmation uploads only eligible text files and starts a read-only review with at most four model requests."}
                {" "}Original files are never modified.
              </p>

              {/* PREVIEW FILES */}
              <button
                type="button"
                onClick={() => void previewSelection()}
                disabled={loading || !current}
                className="btn disabled:opacity-50"
              >
                {loading ? (
                  <LoaderCircle
                    size={15}
                    className="animate-spin"
                  />
                ) : (
                  <FileCode2 size={15} />
                )}

                Preview eligible files
              </button>

              {/* SNAPSHOT PREVIEW RESULT */}
              {preparedSnapshot &&
                current &&
                preparedSnapshot.handle === current.handle && (
                  <div
                    role="status"
                    className="rounded-lg border border-status-blue-line bg-status-blue-bg p-3 text-2xs text-status-blue"
                  >
                    {preparedSnapshot.files} eligible files ·{" "}
                    {preparedSnapshot.assetPaths.length} SVG paths inventoried ·{" "}
                    {preparedSnapshot.directories} directories scanned ·{" "}
                    {preparedSnapshot.skipped} excluded entries ·{" "}
                    {preparedSnapshot.bytes.toLocaleString()} bytes.

                    <p className="mt-1">
                      No files have been uploaded and no AI requests
                      have been made.
                    </p>
                    {preparedSnapshot.skippedUnrecognizedText.length > 0 && (
                      <p className="mt-2 text-amber-300">
                        Skipped files that are not supported text: {preparedSnapshot.skippedUnrecognizedText.join(", ")}
                      </p>
                    )}
                  </div>
                )}

              {/* SELECT PROJECT */}
              <label
                htmlFor="forgepath-project-target"
                className="block text-2xs font-semibold text-app-text"
              >
                Save to project
              </label>

              <select
                id="forgepath-project-target"
                value={projectTarget}
                onChange={(event) => {
                  setProjectTarget(event.target.value);
                  setPendingProjectId(null);
                }}
                disabled={loading || !token || recoveryProjectId !== null}
                className="w-full rounded-lg border border-app-line bg-app-bg p-2 text-xs text-app-text"
              >
                <option value="" disabled>
                  Select an existing project or create a new one
                </option>

                <option value="new">
                  Create a new project
                </option>

                {ownedProjects.map((project) => (
                  <option
                    key={project.id}
                    value={project.id}
                  >
                    Update {project.name} ({project.id.slice(0, 8)})
                  </option>
                ))}
              </select>

              {/* EXISTING PROJECT WARNING */}
              {projectTarget && projectTarget !== "new" && (
                <p className="text-2xs text-status-amber">
                  {recoveryProjectId
                    ? "Recovery is pinned to this project. If another snapshot appears, restoration will be refused."
                    : "You selected an existing project. Its current snapshot will be replaced as the active version; earlier review history is retained."}
                </p>
              )}

              {/* CONFIRM SELECTION */}
              <button
                type="button"
                onClick={() => void confirmSelection()}
                disabled={
                  loading ||
                  !token ||
                  !current ||
                  !projectTarget ||
                  preparedSnapshot?.handle !== current.handle ||
                  (recoveryProjectId !== null && current.handle !== root?.handle)
                }
                className="btn btn-primary disabled:opacity-50"
              >
                {loading ? (
                  <LoaderCircle
                    size={15}
                    className="animate-spin"
                  />
                ) : (
                  <CheckCircle2 size={15} />
                )}

                {recoveryProjectId ? "Restore snapshot" : "Confirm selection"}: {current?.name}
              </button>

              {!token && (
                <p className="text-2xs text-status-amber">
                  Sign in before activating a project.
                </p>
              )}
            </div>
          </>
        )}

        {activeProject && (
          <div className="mt-4 rounded-lg border border-status-green-line bg-status-green-bg p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-status-green">
                <CheckCircle2 size={16} /> Active project: {activeProject.name}
              </div>
              <button type="button" onClick={forgetActiveProject} className="btn text-xs">
                Clear active project
              </button>
            </div>
            <p className="mt-2 break-all font-mono text-micro text-app-muted">
              Project ID: {activeProject.id}
            </p>
            {receipt && <p className="mt-2 text-2xs text-status-green">
              {receipt.file_count} source files stored · {receipt.total_bytes.toLocaleString()} bytes
              {receipt.applied_patch_count > 0 && (
                <> · {receipt.applied_patch_count} approved patch{receipt.applied_patch_count === 1 ? "" : "es"} detected</>
              )}
            </p>}
          </div>
        )}
        {activeProject && review && (
          <section className="mt-4 rounded-lg border border-app-line bg-app-panel2 p-4" aria-label="Initial codebase review">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-app-text">Automated codebase review</h3>
              <span className="rounded-md border border-app-line px-2 py-1 text-micro text-app-accent">
                {review.status === "partial" ? "Partial — review budget reached" : review.status}
              </span>
            </div>
            <p className="mt-2 text-2xs text-app-muted">
              Inventoried {review.files_scanned} files · AI-inspected {review.files_reviewed} files ·
              Model calls {review.ai_calls}/{review.max_ai_calls}
            </p>
            {review.error_message && <p role="alert" className="mt-2 text-2xs text-status-amber">{review.error_message}</p>}
            {review.result_text && (
              <CopyableOutput text={review.result_text} label="review report"><pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap rounded-lg border border-app-line bg-app-bg p-3 font-mono text-2xs leading-relaxed text-app-text">
                {review.result_text}
              </pre></CopyableOutput>
            )}
          </section>
        )}
        {activationMessage && <p role="status" className="mt-3 text-2xs text-app-muted">{activationMessage}</p>}
        {submission.pending && <p role="status" className="mt-3 text-xs text-app-muted">Submitting initial review…</p>}
        {submission.issue && (!review || review.status === "failed" || review.status === "interrupted") && (
          <div className="mt-3 rounded-lg border border-app-line bg-app-panel2 p-3 text-xs">
            <p role="alert" className="text-status-amber">
              {submission.issue.message}
              {submission.issue.settings && <> <Link className="text-app-accent underline" to="/settings">Open Settings</Link></>}
            </p>
            {submission.issue.retryable && <button type="button" className="btn mt-2" disabled={submission.pending || loading}
              onClick={retryInitialReview}>Retry review of saved snapshot</button>}
          </div>
        )}
        {deleteTarget && (
          <NativeModal alert labelledBy="delete-project-title" describedBy="delete-project-description"
            onCancel={() => { if (!deletingRef.current) setDeleteTarget(null); }}>
            <div className="space-y-4 p-5">
              <h2 id="delete-project-title" className="text-sm font-bold">Delete repository?</h2>
              <div id="delete-project-description" className="space-y-2 text-xs text-app-muted">
                <p className="break-all font-semibold text-app-text">{deleteTarget.name} ({deleteTarget.id.slice(0, 8)})</p>
                <p>This permanently removes the ForgePath project, stored snapshots, reviews, conversations, indexes and associated project data. Your original local source files will not be deleted.</p>
                <p>Active reviews or tests must finish before deletion.</p>
              </div>
              {deleteError && <p role="alert" className="text-xs text-status-amber">{deleteError}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" data-safe-focus disabled={deleting} onClick={() => setDeleteTarget(null)} className="btn">Cancel</button>
                <button type="button" disabled={deleting} onClick={() => void confirmDeleteProject()}
                  className="btn text-status-red">{deleting ? "Deleting…" : "Delete repository"}</button>
              </div>
            </div>
          </NativeModal>
        )}
      </div>
    </section>
  );
};

export default LocalFolderPicker;
