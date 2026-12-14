import { useEffect, useRef, useState } from "react";
import { HTTPError } from "ky";
import { getProjectTestSnapshot } from "../../Api/Engineering";
import { projectErrorDetail, startProjectReview, type ProjectReview } from "../../Api/ProjectActivation";
import { getActiveProjectId, getProjectSelectionRevision } from "../../store/useActiveProjectId";
import { useAuthStore } from "../../store/useAuthStore";
import { createWorkspaceRequestGuard } from "../../store/useWorkspaceStore";

type ReviewIssue = { message: string; retryable: boolean; settings?: boolean };
const snapshotIssue: ReviewIssue = {
  message: "The saved snapshot is missing or has changed. Check the current snapshot in Repositories before requesting a review.",
  retryable: false,
};

export const initialReviewIssue = async (cause: unknown): Promise<ReviewIssue> => {
  const detail = await projectErrorDetail(cause, "");
  const status = cause instanceof HTTPError ? cause.response.status : null;
  if (status === 401 || status === 403) {
    return { message: "Review access could not be verified. Check your session and sign in again if needed.", retryable: false };
  }
  if (status === 429) {
    return { message: "Review limit reached. Wait before trying again.", retryable: true };
  }
  switch (detail) {
    case "Configure a personal OpenAI provider before submitting a hosted review.":
      return { message: "Set up personal OpenAI in Settings, then retry the review.", retryable: true, settings: true };
    case "Another hosted review is already active":
    case "Another review is already running for this account":
      return { message: `${detail}. Wait for it to finish before retrying.`, retryable: true };
    case "The hosted review worker is not ready. Try again shortly.":
      return { message: detail, retryable: true };
    case "Hosted review request protection is temporarily unavailable.":
    case "Project snapshot unavailable":
      return { message: `${detail.replace(/\.$/, "")}. Try again when the service is available.`, retryable: true };
    case "Initial project reviews are unavailable on this deployment.":
      return { message: detail, retryable: false };
    case "Upload a source snapshot before reviewing":
    case "Project snapshot not found":
    case "Ready project not found":
    case "Project not found":
      return snapshotIssue;
    default:
      return {
        message: "Review submission could not be confirmed. Check the current review status before retrying.",
        retryable: true,
      };
  }
};

const inFlight = new Set<string>();
const reviewKey = (userId: string, projectId: string, snapshotId: string) =>
  JSON.stringify([userId, projectId, snapshotId, getProjectSelectionRevision(userId)]);

export const useInitialReviewSubmission = (userId?: string, projectId?: string | null, snapshotId?: string | null) => {
  const mounted = useRef(false);
  const [state, setState] = useState<{ key: string; pending: boolean; issue?: ReviewIssue }>();
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const activeState = userId && projectId && snapshotId && state?.key === reviewKey(userId, projectId, snapshotId)
    ? state : undefined;

  const submit = async (
    owner: string,
    project: string,
    expectedSnapshot: string,
    onReview: (review: ProjectReview) => void,
  ) => {
    const sessionCurrent = createWorkspaceRequestGuard();
    const key = reviewKey(owner, project, expectedSnapshot);
    const lock = JSON.stringify([owner, project]);
    const isCurrent = () => mounted.current && sessionCurrent() &&
      useAuthStore.getState().user?.id === owner && getActiveProjectId(owner) === project &&
      reviewKey(owner, project, expectedSnapshot) === key;
    const token = useAuthStore.getState().token;
    if (!token || !isCurrent() || inFlight.has(lock)) return;
    inFlight.add(lock);
    setState({ key, pending: true });
    try {
      const snapshot = await getProjectTestSnapshot(token, project);
      const currentToken = useAuthStore.getState().token;
      if (!isCurrent() || !currentToken) return;
      if (snapshot.project_id !== project || snapshot.snapshot_id !== expectedSnapshot) {
        setState({ key, pending: false, issue: snapshotIssue });
        return;
      }
      const review = await startProjectReview(currentToken, project);
      if (!isCurrent()) return;
      if (review.project_id === project && review.snapshot_id === expectedSnapshot) {
        onReview(review);
      } else {
        setState({ key, pending: false, issue: snapshotIssue });
      }
    } catch (cause) {
      const issue = await initialReviewIssue(cause);
      if (isCurrent()) setState({ key, pending: false, issue });
    } finally {
      inFlight.delete(lock);
      if (mounted.current) setState((current) => current?.key === key ? { ...current, pending: false } : current);
    }
  };

  return { pending: activeState?.pending ?? false, issue: activeState?.issue, submit };
};
