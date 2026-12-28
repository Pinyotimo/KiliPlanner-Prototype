import type { ReactNode } from "react";
import { Loader2, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ROLE_LABELS, roleAllows, useAuth, type AppRole } from "./AuthProvider";

/**
 * Gate a whole surface on a role. Signed-out visitors are sent to /login
 * with a way back; signed-in accounts without the role are told why.
 *
 * This is a convenience for people. The real protection is in the database:
 * row-level security and the status RPC check the same app_metadata role.
 */
export function RequireRole({ roles, children }: { roles: AppRole[]; children: ReactNode }) {
  const auth = useAuth();
  const here = `${window.location.pathname}${window.location.search}`;

  if (auth.loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center gap-2 bg-background text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        Checking your access...
      </div>
    );
  }

  if (!auth.user) {
    window.location.replace(`/login?next=${encodeURIComponent(here)}`);
    return null;
  }

  if (!roleAllows(auth.role, roles)) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background p-4 text-foreground">
        <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 text-center shadow-floating">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <Lock className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
          </span>
          <h1 className="text-lg font-bold">This area needs another role</h1>
          <p className="text-sm text-muted-foreground">
            You are signed in as {auth.user.email} ({ROLE_LABELS[auth.role ?? "resident"]}). This page is for{" "}
            {roles.map((role) => ROLE_LABELS[role].toLowerCase()).join(" or ")} accounts. A planner can change your role.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={() => window.location.assign("/app")}>Open the resident app</Button>
            <Button variant="outline" onClick={() => auth.signOut()}>
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
