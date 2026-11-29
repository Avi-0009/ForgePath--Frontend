import { useEffect, useRef, useState } from "react";
import { HTTPError } from "ky";
import { Link } from "react-router-dom";
import { Loader2, MessageSquareText, Plus, Send, Trash2 } from "lucide-react";

import {
  CreateProjectConversation,
  DeleteProjectConversation,
  GetProjectConversation,
  ListProjectConversations,
  PreviewProjectConversation,
  RunProjectConversation,
  type ProjectConversationList,
  type ProjectConversationPreview,
  type ProjectConversationThread,
} from "../../Api/ProjectConversations";
import {
  getProjectSemanticIndexStatus,
  type SemanticIndexStatus,
} from "../../Api/CodeIntelligence";
import NativeModal from "../accessibility/NativeModal";
import {
  appendConversationTurn,
  canAskConversationQuestion,
  canAuthorizeConversationRun,
  conversationCostLabel,
  hasUsableConversationContext,
  isSemanticRetrievalAvailable,
  shouldReloadConversation,
} from "./conversationFlow";

type Props = {
  token: string;
  projectId: string;
  projectName: string;
};

const explainError = async (error: unknown): Promise<string> => {
  if (error instanceof HTTPError) {
    try {
      const data: unknown = await error.response.clone().json();
      if (data && typeof data === "object" && "detail" in data &&
          typeof data.detail === "string") return data.detail;
    } catch { /* use status below */ }
    return `Conversation request failed (HTTP ${error.response.status}).`;
  }
  return error instanceof Error ? error.message : "Conversation request failed.";
};

const ProjectConversationPanel = ({ token, projectId, projectName }: Props) => {
  const [list, setList] = useState<ProjectConversationList | null>(null);
  const [thread, setThread] = useState<ProjectConversationThread | null>(null);
  const [question, setQuestion] = useState("");
  const [maxFiles, setMaxFiles] = useState(10);
  const [semantic, setSemantic] = useState(false);
  const [semanticStatus, setSemanticStatus] = useState<SemanticIndexStatus | null>(null);
  const [preview, setPreview] = useState<ProjectConversationPreview | null>(null);
  const [showAuthorization, setShowAuthorization] = useState(false);
  const [showDelete, setShowDelete] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const draftGeneration = useRef(0);

  const invalidatePreview = () => {
    draftGeneration.current += 1;
    setPreview(null);
    setShowAuthorization(false);
    setSemantic(false);
  };

  useEffect(() => {
    if (!token || !projectId) return;
    let cancelled = false;
    const load = async () => {
      setWorking("load");
      setError(null);
      const [conversations, semanticIndex] = await Promise.allSettled([
        ListProjectConversations(token, projectId),
        getProjectSemanticIndexStatus(token, projectId),
      ]);
      if (cancelled) return;
      if (semanticIndex.status === "fulfilled") {
        setSemanticStatus(semanticIndex.value);
      } else {
        setSemanticStatus(null);
      }
      if (conversations.status === "rejected") {
        setError(await explainError(conversations.reason));
        setWorking(null);
        return;
      }
      setList(conversations.value);
      const latest = conversations.value.items.find((item) => !item.stale) ??
        conversations.value.items[0];
      if (!latest) {
        setThread(null);
        setWorking(null);
        return;
      }
      try {
        const full = await GetProjectConversation(token, projectId, latest.id);
        if (!cancelled) setThread(full);
      } catch (cause) {
        if (!cancelled) setError(await explainError(cause));
      } finally {
        if (!cancelled) setWorking(null);
      }
    };
    void load();
    return () => { cancelled = true; };
  }, [token, projectId, reloadKey]);

  const addThreadToList = (created: ProjectConversationThread) => {
    setList((current) => current ? {
      ...current,
      items: [created, ...current.items.filter((item) => item.id !== created.id)],
    } : current);
  };

  const createThread = async (
    preserveQuestion = false,
    preserveDraft = false,
  ): Promise<ProjectConversationThread | null> => {
    if (!token || !projectId || !list) return null;
    setError(null);
    if (!preserveDraft) invalidatePreview();
    try {
      const created = await CreateProjectConversation(token, projectId, list.current_snapshot_id);
      setThread(created);
      addThreadToList(created);
      if (!preserveQuestion) setQuestion("");
      return created;
    } catch (cause) {
      setError(await explainError(cause));
      if (cause instanceof HTTPError && shouldReloadConversation(cause.response.status)) {
        setReloadKey((value) => value + 1);
      }
      return null;
    }
  };

  const openThread = async (threadId: string) => {
    if (!token || !projectId || !threadId || working) return;
    setWorking("open");
    setError(null);
    invalidatePreview();
    try {
      setThread(await GetProjectConversation(token, projectId, threadId));
      setQuestion("");
    } catch (cause) {
      setError(await explainError(cause));
    } finally {
      setWorking(null);
    }
  };

  const startNewConversation = async () => {
    if (working) return;
    setWorking("create");
    await createThread();
    setWorking(null);
  };

  const prepareQuestion = async () => {
    if (!canAskConversationQuestion(question, working, thread) || !list) return;
    const version = ++draftGeneration.current;
    setWorking("preview");
    setError(null);
    setPreview(null);
    setShowAuthorization(false);
    setSemantic(false);
    let target = thread;
    if (!target) target = await createThread(true, true);
    if (!target || version !== draftGeneration.current) {
      setWorking(null);
      return;
    }
    try {
      const result = await PreviewProjectConversation(
        token, projectId, target.id, question.trim(), maxFiles, target.revision,
      );
      if (version !== draftGeneration.current) return;
      if (!hasUsableConversationContext(result)) {
        setError("The current snapshot has no usable source context for this question.");
        return;
      }
      setPreview(result);
      setShowAuthorization(true);
    } catch (cause) {
      if (version === draftGeneration.current) {
        setError(await explainError(cause));
        if (cause instanceof HTTPError && shouldReloadConversation(cause.response.status)) {
          try { await reloadCurrentConversation(target.id); }
          catch { setReloadKey((value) => value + 1); }
        }
      }
    } finally {
      setWorking(null);
    }
  };

  const reloadCurrentConversation = async (threadId: string) => {
    const [full, updated] = await Promise.all([
      GetProjectConversation(token, projectId, threadId),
      ListProjectConversations(token, projectId),
    ]);
    setThread(full);
    setList(updated);
    invalidatePreview();
  };

  const runTurn = async () => {
    if (!canAuthorizeConversationRun(preview, thread) || !preview || !thread || working) return;
    const version = draftGeneration.current;
    const activeThread = thread;
    setShowAuthorization(false);
    setWorking("run");
    setError(null);
    try {
      const result = await RunProjectConversation(
        token, projectId, activeThread.id, question.trim(), maxFiles,
        activeThread.revision, preview.snapshot_id, semantic && semanticReady,
      );
      if (version !== draftGeneration.current) return;
      const updatedThread = appendConversationTurn(activeThread, result.turn, result.revision);
      setThread(updatedThread);
      setList((current) => current ? {
        ...current,
        items: current.items.map((item) => item.id === updatedThread.id ? {
          ...item,
          title: updatedThread.title,
          revision: updatedThread.revision,
          updated_at: updatedThread.updated_at,
          stale: false,
        } : item),
      } : current);
      setQuestion("");
      invalidatePreview();
    } catch (cause) {
      if (version !== draftGeneration.current) return;
      const status = cause instanceof HTTPError ? cause.response.status : null;
      setError(await explainError(cause));
      if (shouldReloadConversation(status)) {
        try {
          await reloadCurrentConversation(activeThread.id);
        } catch (reloadCause) {
          setError(await explainError(reloadCause));
        }
      }
    } finally {
      setWorking(null);
    }
  };

  const removeThread = async () => {
    if (!token || !projectId || !thread || working) return;
    const removedId = thread.id;
    setShowDelete(false);
    setWorking("delete");
    setError(null);
    invalidatePreview();
    try {
      await DeleteProjectConversation(token, projectId, removedId);
      const updated = await ListProjectConversations(token, projectId);
      setList(updated);
      const next = updated.items.find((item) => !item.stale) ?? updated.items[0];
      setThread(next ? await GetProjectConversation(token, projectId, next.id) : null);
      setQuestion("");
    } catch (cause) {
      setError(await explainError(cause));
    } finally {
      setWorking(null);
    }
  };

  const latestTurn = thread?.turns.at(-1);
  const semanticReady = isSemanticRetrievalAvailable(semanticStatus, preview);
  const canAsk = Boolean(list) && canAskConversationQuestion(question, working, thread);
  const canRetryRun = Boolean(error && canAuthorizeConversationRun(preview, thread));
  const needsNewThread = Boolean(thread?.stale || (thread && thread.revision >= 20));

  return (
    <section className="min-w-0 overflow-hidden rounded-panel border border-app-line bg-app-panel shadow-panel" aria-labelledby="project-conversation-title">
      <div className="flex flex-col gap-3 border-b border-app-line px-4 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-5">
        <div>
          <h2 id="project-conversation-title" className="text-base font-bold">Ask about this codebase</h2>
          <p className="mt-1 max-w-3xl text-xs leading-relaxed text-app-muted">
            Ask architecture, implementation, debugging, security, performance, or improvement questions.
            Answers use only retrieved excerpts from the selected snapshot.
          </p>
        </div>
        {projectId && (
          <button type="button" className="btn shrink-0" onClick={() => void startNewConversation()}
            disabled={Boolean(working) || !list}>
            <Plus size={14} />New conversation
          </button>
        )}
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        {!projectId && (
          <div className="rounded-lg border border-app-line bg-app-panel2 p-5 text-center">
            <MessageSquareText className="mx-auto text-app-dim" size={24} />
            <p className="mt-2 text-sm font-semibold">Choose a saved project to begin</p>
            <p className="mt-1 text-xs text-app-muted">Conversations are isolated to that project and its current snapshot.</p>
          </div>
        )}

        {projectId && list && list.items.length > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="min-w-0 flex-1 text-xs font-semibold" htmlFor="conversation-thread">
              Conversation
              <select id="conversation-thread" value={thread?.id ?? ""}
                onChange={(event) => void openThread(event.target.value)}
                disabled={Boolean(working)}
                className="mt-2 w-full rounded-lg border border-app-line bg-app-panel2 p-2.5 text-xs text-app-text">
                <option value="">Choose a conversation</option>
                {list.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.title} ({item.revision} {item.revision === 1 ? "answer" : "answers"}{item.stale ? ", older snapshot" : ""})
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn text-status-red" onClick={() => setShowDelete(true)}
              disabled={Boolean(working) || !thread} aria-label="Delete current conversation">
              <Trash2 size={14} />Delete
            </button>
          </div>
        )}

        {thread?.stale && (
          <div role="status" className="rounded-lg border border-status-amber-line bg-status-amber-bg p-3 text-xs text-status-amber">
            This conversation belongs to an older snapshot and remains readable. Start a new conversation to ask about the current snapshot.
          </div>
        )}

        {thread && (
          <p className="text-2xs text-app-dim">
            {projectName || "Current project"} - {thread.revision}/20 saved answers - snapshot {thread.snapshot_id.slice(0, 8)}
          </p>
        )}

        {thread && thread.turns.length > 0 && (
          <div className="max-h-160 space-y-4 overflow-y-auto rounded-lg border border-app-line bg-app-bg p-3 sm:p-4" aria-label="Conversation history">
            {thread.turns.map((turn) => (
              <article key={turn.ordinal} className="space-y-3">
                <div className="ml-auto max-w-3xl rounded-xl bg-app-accent-soft-hover px-4 py-3 text-xs text-app-text">
                  <p className="text-micro font-bold uppercase tracking-eyebrow text-app-accent">You</p>
                  <p className="mt-1 whitespace-pre-wrap">{turn.question}</p>
                </div>
                <div className="mr-auto max-w-4xl rounded-xl border border-app-line bg-app-panel2 p-4">
                  <p className="text-micro font-bold uppercase tracking-eyebrow text-app-dim">AI-generated explanation</p>
                  <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-app-text">{turn.report.summary}</p>
                  <p className="mt-3 text-2xs text-app-dim">
                    {turn.report.selected_files.length} retrieved files - {turn.report.completion_calls} AI completion{turn.report.completion_calls === 1 ? "" : "s"}
                    {turn.report.embedding_query_calls > 0 ? " - 1 authorized embedding retrieval attempt" : ""}
                  </p>
                  {turn.report.semantic_warning && (
                    <p role="status" className="mt-2 text-xs text-status-amber">{turn.report.semantic_warning}</p>
                  )}
                  <details className="mt-3 rounded-md border border-app-line p-2 text-xs">
                    <summary className="cursor-pointer font-semibold">
                      Files actually supplied to the model ({turn.report.context_files.length})
                    </summary>
                    <ul className="mt-2 space-y-1 font-mono text-2xs text-app-muted">
                      {turn.report.context_files.map((file) => (
                        <li key={file.path} className="wrap-break-words">
                          {file.path} - L{file.start_line}-{file.end_line} - {file.reason}
                        </li>
                      ))}
                    </ul>
                  </details>
                  {turn.report.evidence_links.length > 0 && (
                    <details className="mt-2 rounded-md border border-status-blue-line p-2 text-xs">
                      <summary className="cursor-pointer font-semibold text-status-blue">
                        Verified source quotations ({turn.report.evidence_links.length})
                      </summary>
                      <div className="mt-2 space-y-2">
                        {turn.report.evidence_links.map((item, index) => (
                          <div key={`${item.path}-${index}`} className="rounded-md border border-app-line p-2">
                            <p className="wrap-break-words font-mono text-2xs text-status-blue">
                              {item.path} - L{item.start_line}-{item.end_line}
                            </p>
                            <pre className="mt-1 max-h-36 overflow-auto whitespace-pre-wrap wrap-break-words text-2xs">{item.quote}</pre>
                            <p className="mt-1 text-2xs text-app-muted">{item.explanation}</p>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                  {turn.report.findings.length > 0 && (
                    <details className="mt-2 rounded-md border border-app-line p-2 text-xs">
                      <summary className="cursor-pointer font-semibold">Unverified findings and suggestions ({turn.report.findings.length})</summary>
                      <div className="mt-2 space-y-2">
                        {turn.report.findings.map((finding, index) => (
                          <div key={index}>
                            <p className="font-semibold">{finding.title} - {finding.severity}</p>
                            <p className="wrap-break-words font-mono text-2xs text-status-blue">{finding.path}</p>
                            <p className="mt-1 text-2xs text-app-muted">{finding.explanation}</p>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                  {turn.report.gaps.length > 0 && (
                    <details className="mt-2 rounded-md border border-status-amber-line p-2 text-xs">
                      <summary className="cursor-pointer font-semibold text-status-amber">Limitations ({turn.report.gaps.length})</summary>
                      <ul className="mt-2 list-inside list-disc space-y-1 text-app-muted">
                        {turn.report.gaps.map((gap, index) => <li key={index}>{gap}</li>)}
                      </ul>
                    </details>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}

        {thread && thread.turns.length === 0 && !thread.stale && (
          <div className="rounded-lg border border-dashed border-app-line p-5 text-center">
            <p className="text-sm font-semibold">Start with a natural codebase question</p>
            <p className="mt-1 text-xs text-app-muted">For example: "Explain what this codebase does and where it starts."</p>
          </div>
        )}

        {latestTurn && latestTurn.report.follow_up_questions.length > 0 && !thread?.stale && (
          <div>
            <p className="mb-2 text-2xs font-bold uppercase tracking-eyebrow text-app-dim">Suggested follow-ups</p>
            <div className="flex flex-wrap gap-2">
              {latestTurn.report.follow_up_questions.map((next, index) => (
                <button key={index} type="button" className="btn" disabled={Boolean(working)}
                  onClick={() => { setQuestion(next); invalidatePreview(); }}>{next}</button>
              ))}
            </div>
          </div>
        )}

        {projectId && (!thread || (!thread.stale && thread.revision < 20)) && (
          <div className="space-y-3 rounded-xl border border-app-line bg-app-panel2 p-3 sm:p-4">
            <label className="sr-only" htmlFor="conversation-question">Question about the selected codebase</label>
            <textarea id="conversation-question" rows={4} maxLength={2000} value={question}
              onChange={(event) => { setQuestion(event.target.value); invalidatePreview(); }}
              disabled={working === "run"}
              placeholder="Ask about architecture, a bug, security, performance, tests, or how a feature works..."
              className="w-full resize-y rounded-lg border border-app-line bg-app-bg p-3 text-sm text-app-text" />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <details className="text-xs text-app-muted">
                <summary className="cursor-pointer font-semibold">Context options</summary>
                <label className="mt-2 flex items-center gap-2">
                  Maximum files
                  <select value={maxFiles} onChange={(event) => { setMaxFiles(Number(event.target.value)); invalidatePreview(); }}
                    disabled={Boolean(working)} className="rounded-md border border-app-line bg-app-bg p-1.5 text-xs text-app-text">
                    {[3, 5, 6, 8, 10].map((count) => <option key={count} value={count}>{count}</option>)}
                  </select>
                </label>
              </details>
              <button id="forgepath-ask-codebase" type="button" className="btn btn-primary h-11"
                onClick={() => void prepareQuestion()} disabled={!canAsk}>
                {working === "preview" || working === "create"
                  ? <><Loader2 size={15} className="animate-spin" />Finding context...</>
                  : <><Send size={15} />Ask ForgePath</>}
              </button>
            </div>
          </div>
        )}

        {working === "run" && (
          <p role="status" className="flex items-center gap-2 text-xs text-app-muted">
            <Loader2 size={14} className="animate-spin" />Investigating verified source excerpts. The selected model may take several minutes.
          </p>
        )}

        {working === "load" && (
          <p role="status" className="flex items-center gap-2 text-xs text-app-muted">
            <Loader2 size={14} className="animate-spin" />Loading saved conversations...
          </p>
        )}

        {error && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-status-red/40 bg-status-red/10 p-3 text-xs text-status-red">
            <span>{error}</span>
            <button type="button" className="btn" onClick={() => {
              if (canRetryRun) setShowAuthorization(true);
              else if (needsNewThread) void startNewConversation();
              else if (canAsk) void prepareQuestion();
              else setReloadKey((value) => value + 1);
            }} disabled={Boolean(working)}>
              {canRetryRun ? "Review and retry" : needsNewThread ? "Start new conversation" : "Retry"}
            </button>
          </div>
        )}

        <p className="text-2xs text-app-dim">
          Conversation history and verified quotations are stored in ForgePath's private backend data directory.
          Source files are never modified by this workflow.
        </p>
      </div>

      {showAuthorization && preview && thread && (
        <NativeModal alert labelledBy="investigation-consent-title" describedBy="investigation-consent-description"
          onCancel={() => setShowAuthorization(false)} returnFocusId="forgepath-ask-codebase">
          <h2 id="investigation-consent-title" className="font-manrope text-lg font-bold text-app-text">Authorize codebase investigation</h2>
          <p id="investigation-consent-description" className="mt-3 text-xs leading-relaxed text-app-muted">
            ForgePath will send excerpts from {preview.selected_files.length} selected files to your configured AI provider.
            This authorizes {conversationCostLabel(semantic && semanticReady)}. A second completion is used only if the first response is malformed.
          </p>
          <details className="mt-4 rounded-lg border border-app-line p-3 text-xs">
            <summary className="cursor-pointer font-semibold">Review selected source context</summary>
            <ul className="mt-2 max-h-48 space-y-1 overflow-auto font-mono text-2xs text-app-muted">
              {preview.selected_files.map((file) => (
                <li key={file.path} className="wrap-break-words">
                  {file.path} - L{file.start_line}-{file.end_line} - {file.reason}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-2xs text-app-dim">
              Approximately {preview.estimated_tokens.toLocaleString()} source tokens. No source content is modified.
            </p>
          </details>
          {semanticReady ? (
            <label className="mt-4 flex items-start gap-2 rounded-lg border border-app-line bg-app-panel2 p-3 text-xs">
              <input type="checkbox" checked={semantic} onChange={(event) => setSemantic(event.target.checked)}
                className="mt-0.5 accent-app-accent" />
              <span>
                Include semantic vector matches
                <span className="mt-1 block text-2xs text-app-muted">Adds one query to the configured embedding provider (separate from your chat provider). If unavailable, local verified context is used.</span>
              </span>
            </label>
          ) : (
            <p className="mt-4 rounded-lg border border-app-line bg-app-panel2 p-3 text-xs text-app-muted">
              Semantic retrieval is unavailable for this snapshot. Deterministic structural and lexical context will be used.
              {" "}<Link to="/intel" className="font-semibold text-app-accent hover:underline">Open Code Intelligence</Link>
            </p>
          )}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button type="button" data-safe-focus className="btn" onClick={() => setShowAuthorization(false)}>Cancel</button>
            <button type="button" className="btn btn-primary" onClick={() => void runTurn()}
              disabled={!canAuthorizeConversationRun(preview, thread) || Boolean(working)}>
              {working === "run" ? "Investigating..." : `Authorize ${conversationCostLabel(semantic && semanticReady)}`}
            </button>
          </div>
        </NativeModal>
      )}

      {showDelete && thread && (
        <NativeModal alert labelledBy="delete-conversation-title" describedBy="delete-conversation-description"
          onCancel={() => setShowDelete(false)}>
          <h2 id="delete-conversation-title" className="font-manrope text-lg font-bold text-app-text">Delete conversation?</h2>
          <p id="delete-conversation-description" className="mt-3 text-xs leading-relaxed text-app-muted">
            This permanently removes this conversation and its saved answers from ForgePath's conversation database.
          </p>
          <div className="mt-5 flex justify-end gap-2">
            <button type="button" data-safe-focus className="btn" onClick={() => setShowDelete(false)}>Cancel</button>
            <button type="button" className="btn border-status-red/40 text-status-red" onClick={() => void removeThread()}>Delete conversation</button>
          </div>
        </NativeModal>
      )}
    </section>
  );
};

export default ProjectConversationPanel;
