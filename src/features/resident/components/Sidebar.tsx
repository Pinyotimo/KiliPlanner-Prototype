import { useEffect, useRef } from "react";
import { pluralize } from "@/lib/plural";
import { useCollapsedRail } from "@/lib/useCollapsedRail";
import {
  Map,
  LayoutList,
  BarChart3,
  Bell,
  Info,
  X,
  Home,
  UserRound,
  LayoutDashboard,
  ClipboardList,
  LogIn,
  FlaskConical,
  Bookmark,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { ROLE_LABELS, roleAllows, useAuth } from "@/auth/AuthProvider";
import type { LucideIcon } from "lucide-react";
import { Button } from "../../../components/ui/button";
import { useMediaQuery } from "@/lib/useMediaQuery";
import { cn } from "@/lib/utils";

export type NavTab =
  | "map"
  | "feed"
  | "mine"
  | "saved"
  | "analytics"
  | "notifications"
  | "about";

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  openCount?: number;
  resolvedCount?: number;
  /** True while sample reports are on screen. */
  showingSample?: boolean;
}

/**
 * Each role gets its own rail. This one is the resident's: the views of the
 * public app and nothing else.
 *
 * The planner console is not here. It has its own rail of its own pages
 * (AdminSidebar), and the official desk has one too - a resident should not
 * be able to wander into a staff console from the community map. The landing
 * page is the public front door, and it is where a role is chosen.
 */
const ELSEWHERE_LINKS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/", label: "Landing page", icon: Home },
];

/**
 * The skip link. It sits outside the rail because the rail is transformed
 * off-canvas on small screens, and a transformed ancestor would trap a
 * fixed-position link with it.
 */
const COLLAPSED_KEY = "kili_sidebar_collapsed";

const SKIP_LINK_CLASS =
  "fixed left-3 top-3 z-[100] -translate-y-24 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground shadow-floating transition-transform focus:translate-y-0";

/** Move focus to the app's main region, which has no fragment id of its own. */
function focusAppContent() {
  const main = document.querySelector<HTMLElement>("main");
  if (!main) return;
  if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
  main.focus();
}

export default function Sidebar({
  isOpen,
  onClose,
  activeTab,
  onSelectTab,
  openCount = 0,
  resolvedCount = 0,
  showingSample = false,
}: SidebarProps) {
  const auth = useAuth();
  const asideRef = useRef<HTMLElement>(null);
  const isDocked = useMediaQuery("(min-width: 768px)");
  const offCanvas = !isDocked && !isOpen;
  // On a laptop or desktop the rail can fold down to icons.
  const { collapsed, toggle: toggleCollapsed } = useCollapsedRail(COLLAPSED_KEY, isDocked);

  // A drawer that is translated off screen must not keep its links in the
  // tab order, so it is made inert until it is on screen again.
  useEffect(() => {
    const node = asideRef.current;
    if (!node) return;
    if (offCanvas) node.setAttribute("inert", "");
    else node.removeAttribute("inert");
  }, [offCanvas]);

  // The drawer is a modal surface on small screens, so Escape dismisses it
  // and focus returns to the button that opened it.
  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      onClose();
      document
        .querySelector<HTMLElement>('[aria-label="Toggle navigation menu"]')
        ?.focus();
    }
    window.addEventListener("keydown", handleKeyDown);
    asideRef.current?.querySelector<HTMLElement>("a, button")?.focus();
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  const appNav: {
    id: NavTab;
    label: string;
    icon: LucideIcon;
    count: number;
  }[] = [
    { id: "feed", label: "Community feed", icon: LayoutList, count: openCount },
    { id: "map", label: "Estate map", icon: Map, count: 0 },
    { id: "mine", label: "My reports", icon: UserRound, count: 0 },
    { id: "saved", label: "Saved", icon: Bookmark, count: 0 },
    { id: "analytics", label: "Insights", icon: BarChart3, count: 0 },
    { id: "notifications", label: "Alerts", icon: Bell, count: 0 },
    { id: "about", label: "About", icon: Info, count: 0 },
  ];

  const itemClass = cn(
    "group flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
    collapsed && "justify-center px-0",
    "text-inverse-muted hover:bg-inverse-raised hover:text-inverse-foreground",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-inverse",
  );

  return (
    <>
      <a
        href="#app-content"
        onClick={(event) => {
          event.preventDefault();
          focusAppContent();
        }}
        className={SKIP_LINK_CLASS}
      >
        Skip to content
      </a>

      {/* Mobile backdrop */}
      {isOpen && (
        <button
          type="button"
          className="fixed inset-0 z-40 bg-foreground/40 backdrop-blur-[2px] md:hidden"
          onClick={onClose}
          aria-label="Close navigation sidebar"
        />
      )}

      {/* Sidebar rail */}
      <aside
        ref={asideRef}
        className={cn(
          "fixed top-0 bottom-0 left-0 z-50 flex w-64 flex-col border-r border-inverse-border bg-inverse text-inverse-foreground transition-[transform,width] duration-300 ease-out md:translate-x-0 md:static md:z-auto",
          collapsed && "md:w-[4.25rem]",
          isOpen ? "translate-x-0 shadow-floating" : "-translate-x-full",
        )}
        aria-label="Resident navigation"
      >
        {/* Header. On a laptop the top bar already shows the brand, so the
            rail shows only its fold button; the phone drawer shows the brand. */}
        <div
          className={cn(
            "flex items-center justify-between border-b border-inverse-border px-4",
            isDocked ? "min-h-11" : "min-h-16",
            collapsed && "justify-center px-2",
          )}
        >
          {isDocked ? (
            !collapsed && (
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-inverse-muted">Menu</p>
            )
          ) : (
            <a
              href="/app"
              className="min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-inverse"
            >
              <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-inverse-muted">
                KiliPlanner
              </p>
              <p className="mt-0.5 truncate text-lg font-semibold tracking-tight">
                Nyayo Estate
              </p>
              <p className="text-[11px] text-inverse-muted">Embakasi, Nairobi</p>
            </a>
          )}
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={toggleCollapsed}
            className="hidden text-inverse-muted hover:bg-inverse-raised hover:text-inverse-foreground md:inline-flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            title={`${collapsed ? "Expand" : "Collapse"} sidebar (Ctrl+B)`}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            className="md:hidden text-inverse-muted hover:bg-inverse-raised hover:text-inverse-foreground"
            aria-label="Close navigation sidebar"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Navigation */}
        <nav
          className={cn("min-h-0 flex-1 space-y-1 overflow-y-auto p-3", collapsed && "px-2")}
          aria-label="Main navigation"
        >
          {appNav.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;

            return (
              <button
                key={item.id}
                onClick={() => {
                  onSelectTab(item.id);
                  onClose();
                }}
                aria-current={isActive ? "page" : undefined}
                title={collapsed ? item.label : undefined}
                className={cn(
                  itemClass,
                  isActive &&
                    "bg-primary text-primary-foreground shadow-soft hover:bg-primary hover:text-primary-foreground",
                )}
              >
                <Icon
                  className={cn(
                    "h-4.5 w-4.5 shrink-0 transition-colors",
                    isActive
                      ? "text-primary-foreground"
                      : "text-inverse-muted group-hover:text-inverse-foreground",
                  )}
                />
                <span className={cn("truncate", collapsed && "sr-only")}>{item.label}</span>
                {item.count > 0 && !collapsed && (
                  <span
                    className={cn(
                      "ml-auto rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums",
                      isActive
                        ? "bg-primary-foreground/20 text-primary-foreground"
                        : "bg-inverse-raised text-inverse-muted",
                    )}
                  >
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Estate progress */}
        <div className={cn("space-y-2 px-3 pb-3", collapsed && "hidden")}>
          {showingSample && (
            <div className="flex items-start gap-2 rounded-lg border border-warning/40 bg-warning/10 px-3 py-2 text-[11px] leading-snug text-inverse-foreground">
              <FlaskConical className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              Showing sample reports. Live data could not be reached.
            </div>
          )}
          <div className="rounded-lg border border-inverse-border bg-inverse-raised px-3 py-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-inverse-muted">
              Estate progress
            </p>
            <p className="mt-1 text-sm font-semibold tabular-nums">
              {resolvedCount} fixed
              <span className="mx-1.5 text-inverse-muted">of</span>
              {pluralize(openCount + resolvedCount, "report")}
            </p>
            <div
              className="mt-2 h-1.5 overflow-hidden rounded-full bg-inverse-border"
              role="progressbar"
              aria-label="Share of reports fixed"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={openCount + resolvedCount ? Math.round((resolvedCount / (openCount + resolvedCount)) * 100) : 0}
            >
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${openCount + resolvedCount ? (resolvedCount / (openCount + resolvedCount)) * 100 : 0}%` }}
              />
            </div>
          </div>
        </div>

        {/* Staff desks, shown only to the roles that can open them */}
        {roleAllows(auth.role, ["official"]) && (
          <div className={cn("space-y-1 border-t border-inverse-border px-3 py-3", collapsed && "px-2")}>
            <p className={cn("px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-inverse-muted", collapsed && "sr-only")}>
              Staff
            </p>
            <a href="/officials" className={itemClass} title={collapsed ? "Council desk" : undefined}>
              <ClipboardList className="h-4.5 w-4.5 shrink-0 text-inverse-muted" aria-hidden="true" />
              <span className={cn("truncate", collapsed && "sr-only")}>Council desk</span>
            </a>
            {roleAllows(auth.role, ["admin"]) && (
              <a href="/planner" className={itemClass} title={collapsed ? "Admin console" : undefined}>
                <LayoutDashboard className="h-4.5 w-4.5 shrink-0 text-inverse-muted" aria-hidden="true" />
                <span className={cn("truncate", collapsed && "sr-only")}>Admin console</span>
              </a>
            )}
          </div>
        )}

        {/* Elsewhere - the public front door */}
        <div className={cn("space-y-1 border-t border-inverse-border px-3 py-3", collapsed && "px-2")}>
          <p className={cn("px-3 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-inverse-muted", collapsed && "sr-only")}>
            Elsewhere
          </p>
          {ELSEWHERE_LINKS.map((link) => {
            const Icon = link.icon;
            return (
              <a
                key={link.href}
                href={link.href}
                onClick={onClose}
                className={itemClass}
                aria-label={link.label}
                title={collapsed ? link.label : undefined}
              >
                <Icon
                  className="h-4.5 w-4.5 shrink-0 text-inverse-muted transition-colors group-hover:text-inverse-foreground"
                  aria-hidden="true"
                />
                <span className={cn("truncate", collapsed && "sr-only")}>{link.label}</span>
              </a>
            );
          })}
        </div>

        {/* Account */}
        <div className={cn("border-t border-inverse-border px-3 py-3", collapsed && "px-2")}>
          {auth.user ? (
            <div className={cn("flex items-center gap-2.5 rounded-lg px-2 py-1.5", collapsed && "flex-col px-0")}>
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
                title={collapsed ? `${auth.displayName} (${ROLE_LABELS[auth.role ?? "resident"]})` : undefined}
              >
                {(auth.displayName ?? "?").charAt(0).toUpperCase()}
              </span>
              <span className={cn("min-w-0 flex-1", collapsed && "sr-only")}>
                <span className="block truncate text-sm font-semibold">{auth.displayName}</span>
                <span className="block truncate text-[11px] text-inverse-muted">{ROLE_LABELS[auth.role ?? "resident"]}</span>
              </span>
              <button
                type="button"
                onClick={() => auth.signOut()}
                className="rounded-md px-2 py-1 text-[11px] font-semibold text-inverse-muted hover:bg-inverse-raised hover:text-inverse-foreground"
              >
                Sign out
              </button>
            </div>
          ) : (
            <a href="/login?next=%2Fapp" className={itemClass} title={collapsed ? "Sign in" : undefined}>
              <LogIn className="h-4.5 w-4.5 shrink-0 text-inverse-muted" aria-hidden="true" />
              <span className={cn("truncate", collapsed && "sr-only")}>Sign in or sign up</span>
            </a>
          )}
          {!collapsed && (
            <p className="mt-2 px-2 text-[10px] leading-snug text-inverse-muted">
              KiliPlanner for Nyayo Estate. Boundary &copy; OpenStreetMap contributors.
            </p>
          )}
        </div>
      </aside>

      {/* Fragment target for the skip link, sitting just before the main
          region so a browser without script still lands on the content. */}
      <span id="app-content" className="sr-only" />
    </>
  );
}
