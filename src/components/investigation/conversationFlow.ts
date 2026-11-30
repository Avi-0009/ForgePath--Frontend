import type {
  ProjectConversationPreview,
  ProjectConversationThread,
  ProjectConversationTurn,
} from "../../Api/ProjectConversations";

export type ConversationSemanticStatus =
  | "disabled"
  | "not_indexed"
  | "reindex_required"
  | "ready"
  | "unknown";

type SemanticState = {
  status: ConversationSemanticStatus;
  snapshot_id: string;
};

export const canAskConversationQuestion = (
  question: string,
  working: string | null,
  thread: ProjectConversationThread | null,
): boolean => question.trim().length >= 3 && !working && (!thread || (!thread.stale && thread.revision < 20));

export const canAuthorizeConversationRun = (
  preview: ProjectConversationPreview | null,
  thread: ProjectConversationThread | null,
): boolean => Boolean(
  preview && thread && !thread.stale && preview.context_status !== "empty" &&
  preview.selected_files.length > 0 && preview.revision === thread.revision &&
  preview.snapshot_id === thread.snapshot_id &&
  preview.project_id === thread.project_id && preview.conversation_id === thread.id,
);

export const hasUsableConversationContext = (
  preview: ProjectConversationPreview,
): boolean => preview.context_status !== "empty" && preview.selected_files.length > 0;

export const conversationCostLabel = (
  useSemanticIndex: boolean,
): string => useSemanticIndex
  ? "up to 2 AI completions and 1 embedding query"
  : "up to 2 AI completions";

export const isSemanticRetrievalAvailable = (
  status: SemanticState | null,
  preview: ProjectConversationPreview | null,
): boolean => Boolean(
  status?.status === "ready" && preview && status.snapshot_id === preview.snapshot_id,
);

export const appendConversationTurn = (
  thread: ProjectConversationThread,
  turn: ProjectConversationTurn,
  revision: number,
): ProjectConversationThread => ({
  ...thread,
  revision,
  updated_at: turn.created_at,
  title: thread.revision === 0 ? turn.question.slice(0, 90) : thread.title,
  turns: [...thread.turns, turn],
});

export const shouldReloadConversation = (status: number | null): boolean =>
  status === 404 || status === 409;
