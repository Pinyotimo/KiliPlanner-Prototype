import { useEffect, useState, type FormEvent } from "react";
import { Loader2, ShieldCheck, UserCog } from "lucide-react";
import { supabase } from "@/lib/supabaseClient";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ROLE_CAPABILITIES, ROLE_LABELS, type AppRole } from "@/auth/AuthProvider";
import { recordConsoleActivity } from "../lib/auditLog";

type StaffRow = { email: string; role: string };

const STORED_TO_ROLE: Record<string, AppRole> = {
  resident: "resident",
  official: "official",
  contractor: "official",
  admin: "admin",
};

/**
 * Who holds which role, what each role can do, and a form to change a role.
 * The change itself is made by set_user_role() in the database, which only
 * runs for admins.
 */
export default function AdminRoles() {
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<AppRole>("official");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  async function load() {
    const { data, error } = await supabase.rpc("list_staff_accounts");
    if (error) {
      setLoadError(error.message);
      setStaff([]);
    } else {
      setLoadError(null);
      setStaff((data ?? []) as StaffRow[]);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!email.trim()) return;
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc("set_user_role", { target_email: email.trim(), new_role: role });
    setBusy(false);
    if (error) {
      setMessage({ ok: false, text: error.message });
      return;
    }
    recordConsoleActivity({ type: "settings_change", summary: "Changed an account role", detail: `${email.trim()} is now ${ROLE_LABELS[role]}` });
    setMessage({ ok: true, text: `${email.trim()} is now ${ROLE_LABELS[role]}. They see the change the next time they sign in.` });
    setEmail("");
    void load();
  }

  return (
    <div className="space-y-6">
      <section className="grid gap-4 md:grid-cols-3">
        {(Object.keys(ROLE_LABELS) as AppRole[]).map((key) => (
          <article key={key} className="rounded-xl border border-border bg-card p-4 shadow-soft">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" /> {ROLE_LABELS[key]}
            </h2>
            <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
              {ROLE_CAPABILITIES[key].map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <UserCog className="h-4 w-4 text-primary" aria-hidden="true" /> Change a role
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          The person needs an account first. Everyone who signs up starts as a reporter.
        </p>
        <form onSubmit={handleSubmit} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="min-w-56 flex-1 text-xs font-medium text-muted-foreground">
            Account email
            <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required className="mt-1" />
          </label>
          <label className="text-xs font-medium text-muted-foreground">
            Role
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as AppRole)}
              className="mt-1 block rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground"
            >
              <option value="resident">{ROLE_LABELS.resident}</option>
              <option value="official">{ROLE_LABELS.official}</option>
              <option value="admin">{ROLE_LABELS.admin}</option>
            </select>
          </label>
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Save role
          </Button>
        </form>
        {message && (
          <p role="status" className={message.ok ? "mt-3 text-xs text-foreground" : "mt-3 text-xs text-destructive"}>
            {message.text}
          </p>
        )}
      </section>

      <section className="rounded-xl border border-border bg-card p-5 shadow-soft">
        <h2 className="text-sm font-semibold">Council and admin accounts</h2>
        {staff === null ? (
          <p className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading...
          </p>
        ) : loadError ? (
          <p className="mt-2 text-xs text-muted-foreground">
            The list could not be read ({loadError}). Run the latest migration in Supabase.
          </p>
        ) : staff.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">No council or admin accounts yet.</p>
        ) : (
          <table className="mt-3 w-full text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">Email</th>
                <th className="py-1 font-medium">Role</th>
              </tr>
            </thead>
            <tbody>
              {staff.map((row) => (
                <tr key={row.email} className="border-t border-border">
                  <td className="py-2">{row.email}</td>
                  <td className="py-2">{ROLE_LABELS[STORED_TO_ROLE[row.role] ?? "resident"]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
