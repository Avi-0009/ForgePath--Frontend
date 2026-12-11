import {
  Navigate,
  Outlet,
  Route,
  Routes,
  useMatch,
} from "react-router-dom";

import HomePage from "./layouts/HomePage";
import AppLayout from "./layouts/AppLayout";

import AuthPage from "./pages/AuthPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ProfilePage from "./pages/ProfilePage";
import SettingsPage from "./pages/SettingsPage";
import WorkspacePage from "./pages/WorkspacePage";
import RepositoriesPage from "./pages/RepositoriesPage";
import TasksPage from "./pages/TasksPage";
import AgentRunsPage from "./pages/AgentRunsPage";
import CodeIntelligencePage from "./pages/CodeIntelligencePage";
import { lazy } from "react";
import ApprovalsPage from "./pages/ApprovalsPage";
import NotFoundPage from "./pages/NotFoundPage";

import { useAuthStore } from "./store/useAuthStore";
import {
  ACCOUNT_ROUTES,
  canAccessProtectedRoute,
  needsEmailVerification,
} from "./routing/accountRoutes";

const InvestigationPage = lazy(() => import("./pages/InvestigationPage"));
const PatchReviewPage = lazy(() => import("./pages/PatchReviewPage"));
const TestLabPage = lazy(() => import("./pages/TestLabPage"));
const WorkflowGuidePage = lazy(() => import("./pages/WorkflowGuidePage"));

const PublicOnlyRoute = () => {
  const isAuthenticated = useAuthStore(
    (state) => state.isAuthenticated,
  );

  return isAuthenticated
    ? <Navigate to="/" replace />
    : <Outlet />;
};

const RequireAuth = () => {
  const isAuthenticated = useAuthStore(
    (state) => state.isAuthenticated,
  );
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const profileRoute = useMatch(ACCOUNT_ROUTES.profile);

  if (!user || !canAccessProtectedRoute({ isAuthenticated, token, user })) {
    return <Navigate to="/auth" replace />;
  }
  if (needsEmailVerification(user)) {
    return profileRoute
      ? <main className="min-h-dvh bg-app-bg text-app-text"><Outlet /></main>
      : <Navigate to={ACCOUNT_ROUTES.profile} replace />;
  }
  return <AppLayout key={user.id} />;
};

const App = () => (
  <Routes>
    <Route element={<PublicOnlyRoute />}>
      <Route path="/auth" element={<AuthPage />} />
      <Route path="/signup" element={<Navigate to="/auth?mode=signup" replace />} />
      <Route
        path="/forgot-password"
        element={<ForgotPasswordPage />}
      />
    </Route>

    <Route element={<RequireAuth />}>
      <Route path="/" element={<HomePage />} />
      <Route path="/tasks" element={<TasksPage />} />
      <Route
        path="/repositories"
        element={<RepositoriesPage />}
      />
      <Route path="/runs" element={<AgentRunsPage />} />
      <Route
        path="/intel"
        element={<CodeIntelligencePage />}
      />
      <Route
        path="/investigation"
        element={<InvestigationPage />}
      />
      <Route
        path="/patch-review"
        element={<PatchReviewPage />}
      />
      <Route path="/test-lab" element={<TestLabPage />} />
      <Route path="/guide" element={<WorkflowGuidePage />} />
      <Route
        path="/approvals"
        element={<ApprovalsPage />}
      />
      <Route path={ACCOUNT_ROUTES.settings} element={<SettingsPage />} />
      <Route
        path="/workspace"
        element={<WorkspacePage />}
      />

      <Route path={ACCOUNT_ROUTES.profile} element={<ProfilePage />} />
      <Route path="*" element={<NotFoundPage />} />
    </Route>
  </Routes>
);

export default App;
