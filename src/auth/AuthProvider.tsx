import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { isSupabaseConfigured, supabase } from "@/lib/supabaseClient";

/**
 * The three roles the estate works with. The stored names stay as they are
 * in the database; people see the labels.
 *
 * - resident ("Reporter"): anyone with an account. Can report from inside
 *   the estate, back and comment on reports, and edit their own while
 *   unverified.
 * - official ("Council"): county or estate staff. Work the reports: status,
 *   notes, assignment, insights and exports. Cannot rewrite what a
 *   resident reported.
 * - admin ("Admin"): runs the console. Everything council can do, plus
 *   roles, settings, deletes and the audit log.
 *
 * The role is read ONLY from app_metadata, which only the server (service
 * role or the set_user_role SQL function) can write. user_metadata is
 * editable by the user and must never grant access.
 */
export type AppRole = "resident" | "official" | "admin";

export const ROLE_LABELS: Record<AppRole, string> = {
  resident: "Reporter",
  official: "Council",
  admin: "Admin",
};

/** Where each role starts after signing in, when no other page was asked for. */
export const ROLE_HOME: Record<AppRole, string> = {
  resident: "/app",
  official: "/officials",
  admin: "/planner",
};

/** What each role can do, in plain words. Shown on the roles page and sign-in. */
export const ROLE_CAPABILITIES: Record<AppRole, string[]> = {
  resident: [
    "Report problems from inside Nyayo Estate",
    "Back and comment on neighbours' reports",
    "Edit or delete your own report while it is unverified",
    "Follow your reports and saved posts",
  ],
  official: [
    "Everything a reporter can see",
    "Change status, add council notes, take or assign work",
    "Read report analysis and insights",
    "Export reports to CSV or Google Sheets",
  ],
  admin: [
    "Everything council can do",
    "Give accounts the reporter, council or admin role",
    "Edit any report, delete reports, change estate settings",
    "Read the audit log and system health",
  ],
};

export function roleFromUser(user: User | null | undefined): AppRole | null {
  if (!user) return null;
  const role = user.app_metadata?.role;
  if (role === "admin") return "admin";
  if (role === "official" || role === "contractor") return "official";
  return "resident";
}

type Result = { error: string | null; info?: string };

interface AuthContextValue {
  configured: boolean;
  loading: boolean;
  session: Session | null;
  user: User | null;
  role: AppRole | null;
  displayName: string | null;
  signInWithPassword: (email: string, password: string) => Promise<Result>;
  signUp: (email: string, password: string, name: string) => Promise<Result>;
  sendMagicLink: (email: string, next?: string) => Promise<Result>;
  sendPasswordReset: (email: string) => Promise<Result>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const NOT_CONFIGURED =
  "Sign-in is not set up on this copy of the app yet (no Supabase project).";

function friendlyAuthError(message: string): string {
  const text = message.toLowerCase();
  if (text.includes("invalid login")) return "That email and password do not match an account.";
  if (text.includes("email not confirmed"))
    return "Please confirm your email first. Check your inbox for the link we sent.";
  if (text.includes("already registered")) return "An account with that email already exists. Try signing in.";
  if (text.includes("rate limit")) return "Too many attempts. Please wait a minute and try again.";
  return message;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(isSupabaseConfigured);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (active) setSession(data.session);
      })
      .finally(() => active && setLoading(false));
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const redirectTo = (next = "/app") =>
    `${window.location.origin}${next.startsWith("/") ? next : "/app"}`;

  const signInWithPassword = useCallback(async (email: string, password: string) => {
    if (!isSupabaseConfigured) return { error: NOT_CONFIGURED };
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    return { error: error ? friendlyAuthError(error.message) : null };
  }, []);

  const signUp = useCallback(async (email: string, password: string, name: string) => {
    if (!isSupabaseConfigured) return { error: NOT_CONFIGURED };
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        // Display name only. It grants nothing - roles live in app_metadata.
        data: { full_name: name.trim() },
        emailRedirectTo: redirectTo("/app"),
      },
    });
    if (error) return { error: friendlyAuthError(error.message) };
    return {
      error: null,
      info: data.session
        ? "Your account is ready."
        : "Check your email to confirm your account, then sign in.",
    };
  }, []);

  const sendMagicLink = useCallback(async (email: string, next?: string) => {
    if (!isSupabaseConfigured) return { error: NOT_CONFIGURED };
    const { error } = await supabase.auth.signInWithOtp({
      email: email.trim(),
      options: { emailRedirectTo: redirectTo(next), shouldCreateUser: true },
    });
    if (error) return { error: friendlyAuthError(error.message) };
    return { error: null, info: "We sent a sign-in link to your email. Open it on this device." };
  }, []);

  const sendPasswordReset = useCallback(async (email: string) => {
    if (!isSupabaseConfigured) return { error: NOT_CONFIGURED };
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: redirectTo("/login?mode=update-password"),
    });
    if (error) return { error: friendlyAuthError(error.message) };
    return { error: null, info: "If that email has an account, a reset link is on its way." };
  }, []);

  const signOut = useCallback(async () => {
    if (isSupabaseConfigured) await supabase.auth.signOut();
    setSession(null);
  }, []);

  const value = useMemo<AuthContextValue>(() => {
    const user = session?.user ?? null;
    const name =
      (user?.user_metadata?.full_name as string | undefined)?.trim() ||
      user?.email?.split("@")[0] ||
      null;
    return {
      configured: isSupabaseConfigured,
      loading,
      session,
      user,
      role: roleFromUser(user),
      displayName: name,
      signInWithPassword,
      signUp,
      sendMagicLink,
      sendPasswordReset,
      signOut,
    };
  }, [session, loading, signInWithPassword, signUp, sendMagicLink, sendPasswordReset, signOut]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside <AuthProvider>");
  return value;
}

/** Can this role open a surface that allows `allowed`? Admin opens everything. */
export function roleAllows(role: AppRole | null, allowed: AppRole[]): boolean {
  if (!role) return false;
  return role === "admin" || allowed.includes(role);
}

export function go(path: string) {
  window.history.pushState({}, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
