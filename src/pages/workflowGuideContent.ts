export const guidePages = {
  overview: { label: "Overview", path: "/" },
  profile: { label: "Profile", path: "/profile" },
  settings: { label: "Settings", path: "/settings" },
  repositories: { label: "Repositories", path: "/repositories" },
  intelligence: { label: "Code intelligence", path: "/intel" },
  investigation: { label: "Investigation", path: "/investigation" },
  tasks: { label: "Tasks", path: "/tasks" },
  runs: { label: "Agent runs", path: "/runs" },
  approvals: { label: "Approvals", path: "/approvals" },
  patchReview: { label: "Patch review", path: "/patch-review" },
  tests: { label: "Test lab", path: "/test-lab" },
  workspace: { label: "Workspace", path: "/workspace" },
} as const;

export type GuidePage = keyof typeof guidePages;
export type GuideTopicId =
  | "get-started" | "connect-project" | "review-codebase" | "find-source"
  | "investigate" | "plan-change" | "review-patch" | "test-change"
  | "verify-history" | "legacy-workspace" | "troubleshoot";

type NextStep = { label: string; topic: GuideTopicId; detail: string };
type Diagram = { label: string; topic?: GuideTopicId };
export type GuideTopic = {
  id: GuideTopicId;
  label: string;
  title: string;
  intro: string;
  prerequisites: readonly string[];
  steps: readonly { title: string; detail: string; page?: GuidePage }[];
  outcome: string;
  next: readonly NextStep[];
  notes?: readonly { title: string; detail: string; page?: GuidePage }[];
  diagram?: { title: string; nodes: readonly Diagram[] };
};

export const guideTopics: readonly GuideTopic[] = [
  {
    id: "get-started", label: "Get started", title: "Set up your first project",
    intro: "Connect a local codebase, choose how AI is billed, and decide whether to search, investigate, or act on a finding.",
    prerequisites: ["A ForgePath account and access to its email inbox.", "For a new upload, a folder you’re allowed to share and a browser with folder access on HTTPS or localhost."],
    steps: [
      { title: "Verify your email", page: "profile", detail: "If prompted, open Profile, select Send verification code, then enter the six-digit code and select Verify email. The hosted workspace opens after verification." },
      { title: "Choose a personal AI provider", page: "settings", detail: "Open Model provider and choose Bring your own API key. Select NVIDIA, OpenAI, Anthropic or Hugging Face, enter a supported model identifier and key, then select Save configuration. Hosted initial reviews require personal OpenAI. Hosted Investigation requires a personal provider." },
      { title: "Connect a folder or resume a project", page: "repositories", detail: "Choose Open local folder or Import folder (read-only) for a new codebase, or Open session on a saved project. Opening an existing session lets you read its saved snapshot without granting local file access again." },
    ],
    outcome: "You can access your workspace. A saved snapshot gives ForgePath a specific source version to search, investigate, review and test.",
    next: [
      { label: "Import your first snapshot", topic: "connect-project", detail: "Preview eligible files before uploading." },
      { label: "Find source in an existing project", topic: "find-source", detail: "Start with keyword search without a model call." },
    ],
    notes: [
      { title: "Check or change the saved key", page: "settings", detail: "Test saved connection checks the saved model and may use provider credits. The saved key is hidden. Keep the key field blank to retain it for the same provider. Removing a saved key or switching to ForgePath AI removes that personal configuration. Managed AI requires deployment capacity and quotas." },
      { title: "Review account and workspace preferences", page: "settings", detail: "Profile manages your name, username, email verification and sign-out. Settings includes the Restore last project preference, plus information about storage and run limits." },
      { title: "Return to the workspace overview", page: "overview", detail: "Overview shows the active project and initial review alongside recent runs, pending decisions and available engineering tools." },
    ],
    diagram: { title: "From source to verified change", nodes: [
      { label: "Connect a snapshot", topic: "connect-project" }, { label: "Gather evidence", topic: "investigate" },
      { label: "Plan a change", topic: "plan-change" }, { label: "Inspect the patch", topic: "review-patch" },
      { label: "Test when available", topic: "test-change" }, { label: "Apply and verify", topic: "verify-history" },
    ] },
  },
  {
    id: "connect-project", label: "Import or resume a project", title: "Connect your source code",
    intro: "A snapshot is a saved copy of eligible source files. Use it to work from the same version even when your local folder changes.",
    prerequisites: ["Use HTTPS or localhost with native folder access or a browser that supports read-only folder selection.", "Review the file list before uploading. Use personal OpenAI for the hosted initial review."],
    steps: [
      { title: "Open the local folder", page: "repositories", detail: "Choose Open local folder when the browser offers native read access, or choose Import folder (read-only) if access is unavailable or denied. Choose the project root. A read-only selection can be previewed and uploaded but cannot grant future write access." },
      { title: "Preview eligible files", detail: "Select Preview eligible files and check the file count, size, and exclusions. ForgePath uploads eligible text files when you confirm. Choose a new project or the matching existing project." },
      { title: "Confirm the snapshot", detail: "Confirm selection saves the snapshot and attempts to queue a bounded, read-only initial review. That review sends selected source to the configured provider and may use credits. If submission fails, follow the reported guidance and use Retry review of saved snapshot when offered. The retry uses the saved source." },
    ],
    outcome: "Repositories shows the active session, saved snapshot and inventory. The original folder stays untouched during import.",
    next: [
      { label: "Read the initial review", topic: "review-codebase", detail: "Follow review status and inspect findings." },
      { label: "Search the saved source", topic: "find-source", detail: "Continue without waiting for AI." },
      { label: "Recover a folder or snapshot", topic: "verify-history", detail: "Choose the appropriate recovery path for your saved session." },
    ],
    notes: [
      { title: "Reopen, reconnect, or restore", page: "repositories", detail: "Open session uses the saved snapshot. Reconnect local folder checks the selected folder and remembers access where supported. Verify folder (read-only) checks a fresh selection without remembering access. Use Attach folder if the project has no snapshot, Restore snapshot for missing source, or Retry availability after a temporary lookup failure. Restoration preserves earlier history without starting a review." },
    ],
  },
  {
    id: "review-codebase", label: "Review a codebase", title: "Find where to focus your review",
    intro: "The initial automated review inventories the saved snapshot and inspects a bounded set of files. Use its findings to choose what to verify in more depth.",
    prerequisites: ["An active saved project and a ready review worker. Hosted review requires a saved personal OpenAI key and compatible model."],
    steps: [
      { title: "Follow the initial review", page: "runs", detail: "Check the active project section for queued, running, completed, partial, failed, or interrupted status. Compare the inventoried file count with the number inspected by AI." },
      { title: "Read the findings in context", page: "investigation", detail: "Expand Initial automated review. Check each finding against its source path, cited lines and actual code. Partial reports cover the files inspected within the review budget." },
      { title: "Save an actionable finding", detail: "Select Create review task on a finding you want to pursue. Open View in Tasks to check its status and source evidence." },
    ],
    outcome: "You have a first-pass report and can turn verified findings into tasks tied to the reviewed snapshot.",
    next: [
      { label: "Ask a focused question", topic: "investigate", detail: "Follow a call path or investigate a specific behavior." },
      { label: "Locate the cited code", topic: "find-source", detail: "Search identifiers and compare matching source." },
      { label: "Plan from a saved finding", topic: "plan-change", detail: "Approve planning after reviewing the evidence." },
    ],
    notes: [{ title: "The initial review didn’t start", page: "investigation", detail: "Check the active snapshot, your OpenAI configuration and worker availability. When Start review of current snapshot is offered, it asks for confirmation because another attempt can use provider credits." }],
  },
  {
    id: "find-source", label: "Search and inspect source", title: "Find code before asking AI",
    intro: "Use keyword search to find exact identifiers and source excerpts. Choose semantic search when a compatible index is available and you want similar concepts.",
    prerequisites: ["Select a saved project. Semantic search also needs a current index and configured managed embedding capacity."],
    steps: [
      { title: "Choose a codebase and search", page: "intelligence", detail: "Select the codebase, search for a function, file name or error string, and inspect the returned paths and line ranges." },
      { title: "Index the current snapshot when needed", detail: "If indexing is available, preview indexing or re-indexing, inspect the estimated work and confirm the background job. Wait for the current index to become available before switching to Semantic vector search. Indexing and semantic queries use embeddings." },
    ],
    outcome: "You have matching source evidence and know which snapshot produced it. Keyword search remains available when semantic indexing is unavailable.",
    next: [
      { label: "Ask about the evidence", topic: "investigate", detail: "Use a path, symbol or observed failure in your question." },
      { label: "Verify a review finding", topic: "review-codebase", detail: "Compare the first-pass report with the actual code." },
    ],
  },
  {
    id: "investigate", label: "Investigate a question", title: "Ask a source-backed question",
    intro: "Investigation answers questions using excerpts from a saved project. The same page also offers a targeted review of an individual source file.",
    prerequisites: ["A saved project snapshot and a compatible personal model for hosted Investigation."],
    steps: [
      { title: "Choose a conversation", page: "investigation", detail: "Select a project and open a saved conversation or start a new one. Start a new conversation to ask about a newer snapshot." },
      { title: "Preview the source and authorize the question", detail: "Enter a specific question and select Ask ForgePath to find context. Inspect the preview and the model-call allowance. Use structural and keyword retrieval by default. Enable semantic retrieval only if the compatible index is ready and you approve the additional embedding call." },
      { title: "Check the answer and evidence", detail: "After authorizing, open cited files and compare line ranges. Follow up in the same conversation, or use Select source file for a separate General, Bug investigation, Security or Code quality review of one file." },
    ],
    outcome: "The question, answer and cited evidence are saved with the project conversation. Older snapshot conversations remain readable.",
    next: [
      { label: "Search for more context", topic: "find-source", detail: "Check symbols and related code paths with keyword search." },
      { label: "Turn a review finding into work", topic: "review-codebase", detail: "Create the task from the initial automated review finding." },
      { label: "Inspect older evidence", topic: "verify-history", detail: "Distinguish earlier conversations and tests from current evidence." },
    ],
  },
  {
    id: "plan-change", label: "Plan a change from a finding", title: "Turn a finding into an approved plan",
    intro: "Tasks holds the uploaded-project workflow from finding to patch. Each decision applies to a specific snapshot and has a separate action.",
    prerequisites: ["A task created from a current initial-review finding, and a configured AI provider for plan and patch generation."],
    steps: [
      { title: "Decide whether to plan", page: "tasks", detail: "Read the finding and its evidence. Use Approve for planning to permit plan creation, or dismiss the finding. Approval records the decision." },
      { title: "Create and inspect the plan", detail: "Select Create implementation plan to authorize the AI action. Check the goal, listed files, steps and suggested tests before selecting Approve plan or Reject plan." },
      { title: "Create the patch proposal", detail: "With a current approved plan, select Create patch proposal. Review the proposed file and diff in Tasks once generation finishes. The proposal is saved separately from your local file." },
    ],
    outcome: "A saved proposal is ready for review, or the dismissed finding or rejected plan remains recorded. A rejected plan blocks generation for that task.",
    next: [
      { label: "Review and decide on the diff", topic: "review-patch", detail: "Check target, scope and available approval paths." },
      { label: "Test the exact proposal", topic: "test-change", detail: "Compare it against saved-snapshot evidence when the worker is available." },
      { label: "Recheck the finding", topic: "investigate", detail: "Gather more evidence if the plan misses the cause." },
    ],
    notes: [{ title: "Review the same decisions in Approvals", page: "approvals", detail: "Open Uploaded project approvals to inspect pending findings, plans and proposals. Eligible decisions can be recorded here. Agent runs shows uploaded workflow progress and links back to Tasks." }],
    diagram: { title: "Planning checkpoints", nodes: [{ label: "Save finding" }, { label: "Approve planning" }, { label: "Review plan" }, { label: "Approve plan" }, { label: "Generate proposal", topic: "review-patch" }] },
  },
  {
    id: "review-patch", label: "Review, approve or apply a patch", title: "Review a patch and apply it safely",
    intro: "Use Tasks for an uploaded project’s proposal. The standalone Patch review page displays proposals for the configured server-workspace workflow.",
    prerequisites: ["A current proposal on the active snapshot. To apply locally, also need an approved proposal and access to the matching local folder."],
    steps: [
      { title: "Inspect the uploaded-project diff", page: "tasks", detail: "Check the target path and changed lines, copy the diff if needed, and compare with the finding and approved plan." },
      { title: "Record the appropriate decision", page: "approvals", detail: "Approve or reject a regular proposal in Tasks or Uploaded project approvals. When the proposal requires test-bound approval, open the latest matching job in Test Lab, inspect the evidence, then use Approve this tested repair when eligible." },
      { title: "Download or apply the approved proposal", page: "tasks", detail: "Use Apply to local folder with a matching connected folder and browser write access. Otherwise, download the approved diff and apply it locally. Choose Synchronize manually applied patch, reselect the project root, and confirm. ForgePath verifies the exact approved transition and any required test evidence before publishing the snapshot." },
    ],
    outcome: "Approval records a decision. A successful separate application updates the local file, saves a new snapshot and marks the task Applied.",
    next: [
      { label: "Test before you approve", topic: "test-change", detail: "Use exact baseline and candidate evidence." },
      { label: "Verify application or recover sync", topic: "verify-history", detail: "Check the applied task and the new snapshot." },
      { label: "Review a server-workspace proposal", topic: "legacy-workspace", detail: "Use the dedicated Patch review screen for the authorized workspace workflow." },
    ],
    notes: [{ title: "Testing is paused or evidence is stale", page: "tests", detail: "Inspect existing job evidence. If test-bound approval is still required, leave the proposal unapplied until the exact candidate can be tested. A test of a different patch or snapshot cannot satisfy the requirement." }],
  },
  {
    id: "test-change", label: "Test a snapshot or proposal", title: "Compare the baseline and proposed change",
    intro: "Test Lab runs a predefined suite in an isolated sandbox when execution is available. It also keeps recorded results, comparisons and terminal output available for review.",
    prerequisites: ["A ready saved snapshot. Candidate tests also need a current eligible patch and the persistent worker queue.", "Hosted submissions are paused for public access. Hosted test infrastructure is pytest-only. Check Test Lab for current capabilities and worker status."],
    steps: [
      { title: "Set a baseline", page: "tests", detail: "Choose the project, Saved snapshot, the available runner, and a timeout. If the queue is enabled, select Queue tests, verify the identity and confirm. The execution timeout excludes queue wait." },
      { title: "Run the exact candidate", detail: "Choose Proposed patch and select the matching candidate. Use the same runner and timeout as the baseline on the same snapshot. Select Queue patch tests and check the candidate in the confirmation before submitting." },
      { title: "Read the result and choose what’s next", detail: "In project test history, open View structured results and compare failures, counts and raw stdout or stderr. Review snapshot and candidate hashes. If a failed current candidate offers investigation, preview and explicitly authorize it, then load the saved investigation in the repair workflow. An optional AI repair creates a new proposal. Inspect its diff and retest that exact revision with pytest and the same timeout before tested approval." },
    ],
    outcome: "Saved results identify the tested snapshot and, for a candidate, its exact file hashes. Testing does not apply source files or make an approval decision.",
    next: [
      { label: "Approve eligible exact evidence", topic: "review-patch", detail: "Review the diff and acknowledge any remaining failures before approval." },
      { label: "Investigate unexpected behavior", topic: "investigate", detail: "Use a focused source question if a diagnosis needs more context." },
      { label: "Keep reviewing while the queue is paused", topic: "verify-history", detail: "Inspect historical results, output and recorded approvals." },
    ],
    notes: [
      { title: "Know what can run locally", detail: "A configured local deployment can offer pytest, npm and Go. A separately enabled direct local mode can run a saved snapshot. Patch candidates still require the queue. Offline sandboxes use preinstalled dependencies." },
      { title: "Read worker and cancellation states", page: "tests", detail: "Queued jobs are waiting for a worker. Check its heartbeat before treating a job as active. Use Cancel job when offered and wait for cleanup to complete. If cleanup is blocked, have the operator recover the worker before retrying." },
    ],
    diagram: { title: "Compare like for like", nodes: [{ label: "Saved-snapshot baseline" }, { label: "Exact candidate test" }, { label: "Inspect comparison" }, { label: "Approve or repair", topic: "review-patch" }] },
  },
  {
    id: "verify-history", label: "Verify changes and recover history", title: "Confirm what changed and preserve the evidence",
    intro: "Check the active snapshot and recorded outcomes after applying a change. Earlier evidence stays tied to the source and proposal that produced it.",
    prerequisites: ["A saved project. For post-application verification, have the task and synchronized snapshot available."],
    steps: [
      { title: "Verify the synchronized snapshot", page: "repositories", detail: "Open the project session and check its active snapshot and inventory. For an interrupted upload, refresh the task. If the same patch remains approved on the same snapshot, use Synchronize manually applied patch and reselect the folder. A connected writable folder can also retry through Apply to local folder." },
      { title: "Find the saved decisions and test output", page: "tasks", detail: "Confirm the original task is Applied. Use Show history for older tasks. In Test Lab, inspect the original baseline and candidate results, and retest the new saved snapshot when execution is available." },
      { title: "Trace related activity", page: "runs", detail: "Use Agent runs for the initial review, uploaded-project workflow status and older server-workspace runs. Open the matching Investigation conversation when you need the source evidence or original answer." },
    ],
    outcome: "You can trace the change from the original finding to the resulting snapshot. Historical tests and approvals remain evidence for their original versions.",
    next: [
      { label: "Retest the new snapshot", topic: "test-change", detail: "Choose Saved snapshot when the runner is available." },
      { label: "Investigate the new version", topic: "investigate", detail: "Start a new conversation for the current snapshot." },
      { label: "Recover a missing snapshot or folder", topic: "connect-project", detail: "Use the matching saved project and original folder." },
    ],
    notes: [{ title: "Permanent project deletion", page: "repositories", detail: "The saved project menu can delete ForgePath snapshots and associated history after confirmation and when active reviews or tests have finished. The original local folder remains on disk." }],
  },
  {
    id: "legacy-workspace", label: "Use a configured workspace", title: "Work with server-managed source",
    intro: "The legacy workspace workflow uses a source directory configured on the backend. An uploaded project uses the snapshot workflow in the other guides.",
    prerequisites: ["An operator-configured workspace that your account is authorized to access. AI operations also need a compatible provider."],
    steps: [
      { title: "Open a configured workspace and choose a file", page: "workspace", detail: "Inspect the source tree or open a file review with the appropriate mode. Check evidence before requesting a proposal." },
      { title: "Inspect the legacy diff", page: "patchReview", detail: "Use the split or unified view to inspect the current server-workspace proposal. If a decision is pending, follow the displayed checkpoint." },
      { title: "Review the checkpoint and its consequences", page: "approvals", detail: "Legacy workspace decisions can apply a change to a configured source file or run tests when enabled. Read the exact checkpoint, then approve, reject or cancel where offered. Agent runs retains the recorded workflow and Test Lab shows saved legacy test evidence." },
    ],
    outcome: "A workspace decision applies only to the configured workspace and checkpoint shown. Uploaded project decisions and browser-local application are separate.",
    next: [
      { label: "Use the uploaded-project workflow", topic: "connect-project", detail: "Choose this path if you are working with a local folder on your own device." },
      { label: "Inspect recorded results", topic: "verify-history", detail: "Find the applicable run and review its evidence." },
    ],
  },
  {
    id: "troubleshoot", label: "Troubleshoot a blocked step", title: "Recover without losing your place",
    intro: "Use the status shown in the app to tell the difference between missing permission, stale evidence and a temporarily unavailable service.",
    prerequisites: ["Keep the project, snapshot and task identifiers visible when comparing a failure with earlier evidence."],
    steps: [
      { title: "Workspace keeps returning to Profile", page: "profile", detail: "Verify the signed-in account from Profile. If a code is expired, request another when the resend control is available." },
      { title: "Folder won’t open or the snapshot changed", page: "repositories", detail: "Use HTTPS or localhost and select the original project root. Try read-only import if native access is denied. Use Verify folder (read-only) to check a matching snapshot or restore missing source through the saved project’s action." },
      { title: "Optional native access in Brave", page: "repositories", detail: "Brave can use read-only folder selection with Shields enabled. If you want native access, open brave://flags/#file-system-access-api in Brave, enable File System Access API if listed, then relaunch. Availability of this experimental setting varies by version." },
      { title: "AI review or retrieval is unavailable", page: "settings", detail: "Check the saved personal provider, model access and reported limits. Hosted initial review requires OpenAI. If semantic retrieval is unavailable, search by keyword or use structural and lexical Investigation context." },
      { title: "A test is queued, paused or cannot approve a patch", page: "tests", detail: "Check runner availability, worker status and job phase. If submissions are paused, read the recorded results. If approval evidence is stale, select the current candidate and matching snapshot when testing is available." },
    ],
    outcome: "You can resume from the right checkpoint without repeating a paid operation or applying a change to the wrong folder.",
    next: [
      { label: "Go back to setup", topic: "get-started", detail: "Check the account and personal provider prerequisites." },
      { label: "Inspect the previous decision", topic: "verify-history", detail: "Review preserved evidence before trying again." },
    ],
  },
];

export const selectGuideTopic = (id: string | null): GuideTopic =>
  guideTopics.find((topic) => topic.id === id) ?? guideTopics[0];
