
import { useState, type ComponentType } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  Activity,
  Beaker,
  BookOpen,
  CheckSquare,
  FolderGit,
  GitPullRequest,
  LayoutDashboard,
  ListTodo,
  Pin,
  Search,
  Settings,
  ShieldAlert,
} from "lucide-react";

import { useAuthStore } from "../../store/useAuthStore";
import logo from "../../assets/forgepath.svg";
import "./sidebar.css";

type SidebarProps =
  | { isOpen: true; setIsOpen: (value: boolean) => void }
  | { isOpen: false; pinned: boolean; onTogglePin: () => void };

interface NavigationItem {
  label: string;
  path: string;
  icon: ComponentType<{
    className?: string;
    "aria-hidden"?: boolean;
  }>;
  count?: number;
}

const workspaceItems: NavigationItem[] = [
  {
    label: "Overview",
    path: "/",
    icon: LayoutDashboard,
  },
  {
    label: "Tasks",
    path: "/tasks",
    icon: ListTodo,
    count: 4,
  },
  {
    label: "Repositories",
    path: "/repositories",
    icon: FolderGit,
  },
  {
    label: "Code intelligence",
    path: "/intel",
    icon: Search,
  },
];

const engineeringItems: NavigationItem[] = [
  {
    label: "Agent runs",
    path: "/runs",
    icon: Activity,
  },
  {
    label: "Investigation",
    path: "/investigation",
    icon: ShieldAlert,
  },
  {
    label: "Patch review",
    path: "/patch-review",
    icon: GitPullRequest,
    count: 2,
  },
  {
    label: "Test lab",
    path: "/test-lab",
    icon: Beaker,
  },
  {
    label: "Approvals",
    path: "/approvals",
    icon: CheckSquare,
    count: 1,
  },
];

const systemItems: NavigationItem[] = [
  {
    label: "Workflow guide",
    path: "/guide",
    icon: BookOpen,
  },
  {
    label: "Settings",
    path: "/settings",
    icon: Settings,
  },
];

const NavigationGroup = ({
  title,
  items,
  onNavigate,
}: {
  title: string;
  items: NavigationItem[];
  onNavigate: () => void;
}) => {
  return (
    <div className="space-y-2">
      <h2 className="forgepath-sidebar-heading px-3 text-micro font-bold uppercase tracking-eyebrow text-app-dim">
        <span className="forgepath-sidebar-label">{title}</span>
      </h2>

      <div className="space-y-1">
        {items.map((item) => {
          const Icon = item.icon;

          return (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.path === "/"}
              onClick={onNavigate}
              className={({ isActive }) =>
                [
                  "forgepath-sidebar-link flex min-h-11 items-center gap-3 md:min-h-9",
                  "rounded-lg px-3 py-2 text-xs",
                  "transition-colors",
                  isActive
                    ? "bg-app-panel3 text-app-accent font-semibold"
                    : "text-app-muted hover:bg-app-btn hover:text-app-text",
                ].join(" ")
              }
            >
              <Icon
                className="h-4 w-4 shrink-0"
                aria-hidden={true}
              />

              <span className="forgepath-sidebar-label min-w-0 flex-1 truncate">
                {item.label}
              </span>

              {/* {item.count !== undefined && (
                <span className="shrink-0 rounded-md bg-app-panel3 px-2 py-0.5 text-micro font-semibold text-app-muted">
                  {item.count}
                </span>
              )} */}
            </NavLink>
          );
        })}
      </div>
    </div>
  );
};

const Sidebar = (props: SidebarProps) => {
  const { isOpen } = props;
  const navigate = useNavigate();
  const [hovered, setHovered] = useState(false);

  const isAuthenticated = useAuthStore(
    (state) => state.isAuthenticated
  );

  const user = useAuthStore((state) => state.user);

  const closeSidebar = () => {
    if (props.isOpen) props.setIsOpen(false);
  };

  return (
    <aside
      id={isOpen ? "forgepath-sidebar" : "forgepath-desktop-sidebar"}
      aria-label="Main navigation"
      data-hovered={!isOpen && hovered}
      onPointerEnter={isOpen ? undefined : (event) => {
        if (event.pointerType === "mouse" || event.pointerType === "pen") setHovered(true);
      }}
      onPointerLeave={isOpen ? undefined : (event) => {
        if (event.pointerType === "mouse" || event.pointerType === "pen") setHovered(false);
      }}
      className={[
        "flex min-h-0 shrink-0 flex-col bg-app-panel",
        isOpen ? "w-full flex-1 overflow-y-auto" : "h-full w-52 border-r border-app-line xl:w-56",
      ].join(" ")}
    >
      <div className="forgepath-sidebar-top shrink-0 px-4 pb-4 pt-6">
        <NavLink
          to="/"
          onClick={closeSidebar}
          aria-label={isOpen ? undefined : "ForgePath home"}
          className="forgepath-sidebar-brand flex items-center gap-3 px-2"
        >
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-app-accent">
            <img
              src={logo}
              alt=""
              className="h-10 w-10"
            />
          </div>

          <div className="forgepath-sidebar-label min-w-0">
            <strong className="block truncate font-manrope text-lg font-extrabold tracking-tight text-app-text">
              ForgePath
            </strong>

            <span className="block text-micro uppercase tracking-wider text-app-dim">
              Engineering agent
            </span>
          </div>
        </NavLink>

        {!props.isOpen && (
          <button
            type="button"
            aria-label="Pin sidebar"
            aria-pressed={props.pinned}
            onClick={props.onTogglePin}
            title={props.pinned ? "Unpin sidebar" : "Pin sidebar"}
            className="forgepath-sidebar-pin rounded-md text-app-muted hover:bg-app-btn hover:text-app-text aria-pressed:bg-app-accent-soft-hover aria-pressed:text-app-accent"
          >
            <Pin size={15} aria-hidden="true" />
          </button>
        )}

        {isAuthenticated ? (
          <NavLink
            to="/profile"
            onClick={closeSidebar}
            aria-label={isOpen ? undefined : (user?.name ? `Profile for ${user.name}` : "Profile")}
            className="forgepath-sidebar-account mt-4 flex min-h-11 items-center gap-3 rounded-md border border-app-line bg-app-panel2 p-2 transition-colors hover:border-app-line-hover"
          >
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-app-panel3 text-xs font-bold text-app-text">
              {user?.name?.charAt(0)?.toUpperCase() || "F"}
            </span>

            <span className="forgepath-sidebar-label min-w-0 flex-1">
              <strong className="block truncate text-xs font-semibold text-app-text">
                {user?.name || "Personal workspace"}
              </strong>

              <span className="mt-1 block truncate text-micro text-app-muted">
                Local instance
              </span>
            </span>
          </NavLink>
        ) : (
          <button
            type="button"
            onClick={() => {
              closeSidebar();
              navigate("/auth");
            }}
            className="btn btn-primary mt-6 w-full"
          >
            Sign in to Workspace
          </button>
        )}
      </div>

      <nav aria-label="Primary navigation" className={`space-y-6 px-4 pb-5 pt-2 ${isOpen ? "flex-1" : "min-h-0 flex-1 overflow-y-auto"}`}>
        <NavigationGroup
          title="Workspace"
          items={workspaceItems}
          onNavigate={closeSidebar}
        />

        <NavigationGroup
          title="Engineering"
          items={engineeringItems}
          onNavigate={closeSidebar}
        />

        <NavigationGroup
          title="System"
          items={systemItems}
          onNavigate={closeSidebar}
        />
      </nav>

    </aside>
  );
};

export default Sidebar;
