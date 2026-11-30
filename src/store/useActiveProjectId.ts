import { useSyncExternalStore } from "react";
import { useAuthStore } from "./useAuthStore";

const PROJECT_CHANGED = "forgepath:active-project-changed";
const active = new Map<string, string>();
const revision = new Map<string, number>();
const preferenceKey = (userId: string) => `forgepath:restore-project:${userId}`;
const deletionKey = (userId: string) => `forgepath:deleted-project:${userId}`;
const notify = () => { if (typeof window !== "undefined") window.dispatchEvent(new Event(PROJECT_CHANGED)); };
const readStorage = (key: string) => {
  try { return localStorage.getItem(key); } catch { return null; }
};
const writeStorage = (key: string, value: string | null) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* Private browsing may disable storage. */ }
};
const bump = (userId: string) => revision.set(userId, (revision.get(userId) ?? 0) + 1);
export const getProjectSelectionRevision = (userId: string) => revision.get(userId) ?? 0;

useAuthStore.subscribe((state, previous) => {
  if (state.user?.id !== previous.user?.id && previous.user?.id) {
    active.delete(previous.user.id);
    bump(previous.user.id);
    notify();
  }
});


const activeProjectStorageKey = (userId: string) =>
  `forgepath:active-project:${userId}`;

const subscribe = (onChange: () => void) => {
  window.addEventListener(PROJECT_CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(PROJECT_CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
};

export const getActiveProjectId = (userId: string | null | undefined) => {
  if (!userId) return null;
  return active.get(userId) ?? null;
};

export const setActiveProjectId = (
  userId: string,
  projectId: string | null,
) => {
  bump(userId);
  if (projectId) active.set(userId, projectId);
  else active.delete(userId);
  writeStorage(activeProjectStorageKey(userId), projectId);
  notify();
};

export const useActiveProjectId = () => {
  const userId = useAuthStore((state) => state.user?.id);
  return useSyncExternalStore(
    subscribe,
    () => getActiveProjectId(userId),
    () => null,
  );
};

export const getRememberedProjectId = (userId: string) => readStorage(activeProjectStorageKey(userId));
export const getRestoreLastProject = (userId: string | null | undefined) =>
  Boolean(userId && readStorage(preferenceKey(userId)) === "true");
export const setRestoreLastProject = (userId: string, enabled: boolean) => {
  writeStorage(preferenceKey(userId), enabled ? "true" : null);
  bump(userId);
  notify();
};
export const useRestoreLastProject = () => {
  const userId = useAuthStore((state) => state.user?.id);
  return useSyncExternalStore(subscribe, () => getRestoreLastProject(userId), () => false);
};
export const forgetDeletedProject = (userId: string, projectId: string) => {
  if (active.get(userId) === projectId) active.delete(userId);
  if (getRememberedProjectId(userId) === projectId) writeStorage(activeProjectStorageKey(userId), null);
  bump(userId);
  writeStorage(deletionKey(userId), `${projectId}:${Date.now()}`);
  notify();
};
if (typeof window !== "undefined") window.addEventListener("storage", (event: StorageEvent) => {
  const userId = useAuthStore.getState().user?.id;
  if (!userId || event.key !== deletionKey(userId) || !event.newValue) return;
  const projectId = event.newValue.split(":")[0];
  if (active.get(userId) === projectId) active.delete(userId);
  bump(userId);
  notify();
});
