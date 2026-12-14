import { CopyableOutput } from "../shared/CopyableOutput";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  FileSearch,
  LoaderCircle,
} from "lucide-react";
import { getProjectTestSnapshot } from "../../Api/Engineering";
import {
  createProjectReviewTask,
  getProjectReviewTasks,
} from "../../Api/ProjectReviewTasks";

import {
  getLatestProjectReview,
  getProject,
  type ActivatedProject,
  type ProjectReview,
  type ProjectFinding,
} from "../../Api/ProjectActivation";

import { useAuthStore } from "../../store/useAuthStore";
import { useActiveProjectId } from "../../store/useActiveProjectId";
import { initialReviewIssue, useInitialReviewSubmission } from "./useInitialReviewSubmission";

type Props = {
  detailed?: boolean;
};

const ActiveProjectReview = ({ detailed = false }: Props) => {
  const token = useAuthStore((state) => state.token);
  const userId = useAuthStore((state) => state.user?.id);
  const projectId = useActiveProjectId();

  const [loadedProject, setProject] =
    useState<ActivatedProject | null>(null);

  const project =
    token && loadedProject?.id === projectId
      ? loadedProject
      : null;

  const [loadedReview, setReview] =
    useState<ProjectReview | null>(null);

  const review =
    token && loadedReview?.project_id === projectId
      ? loadedReview
      : null;

  const [loading, setLoading] = useState(true);
  const [snapshot, setSnapshot] = useState<{ project_id: string; snapshot_id: string } | null>(null);
  const snapshotId = snapshot?.project_id === projectId ? snapshot.snapshot_id : null;
  const submission = useInitialReviewSubmission(userId, projectId, snapshotId);
  const reviewRevision = useRef(0);
  const canStartReview = Boolean(snapshotId && !loading && (!review ||
    review.snapshot_id !== snapshotId || review.status === "interrupted" || review.status === "failed"));

  const retryReview = async () => {
    if (!userId || !projectId || !snapshotId || !canStartReview || submission.pending ||
        submission.issue?.retryable === false) return;
    if (!window.confirm("Start a new review of the current saved snapshot? This can incur additional AI charges.")) return;
    await submission.submit(userId, projectId, snapshotId, (result) => {
      reviewRevision.current += 1;
      setReview(result);
      setErrorData(null);
    });
  };

  const [errorData, setErrorData] = useState<{
    projectId: string;
    message: string;
  } | null>(null);

  const error =
    errorData?.projectId === projectId
      ? errorData.message
      : "";

  const [severityFilter, setSeverityFilter] =
    useState<"all" | ProjectFinding["severity"]>("all");

  const [creatingIndex, setCreatingIndex] =
    useState<number | null>(null);

  const [createdTaskData, setCreatedTaskData] = useState<{
    reviewId: string;
    indices: Set<number>;
  } | null>(null);

  const createdIndices =
    createdTaskData &&
    review &&
    createdTaskData.reviewId === review.id
      ? createdTaskData.indices
      : new Set<number>();

  const [taskErrorData, setTaskErrorData] = useState<{
    reviewId: string;
    message: string;
  } | null>(null);

  const taskError =
    taskErrorData &&
    review &&
    taskErrorData.reviewId === review.id
      ? taskErrorData.message
      : "";

  useEffect(() => {

    if (!token || !projectId) return;

    let cancelled = false;

    void getProject(token, projectId)
      .then((result) => {
        if (!cancelled) setProject(result);
      })
      .catch(() => {
        if (!cancelled) setProject(null);
      });

    return () => {
      cancelled = true;
    };
  }, [token, projectId]);

  useEffect(() => {

    if (!token || !projectId) return;

    let cancelled = false;

    const refresh = async () => {
      const revision = reviewRevision.current;
      const isCurrent = () => !cancelled && revision === reviewRevision.current;
      try {
        const [result, snapshot] = await Promise.all([
          getLatestProjectReview(token, projectId),
          getProjectTestSnapshot(token, projectId),
        ]);

        if (isCurrent()) {
          setSnapshot(snapshot);
          setReview(result?.snapshot_id === snapshot.snapshot_id ? result : null);
          setErrorData(null);
        }
      } catch (cause) {
        const issue = await initialReviewIssue(cause);
        if (isCurrent()) {
          setSnapshot(null);
          setReview(null);
          setErrorData({ projectId, message: issue.retryable ? "Could not verify this project's snapshot and review. Check Repositories and try again." : issue.message });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void refresh();

    const interval = window.setInterval(
      () => void refresh(),
      5000,
    );

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [token, projectId]);

  useEffect(() => {
    if (!detailed || !token || !projectId || !review?.id) {
      return;
    }

    let cancelled = false;

    void getProjectReviewTasks(token, projectId)
      .then((response) => {
        if (!cancelled) {
          setCreatedTaskData((previous) => ({
            reviewId: review.id,
            indices: new Set([
              ...response.items
                .filter((task) => task.review_id === review.id)
                .map((task) => task.finding_index),

              ...(previous?.reviewId === review.id
                ? previous.indices
                : []),
            ]),
          }));

          setTaskErrorData(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setTaskErrorData({
            reviewId: review.id,
            message:
              "Could not check your existing review tasks.",
          });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [detailed, token, projectId, review?.id]);


  const createTask = async (index: number) => {
    if (
      !token ||
      !projectId ||
      !review ||
      creatingIndex !== null
    ) {
      return;
    }

    setCreatingIndex(index);
    setTaskErrorData(null);

    try {
      await createProjectReviewTask(
        token,
        projectId,
        review.id,
        index,
      );

      setCreatedTaskData((previous) => ({
        reviewId: review.id,
        indices: new Set([
          ...(previous?.reviewId === review.id
            ? previous.indices
            : []),
          index,
        ]),
      }));
    } catch {
      setTaskErrorData({
        reviewId: review.id,
        message: "Could not save that task. Please try again.",
      });
    } finally {
      setCreatingIndex(null);
    }
  };

  if (!projectId) {
    return (
      <section className="rounded-panel border border-app-line bg-app-panel p-5">
        <h2 className="text-sm font-bold text-app-text">
          Codebase review
        </h2>

        <p className="mt-2 text-xs text-app-muted">
          Select and confirm a project to begin.
        </p>

        <Link
          to="/repositories"
          className="btn mt-3 inline-flex text-xs"
        >
          Select project
        </Link>
      </section>
    );
  }

  const findings = review?.findings ?? [];

  const visibleFindings = findings
    .map((finding, index) => ({
      finding,
      index,
    }))
    .filter(
      ({ finding }) =>
        severityFilter === "all" ||
        finding.severity === severityFilter,
    );

  return (
    <section className="min-w-0 overflow-hidden rounded-panel border border-app-line bg-app-panel p-4 shadow-panel sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <FileSearch
              size={16}
              className="text-app-accent"
              aria-hidden="true"
            />

            <h2 className="text-sm font-bold text-app-text">
              Initial codebase review
            </h2>
          </div>

          <p className="mt-1 wrap-break-words text-xs text-app-muted">
            {project?.name ?? "Active project"}

            {review
              ? ` · ${review.files_scanned} inventoried · ${review.files_reviewed} AI-inspected · ${review.ai_calls}/${review.max_ai_calls} model calls`
              : ""}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {loading && !review && (
            <LoaderCircle
              size={15}
              className="animate-spin text-app-muted"
            />
          )}

          {review && (
            <span className="rounded-md border border-app-line px-2 py-1 text-xs capitalize text-app-text">
              {review.status}
            </span>
          )}

          <Link
            to={detailed ? "/repositories" : "/investigation"}
            className="btn text-xs"
          >
            {detailed ? "Repositories" : "Investigate"}
          </Link>
        </div>
      </div>

      {error && (
        <p
          role="status"
          className="mt-3 text-xs text-app-muted"
        >
          {error}
        </p>
      )}

      {review?.error_message && (
        <p
          role="alert"
          className="mt-3 text-xs text-status-amber"
        >
          {review.error_message}
        </p>
      )}

      {canStartReview && submission.issue && (
        <p role="alert" className="mt-3 text-xs text-status-amber">
          {submission.issue.message}
          {submission.issue.settings && <> <Link className="text-app-accent underline" to="/settings">Open Settings</Link></>}
        </p>
      )}

      {canStartReview && submission.issue?.retryable !== false && (
        <button type="button" className="btn mt-3 text-xs" disabled={submission.pending}
          onClick={() => void retryReview()}>
          {submission.pending ? "Starting review…" : submission.issue ? "Retry review of saved snapshot" : "Start review of current snapshot (AI charges may apply)"}
        </button>
      )}

      {review && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-app-line bg-app-panel2 px-3 py-2 text-xs">
          <span className="text-app-text">
            {findings.length} evidence-quoted AI suggestion
            {findings.length === 1 ? "" : "s"}
          </span>

          <span className="text-app-muted">
            Unverified — no fixes applied
          </span>
        </div>
      )}

      {detailed && findings.length > 0 && (
        <div
          className="mt-4 space-y-3"
          aria-label="Structured review findings"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-app-text">
              Suggested findings
            </h3>

            <label className="text-2xs text-app-muted">
              Severity

              <select
                value={severityFilter}
                onChange={(event) =>
                  setSeverityFilter(
                    event.target.value as typeof severityFilter,
                  )
                }
                className="ml-2 rounded-md border border-app-line bg-app-bg px-2 py-1 text-xs text-app-text"
              >
                <option value="all">All</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
                <option value="info">Info</option>
              </select>
            </label>
          </div>

          {taskError && (
            <p
              role="alert"
              className="text-xs text-status-red"
            >
              {taskError}
            </p>
          )}

          {visibleFindings.map(({ finding, index }) => (
            <article
              key={`${finding.path}:${index}`}
              className="min-w-0 rounded-lg border border-app-line bg-app-bg p-3 sm:p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-md border border-status-amber-line bg-status-amber-bg px-2 py-1 text-micro font-semibold text-status-amber">
                  {finding.severity.toUpperCase()} · suggested
                </span>

                <span className="text-micro text-app-muted">
                  Unverified
                </span>
              </div>

              <h4 className="mt-2 wrap-break-words text-sm font-semibold text-app-text">
                {finding.title}
              </h4>

              <p className="mt-1 wrap-break-words font-mono text-2xs text-app-accent">
                {finding.path}
              </p>

              <p className="mt-3 whitespace-pre-wrap wrap-break-word text-xs leading-relaxed text-app-text">
                {finding.explanation}
              </p>

              <p className="mt-3 text-2xs font-semibold text-app-muted">
                Quoted source evidence
              </p>

              <CopyableOutput text={finding.evidence} label="finding evidence"><pre className="mt-1 overflow-x-auto whitespace-pre-wrap wrap-break-word rounded-md border border-app-line bg-app-panel2 p-2 font-mono text-2xs text-app-text">
                {finding.evidence}
              </pre></CopyableOutput>

              <p className="mt-2 text-2xs text-app-muted">
                Verify this suggestion against the source before
                creating a task or patch.
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    creatingIndex !== null ||
                    createdIndices.has(index) ||
                    !review ||
                    (
                      review.status !== "completed" &&
                      review.status !== "partial"
                    )
                  }
                  onClick={() => void createTask(index)}
                  className="btn btn-primary text-xs disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {createdIndices.has(index)
                    ? "Added to Tasks"
                    : creatingIndex === index
                      ? "Creating..."
                      : "Create review task"}
                </button>

                {createdIndices.has(index) && (
                  <Link
                    to="/tasks"
                    className="text-xs font-semibold text-app-accent hover:underline"
                  >
                    View in Tasks
                  </Link>
                )}
              </div>

            </article>
          ))}

          {visibleFindings.length === 0 && (
            <p className="text-xs text-app-muted">
              No suggestions match this severity.
            </p>
          )}
        </div>
      )}

      {review?.result_text && (
        <div className="mt-4 min-w-0">
          <div className="mb-2 flex items-start gap-2 text-2xs text-status-amber">
            <AlertTriangle
              size={14}
              className="shrink-0"
              aria-hidden="true"
            />

            AI-generated suggestions. Confirm findings
            against source before taking action.
          </div>

          {detailed && findings.length > 0 ? (
            <details className="rounded-lg border border-app-line bg-app-bg">
              <summary className="cursor-pointer px-4 py-3 text-xs font-semibold text-app-text">
                View full AI review report
              </summary>

              <CopyableOutput text={review.result_text} label="review report"><pre className="max-h-160 overflow-auto whitespace-pre-wrap wrap-break-word border-t border-app-line p-4 font-mono text-xs leading-relaxed text-app-text">
                {review.result_text}
              </pre></CopyableOutput>
            </details>
          ) : detailed ? (
            <CopyableOutput text={review.result_text} label="review report"><pre className="max-h-160 overflow-auto whitespace-pre-wrap wrap-break-word rounded-lg border border-app-line bg-app-bg p-4 font-mono text-xs leading-relaxed text-app-text">
              {review.result_text}
            </pre></CopyableOutput>
          ) : (
            <p className="line-clamp-4 whitespace-pre-wrap wrap-break-word text-xs leading-relaxed text-app-muted">
              {review.result_text}
            </p>
          )}
        </div>
      )}
    </section>
  );
};

export default ActiveProjectReview;
