# ForgePath frontend

![ForgePath frontend banner](docs/images/forgepath-banner.png)

[![React](https://img.shields.io/badge/UI-React-61DAFB)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/Language-TypeScript-3178C6)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Build-Vite-646CFF)](https://vite.dev/)
[![Tailwind CSS](https://img.shields.io/badge/Styles-Tailwind%20CSS-06B6D4)](https://tailwindcss.com/)

[Live application](https://forgepath-frontend.vercel.app) · [Swagger API](https://forgepath-backend.onrender.com/docs) · [Backend repository](https://github.com/Avi-0009/ForgePath--Backend)

ForgePath is a browser workspace for reviewing a local codebase and following a proposed change from finding to tested revision. Select a folder, upload a snapshot, inspect evidence, and decide what may run or change. A Git hosting account is unnecessary.

The private hosted deployment serves the React application on Vercel and proxies API requests to Render. It supports persistent uploaded snapshots, initial AI reviews, source-backed Investigation, planning and patch review. The hosted Stockroom verification covered a saved baseline, the exact checkout proposal, test-bound approval, browser-local application, snapshot synchronization and a final pytest run. The targeted checkout defect was resolved without new failures.

Investigation conversations are scoped to the project owner and tied to the source snapshot. On the live deployment, a saved conversation and its question and answer survived a backend redeployment in PostgreSQL. Local installations can continue to use SQLite.

![ForgePath sign-in page on the live Vercel deployment](docs/images/live-sign-in.png)

## Application routes

| Route | Use |
|---|---|
| `/` | Overview of agent activity and available test summaries |
| `/repositories` | Connect or reconnect a folder, inspect saved inventory, upload snapshots and recover synchronization |
| `/tasks` | Convert review findings into engineering work, inspect plans and patch proposals, and apply an approved change to the verified local folder |
| `/runs` | Inspect project workflow progress and legacy agent history |
| `/intel` | Explore verified references, keyword search and explicitly authorized semantic indexing |
| `/investigation` | Ask project questions and inspect retrieved sources and conversation history |
| `/patch-review` | Inspect the current legacy workspace proposal. Links lead to Tasks and Test Lab for uploaded projects. |
| `/test-lab` | Select a saved snapshot or proposed patch, authorize testing, inspect worker status, compare failures and investigate repair evidence |
| `/approvals` | Inspect project decisions and legacy checkpoints before submitting a decision |
| `/settings`, `/profile` | Configure personal AI providers, manage profile details and sign out |
| `/workspace` | Work with a separately authorized server workspace |
| `/auth`, `/signup`, `/forgot-password` | Sign in, register if admitted by the server, or recover an account |

### A typical repair

Start in **Repositories**. A saved snapshot has an identity, file count and size. Review findings can become persistent tasks. Approving a plan, generating a patch, running a test and applying a change are separate actions.

In **Test Lab**, choose the project and execution target. A candidate run uses the proposed content inside a disposable sandbox. The history records queue wait separately from execution time. Inspect the exact snapshot and patch evidence before approving a repair, particularly when a suite still has failing tests. An authorized failure investigation or repair can call the selected provider.

On the hosted deployment, pytest is the only runner and new submissions are normally paused. An operator opens a window after the worker is ready. While paused, you can still view saved jobs and compare evidence. Local deployments can offer pytest, npm and Go when the corresponding runners are configured. Test Lab reads availability from the backend.

To **apply locally**, grant access to the matching folder in a supported browser. ForgePath checks the approved content, verifies the write and uploads the new snapshot. If the local write succeeds and upload is interrupted, follow the synchronization recovery action for that folder. Keep earlier task and test records as evidence for their original snapshot.

## Development

Use Node.js 24, npm and the backend repository alongside this checkout. Start PostgreSQL, the API, and the necessary workers as described in the [backend setup](https://github.com/Avi-0009/ForgePath--Backend#readme). From this repository in PowerShell:

```powershell
npm ci
npm run dev -- --host 0.0.0.0
```

Open `https://localhost:5173/`. Vite uses a development certificate and proxies `/api` to `http://127.0.0.1:8000`. Use a consistent trusted origin for browser folder permissions. `VITE_API_BASE_URL` changes the default `/api/v1` API prefix. Every Vite environment value shipped to the browser is public. Keep provider credentials and database connection settings on the backend.

## Code map

The client uses React, TypeScript, Vite, React Router, Zustand, TanStack Query, Ky and Tailwind CSS.

| Location | Responsibility |
|---|---|
| `src/main.tsx` | Error boundary, session restoration, account-scoped query cache and browser router |
| `src/App.tsx` | Public and protected routes and on-demand page imports |
| `src/layouts/`, `src/pages/` | Application shell and route-level workflows |
| `src/components/repositories/` | Folder access, snapshot collection, reconnection and verified local writes |
| `src/components/engineering/`, `src/components/reviews/` | Decisions, execution controls, job polling, comparisons and patch evidence |
| `src/Api/`, `src/store/` | Typed API clients, authenticated requests, refresh coordination and scoped client state |
| `src/index.css` | Palette, typography, spacing utilities, panel treatment, focus and native select styling |
| `tests/`, `tools/responsive-audit/` | Node regressions and a separate interactive browser accessibility audit |

Session restoration uses the server refresh cookie. The access token stays in memory. Changing accounts remounts the protected layout and clears scoped state. Requests returning after a session or project change must not repopulate the new view. The active project identifier and signed-out marker serve different purposes; neither is a provider credential.

## Interface and design verification

The shell uses a desktop sidebar and a keyboard-accessible mobile drawer. Native confirmation dialogs, route focus, a skip link, scrollable code output, copy controls and full identity values support review of long engineering records. Lime marks primary actions and active navigation; status colors distinguish warnings, errors and outcomes.

Check desktop layouts at 1280×720, 1366×768, 1440×900, 1920×1080 and 2560×1440, as well as narrow and tablet widths. Include a long diff, pending approval, empty queue, offline worker, expired lease, provider failure and stale snapshot. The browser audit under `tools/responsive-audit` requires its own dependencies and an interactive test account.

For Pencil design work, open the supported MCP integration, inspect existing documents, and create or update `design/forgepath-desktop.pen` through Pencil. Render the frames and compare them with browser screenshots before translating tokens into CSS. A verified Pencil document is still outstanding.

## Tests and deployment

```powershell
npm test
npm run lint
npm run build
```

The build emits `dist/`. Test Lab, Investigation and Patch Review are loaded on demand. The main bundle still exceeds Vite's 500 kB warning threshold. Keep previously published hashed assets available during rollout so an open browser tab can load its route chunks.

The provided Dockerfile builds with Node and serves the output with Nginx. The backend Compose file builds the sibling frontend, proxies API traffic, and publishes the frontend on loopback. On another host, provide HTTPS, the correct API upstream and a fallback to `index.html` for direct route navigation. A static asset server alone cannot run reviews or tests.

### Troubleshooting

- **Signed out after refresh:** check the API origin, cookie policy, HTTPS trust and backend availability.
- **Project exists but its snapshot is missing:** verify the project and snapshot identity. For a local deployment, check that the API and worker share the configured snapshot store.
- **Test submissions are paused or a job remains queued:** check the notice, worker heartbeat and job phase in Test Lab. The execution timeout begins when the runner starts.
- **Candidate disappeared:** refresh the project. A changed snapshot, changed proposal, rejection or completed application affects eligibility.
- **Folder access lost:** reopen the same origin and reconnect the intended folder. Review identity checks before any local write.
- **Direct URL returns an HTTP 404:** configure SPA fallback on the static host and keep API requests routed to the backend.

The verified hosted workflow is limited to admitted accounts. Folder selection and local application require a browser that supports the File System Access API and permission to the intended folder. Hosted npm and Go remain future additions. The Investigation persistence check used source retrieval with semantic retrieval disabled. See the [backend operations guide](https://github.com/Avi-0009/ForgePath--Backend#hosted-test-lab-operations) for worker availability and recovery.
