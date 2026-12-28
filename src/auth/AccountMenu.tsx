import { ClipboardList, LayoutDashboard, LogIn, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ROLE_LABELS, roleAllows, useAuth } from "./AuthProvider";

export function AccountMenu({ compact = false }: { compact?: boolean }) {
  const auth = useAuth();
  const here = `${window.location.pathname}${window.location.search}`;

  if (!auth.user) {
    return (
      <Button
        variant="outline"
        size="sm"
        className="h-9"
        title="Sign in"
        onClick={() =>
          // From the landing page each role goes to its own desk; elsewhere,
          // come back to the page you were on.
          window.location.assign(
            window.location.pathname === "/" ? "/login" : `/login?next=${encodeURIComponent(here)}`,
          )
        }
      >
        <LogIn className="h-4 w-4" aria-hidden="true" />
        <span className={compact ? "sr-only lg:not-sr-only" : "hidden sm:inline"}>Sign in</span>
      </Button>
    );
  }

  const initial = (auth.displayName ?? auth.user.email ?? "?").charAt(0).toUpperCase();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground shadow-soft ring-offset-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-label={`Account: ${auth.user.email}`}
          />
        }
      >
        {initial}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="space-y-0.5">
            <span className="block truncate text-sm font-semibold text-foreground">{auth.displayName}</span>
            <span className="block truncate text-xs font-normal text-muted-foreground">{auth.user.email}</span>
            <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              {ROLE_LABELS[auth.role ?? "resident"]}
            </span>
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => window.location.assign("/app?view=mine")}>
          <UserRound className="h-4 w-4" aria-hidden="true" />
          My reports
        </DropdownMenuItem>
        {roleAllows(auth.role, ["official"]) && (
          <DropdownMenuItem onClick={() => window.location.assign("/officials")}>
            <ClipboardList className="h-4 w-4" aria-hidden="true" />
            Council desk
          </DropdownMenuItem>
        )}
        {roleAllows(auth.role, ["admin"]) && (
          <DropdownMenuItem onClick={() => window.location.assign("/planner")}>
            <LayoutDashboard className="h-4 w-4" aria-hidden="true" />
            Admin console
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={() => auth.signOut()}>
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
