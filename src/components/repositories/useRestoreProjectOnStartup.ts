import { useEffect, useRef } from "react";
import { getProject } from "../../Api/ProjectActivation";
import { getProjectTestSnapshot } from "../../Api/Engineering";
import { useAuthStore } from "../../store/useAuthStore";
import { createWorkspaceRequestGuard } from "../../store/useWorkspaceStore";
import { getActiveProjectId, getRememberedProjectId, getRestoreLastProject, getProjectSelectionRevision, setActiveProjectId } from "../../store/useActiveProjectId";

export const useRestoreProjectOnStartup = () => {
  const userId = useAuthStore((state) => state.user?.id);
  const attempted = useRef<string | null>(null);
  useEffect(() => {
    if (!userId) { attempted.current = null; return; }
    if (attempted.current === userId) return;
    const token = useAuthStore.getState().token;
    if (!token || !getRestoreLastProject(userId) || getActiveProjectId(userId)) return;
    const projectId = getRememberedProjectId(userId);
    if (!projectId) return;
    let cancelled = false;
    const guard = createWorkspaceRequestGuard();
    const revision = getProjectSelectionRevision(userId);
    void (async () => {
      try {
        const project = await getProject(token, projectId);
        if (project.status !== "ready") return;
        await getProjectTestSnapshot(token, project.id);
        if (!cancelled && guard() && getRestoreLastProject(userId) &&
            getProjectSelectionRevision(userId) === revision && !getActiveProjectId(userId)) {
          setActiveProjectId(userId, project.id);
        }
      } catch { /* Missing/unavailable projects remain inactive; Repositories exposes recovery. */ }
      finally { if (!cancelled) attempted.current = userId; }
    })();
    return () => { cancelled = true; };
  }, [userId]);
};
