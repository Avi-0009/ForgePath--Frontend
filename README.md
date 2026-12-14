# ForgePath Frontend

![ForgePath frontend banner](docs/images/forgepath-banner.png)

[![React](https://img.shields.io/badge/UI-React-61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/Language-TypeScript-3178C6)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Build-Vite-646CFF)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Styles-Tailwind%20CSS-06B6D4)](https://tailwindcss.com/)

[Live application](https://forgepath-frontend.vercel.app/) · [Create an account](https://forgepath-frontend.vercel.app/signup) · [API documentation](https://forgepath-backend.onrender.com/docs) · [Backend repository](https://github.com/Avi-0009/ForgePath--Backend)

ForgePath is a browser workspace for reviewing a local codebase and taking a proposed change from finding to approval. Open a folder, save a source snapshot, inspect AI findings and source evidence, then decide what to test or apply. The workflow works with local folders without a Git hosting account.

Public registration is open. Verify your email in **Profile** before accessing the hosted workspace. Verification and password reset use branded emails with time-limited six-digit codes and plain-text alternatives.

## Start a workflow

The authenticated **Workflow guide** at `/guide` is under **System**. It includes prerequisites, workflow diagrams, steps, expected outcomes, alternative routes and troubleshooting by objective.

1. In **Repositories**, open a local folder, preview eligible files and confirm the snapshot. Confirmation attempts an initial read-only review. If the request is rejected, the saved snapshot stays available. Resolve the reported issue and use **Retry review of saved snapshot** when offered, or open the saved project and start its review from Overview. A retry does not create a project or re-upload source.
2. Use **Code intelligence** for keyword search or **Investigation** to preview source context and authorize a source-backed question. Snapshots and hosted Investigation conversations persist in PostgreSQL. A conversation stays tied to the snapshot it used.
3. Turn an initial review finding into a task. In **Tasks**, authorize planning, review the plan and generate a patch proposal. Inspect the exact diff and record decisions in **Tasks** or **Approvals**. Proposals that require test-bound approval need matching evidence in **Test Lab**.
4. To apply an approved patch, select **Apply to local folder**. The browser verifies the target and writes the approved change, then synchronizes a new snapshot. **Tasks**, **Agent runs** and **Test Lab** retain earlier decisions, progress and results.

Use ForgePath on HTTPS or localhost. **Open local folder** appears when the browser exposes the native File System Access API, as desktop Chrome and Edge typically do. Native selection requests read access. Applying a patch directly also requires a connected folder and separate browser write permission. **Import folder (read-only)** is available where the browser supports directory input, including the tested Brave and Firefox builds. Use it if native access is unavailable or denied. Read-only selections are temporary. Use **Verify folder (read-only)** to compare a fresh selection against a saved snapshot.

In Brave, native access may require the optional **File System Access API** flag. Open `brave://flags/#file-system-access-api`, enable it if listed, and relaunch Brave. This experimental setting may vary by version. Read-only import works with default Brave settings, including Shields.

If browser write access is unavailable, use **Download approved .diff** in Tasks and apply it locally. Then choose **Synchronize manually applied patch** and select the project root. ForgePath verifies the entire eligible source tree and the exact approved transition before publishing a new snapshot. Test-bound approvals still require the original test evidence. Playwright WebKit coverage does not verify macOS or iOS Safari.

### Route map

| Route | Use |
| --- | --- |
| `/`, `/guide` | Workspace overview and objective-based workflow guide |
| `/repositories`, `/intel` | Import or reconnect a folder, inspect a saved snapshot and search source |
| `/investigation`, `/runs` | Source-backed questions, saved conversations, review progress and workflow history |
| `/tasks`, `/approvals` | Findings, implementation plans, uploaded-project patch proposals and approval decisions |
| `/test-lab` | Test history, worker availability, baseline comparisons and eligible execution |
| `/patch-review`, `/workspace` | Diff and source views for the separately configured server-workspace workflow |
| `/settings`, `/profile` | Personal AI setup, workspace preferences and account verification |
| `/auth`, `/signup`, `/forgot-password` | Sign-in, public registration and password recovery |

### AI and test availability

- **Personal AI** is configured in **Settings → Model provider → Bring your own API key**. Supported providers are NVIDIA, OpenAI, Anthropic and Hugging Face. Save a compatible model identifier and key. Hosted initial reviews require personal OpenAI. Hosted Investigation requires a personal provider. Saved keys stay on the backend.
- **Semantic retrieval** requires a compatible index and available managed embedding capacity. Keyword search and lexical Investigation context remain available independently of indexing.
- **Hosted Test Lab** keeps recorded results, comparisons and test-bound evidence accessible. New queued and direct executions are disabled in public registration mode. The hosted runner is pytest. Local deployments can offer pytest, npm or Go with the corresponding workers and runner images.
- **Server workspaces** require explicit backend configuration. Contextual guidance inside other pages and onboarding overlays are deferred.

## Local development

Use Node.js 24 and npm. Start the API and PostgreSQL using the [backend Windows setup](https://github.com/Avi-0009/ForgePath--Backend#windows-development). Run from this repository in PowerShell.

```powershell
npm ci
npm run dev
```

Open [https://localhost:5173/](https://localhost:5173/). Vite uses a development certificate and proxies `/api` to `http://127.0.0.1:8000`. The default client API base is `/api/v1`. Set `VITE_API_BASE_URL` only when an environment uses a different API base. Keep credentials out of Vite environment values because they are visible in the browser.

## Architecture and checks

The client uses React, TypeScript, Vite, Tailwind CSS, React Router, Zustand, TanStack Query and Ky. The hosted Vercel deployment proxies API requests to the FastAPI backend. The browser restores sessions with a server refresh cookie, keeps access tokens in memory and scopes cached state to the signed-in account.

| Location | Responsibility |
| --- | --- |
| `src/main.tsx`, `src/App.tsx` | Application wrappers, session restoration and protected routing |
| `src/pages/`, `src/layouts/` | Engineering workflows and responsive application shell |
| `src/components/` | Source selection, approvals, test evidence and accessible controls |
| `src/Api/`, `src/store/` | Typed API requests, coordinated refresh and scoped state |
| `src/index.css`, `tests/` | Design tokens and frontend regression coverage |

```powershell
npm test
npm run lint
npm run build
```

The build writes `dist/`. Guide, Investigation, Patch Review and Test Lab load on demand. Vercel’s configuration provides SPA fallback and the API proxy. The supplied Dockerfile serves the same build with Nginx.
