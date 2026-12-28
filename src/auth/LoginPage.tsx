import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, KeyRound, Loader2, Mail, MapPin, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ThemeSwitcher } from "@/theme/ThemeSwitcher";
import { supabase } from "@/lib/supabaseClient";
import { cn } from "@/lib/utils";
import { recordConsoleActivity } from "@/admin/lib/auditLog";
import { ROLE_HOME, ROLE_LABELS, roleAllows, useAuth, type AppRole } from "./AuthProvider";

/** Only same-site paths are accepted as a place to return to. */
function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/app";
  return raw;
}

function requiredRoleFor(next: string): AppRole | null {
  if (next.startsWith("/planner")) return "admin";
  if (next.startsWith("/officials")) return "official";
  return null;
}

function Field({
  id,
  label,
  type,
  ...props
}: React.ComponentProps<typeof Input> & { id: string; label: string }) {
  // Passwords get a Show / Hide button: typing a password blind on a phone
  // keyboard is the most common reason a sign-in fails.
  const [reveal, setReveal] = useState(false);
  const isPassword = type === "password";
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium text-foreground">
        {label}
      </label>
      <div className="relative">
        <Input
          id={id}
          type={isPassword && reveal ? "text" : type}
          className={cn("h-11 text-base sm:h-10 sm:text-sm", isPassword && "pr-16")}
          {...props}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setReveal((value) => !value)}
            aria-controls={id}
            aria-pressed={reveal}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer rounded-md px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            {reveal ? "Hide" : "Show"}
          </button>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  const params = new URLSearchParams(window.location.search);
  const askedFor = params.get("next");
  const next = safeNext(askedFor);
  const updatingPassword = params.get("mode") === "update-password";
  const needed = requiredRoleFor(next);
  const auth = useAuth();

  const [tab, setTab] = useState<string>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  // Already signed in with the right role: carry on to where they were going.
  useEffect(() => {
    if (auth.loading || !auth.user || updatingPassword) return;
    // With no page asked for, each role starts on its own desk.
    if (!askedFor) {
      window.location.replace(ROLE_HOME[auth.role ?? "resident"]);
      return;
    }
    if (!needed || roleAllows(auth.role, [needed])) window.location.replace(next);
  }, [auth.loading, auth.user, auth.role, needed, next, askedFor, updatingPassword]);

  async function run(action: () => Promise<{ error: string | null; info?: string }>) {
    setBusy(true);
    setError(null);
    setInfo(null);
    const result = await action();
    setBusy(false);
    if (result.error) setError(result.error);
    if (result.info) setInfo(result.info);
    return result;
  }

  async function handleSignIn(event: FormEvent) {
    event.preventDefault();
    const result = await run(() => auth.signInWithPassword(email, password));
    if (result.error && next.startsWith("/planner")) {
      recordConsoleActivity({
        type: "sign_in_failed",
        summary: "Failed sign-in attempt",
        detail: email.trim(),
      });
    }
  }

  async function handleSignUp(event: FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      setError("Use a password of at least 8 characters.");
      return;
    }
    await run(() => auth.signUp(email, password, name));
  }

  async function handleUpdatePassword(event: FormEvent) {
    event.preventDefault();
    if (password.length < 8) {
      setError("Use a password of at least 8 characters.");
      return;
    }
    const result = await run(async () => {
      const { error } = await supabase.auth.updateUser({ password });
      return { error: error?.message ?? null, info: error ? undefined : "Password updated. You are signed in." };
    });
    if (!result.error) window.setTimeout(() => window.location.replace("/app"), 1200);
  }

  const wrongRole = auth.user && needed && !roleAllows(auth.role, [needed]);

  return (
    <div className="relative flex min-h-dvh flex-col bg-background text-foreground">
      <header className="flex h-16 items-center justify-between px-4 sm:px-6">
        <a href="/" className="flex items-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-soft">
            <MapPin className="h-4.5 w-4.5 stroke-[2.5]" aria-hidden="true" />
          </span>
          <span className="leading-none">
            <span className="block text-base font-bold tracking-tight">KiliPlanner</span>
            <span className="block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Nyayo Estate
            </span>
          </span>
        </a>
        <ThemeSwitcher />
      </header>

      <main className="flex flex-1 items-start justify-center px-4 pb-12 pt-4 sm:items-center">
        <Card className="w-full max-w-md shadow-floating">
          <CardHeader>
            <CardTitle className="text-xl">
              {updatingPassword
                ? "Choose a new password"
                : needed === "admin"
                  ? "Admin sign-in"
                  : needed === "official"
                    ? "Council sign-in"
                    : "Sign in to KiliPlanner"}
            </CardTitle>
            <CardDescription>
              {updatingPassword
                ? "Enter a new password for your account."
                : needed
                  ? `This area is for ${needed === "admin" ? "admins" : "council staff"}. Sign in with the account your admin approved.`
                  : "Reporters need an account to send a report from inside Nyayo Estate. Council and admin staff sign in here too."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!auth.configured && (
              <Alert>
                <AlertTitle>Sign-in is not set up yet</AlertTitle>
                <AlertDescription>
                  This copy of the app has no Supabase project, so accounts cannot be used. Add the keys in the hosting settings to turn sign-in on.
                </AlertDescription>
              </Alert>
            )}

            {wrongRole && (
              <Alert variant="destructive">
                <AlertTitle>Your account cannot open this area</AlertTitle>
                <AlertDescription>
                  You are signed in as {auth.user?.email} ({ROLE_LABELS[auth.role ?? "resident"]}). Ask a planner to give your account the {needed === "admin" ? "admin" : "official"} role, or sign out and use another account.
                  <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => auth.signOut()}>
                      Sign out
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => window.location.assign("/app")}>
                      Go to the resident app
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            )}

            {error && (
              <Alert variant="destructive" role="alert">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            {info && (
              <Alert role="status">
                <AlertDescription>{info}</AlertDescription>
              </Alert>
            )}

            {updatingPassword ? (
              <form onSubmit={handleUpdatePassword} className="space-y-4">
                <Field id="new-password" label="New password" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
                <Button type="submit" className="w-full" disabled={busy || !auth.configured}>
                  {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  Save password
                </Button>
              </form>
            ) : (
              <Tabs className="flex! flex-col! gap-2" value={tab} onValueChange={(value) => { setTab(String(value)); setError(null); setInfo(null); }}>
                <TabsList className="mb-2 grid! h-auto! w-full! grid-cols-3">
                  <TabsTrigger value="signin">Sign in</TabsTrigger>
                  <TabsTrigger value="link">Email link</TabsTrigger>
                  <TabsTrigger value="signup" disabled={Boolean(needed)}>New account</TabsTrigger>
                </TabsList>

                <TabsContent value="signin" className="pt-3">
                  <form onSubmit={handleSignIn} className="space-y-4">
                    <Field id="email" label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                    <Field id="password" label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                    <Button type="submit" className="w-full" disabled={busy || !auth.configured}>
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <KeyRound className="h-4 w-4" aria-hidden="true" />}
                      Sign in
                    </Button>
                    <button
                      type="button"
                      className="w-full text-center text-xs font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
                      onClick={() => email ? run(() => auth.sendPasswordReset(email)) : setError("Enter your email first, then tap Forgot password.")}
                    >
                      Forgot password?
                    </button>
                  </form>
                </TabsContent>

                <TabsContent value="link" className="pt-3">
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      void run(() => auth.sendMagicLink(email, next));
                    }}
                    className="space-y-4"
                  >
                    <Field id="link-email" label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                    <Button type="submit" className="w-full" disabled={busy || !auth.configured}>
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Mail className="h-4 w-4" aria-hidden="true" />}
                      Email me a sign-in link
                    </Button>
                    <p className="text-xs text-muted-foreground">No password needed. The link signs you in on this device.</p>
                  </form>
                </TabsContent>

                <TabsContent value="signup" className="pt-3">
                  <form onSubmit={handleSignUp} className="space-y-4">
                    <Field id="name" label="Your name" autoComplete="name" required value={name} onChange={(e) => setName(e.target.value)} />
                    <Field id="signup-email" label="Email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
                    <Field id="signup-password" label="Password (8 or more characters)" type="password" autoComplete="new-password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} />
                    <Button type="submit" className="w-full" disabled={busy || !auth.configured}>
                      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                      Create resident account
                    </Button>
                    <p className="text-xs text-muted-foreground">
                      New accounts are residents. Official and planner access is given by a planner.
                    </p>
                  </form>
                </TabsContent>
              </Tabs>
            )}

            <div className="flex items-start gap-2 rounded-lg bg-muted/60 p-3 text-xs text-muted-foreground">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
              Your name and email are never shown on the public map or feed.
            </div>
          </CardContent>
        </Card>
      </main>

      <footer className="pb-6 text-center">
        <a href={needed ? "/" : "/app"} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {needed ? "Back to the home page" : "Back to the estate map"}
        </a>
      </footer>
    </div>
  );
}
