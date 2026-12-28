import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { Cloud, LogIn, LogOut, ShieldCheck, AlertTriangle } from "lucide-react";
import {
  bootstrapWorkspace,
  getSupabaseClient,
  isCloudConfigured,
  type WorkspaceSummary,
} from "./supabaseClient";
import { db } from "../db/database";

export default function CloudAccountPanel() {
  const [session, setSession] = useState<Session | null>(null);
  const [workspace, setWorkspace] = useState<WorkspaceSummary | null>(null);
  const [pendingOutboxCount, setPendingOutboxCount] = useState(0);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState(false);

  useEffect(() => {
    void db.syncOutbox
      .where("status")
      .anyOf(["pending", "sending", "conflict", "failed"])
      .count()
      .then(setPendingOutboxCount)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    let mounted = true;
    void client.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session ?? null);
      if (data.session) {
        try {
          const ws = await bootstrapWorkspace();
          if (mounted) setWorkspace(ws);
        } catch (err) {
          if (mounted) {
            setError(true);
            setMessage(err instanceof Error ? err.message : "Could not load workspace.");
          }
        }
      }
    });

    const { data: sub } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      if (!nextSession) {
        setWorkspace(null);
        return;
      }
      void bootstrapWorkspace()
        .then((ws) => {
          if (mounted) setWorkspace(ws);
        })
        .catch(() => {});
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  async function handleSignIn(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const client = getSupabaseClient();
    if (!client) return;

    setBusy(true);
    setError(false);
    setMessage("");
    try {
      const { error: authError } = await client.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (authError) throw authError;

      const ws = await bootstrapWorkspace();
      setWorkspace(ws);
      setPassword("");
      setMessage(`Signed in to "${ws.workspace_name}". Synchronization activates in Phase B.`);
    } catch (err) {
      setError(true);
      setMessage(err instanceof Error ? err.message : "Sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    const client = getSupabaseClient();
    if (!client) return;

    setBusy(true);
    setError(false);
    setMessage("");
    try {
      const { error: outError } = await client.auth.signOut();
      if (outError) throw outError;
      setWorkspace(null);
      setMessage(
        pendingOutboxCount > 0
          ? `Signed out. ${pendingOutboxCount} local pending change(s) remain safely stored on this device.`
          : "Signed out. Your local atelier cache remains intact on this device."
      );
    } catch (err) {
      setError(true);
      setMessage(err instanceof Error ? err.message : "Could not sign out.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel backup-panel">
      <div className="section-heading">
        <div>
          <div className="eyebrow">MULTI-DEVICE WORKSPACE</div>
          <h2>Loopi Cloud Account</h2>
        </div>
        <Cloud className="heading-decoration" size={21} />
      </div>

      {!isCloudConfigured ? (
        <div className="backup-message backup-warning-note" role="status">
          <AlertTriangle size={16} />
          <span>
            Cloud sign-in is not yet connected in this build. Loopi Studio is running safely in local Dexie mode while the Supabase project is provisioned for Phase B synchronization.
          </span>
        </div>
      ) : session ? (
        <div className="backup-actions">
          <div className="backup-action-card">
            <span className="backup-action-icon">
              <ShieldCheck size={21} />
            </span>
            <div className="backup-action-copy">
              <strong>{workspace?.workspace_name ?? "Loopi Studio"}</strong>
              <span>
                Signed in as {session.user.email}
                {workspace ? ` · Role: ${workspace.role} · Epoch ${workspace.restore_epoch}` : ""}
              </span>
            </div>
            <button
              type="button"
              className="backup-button"
              onClick={() => void handleSignOut()}
              disabled={busy}
            >
              <LogOut size={16} />
              Sign out
            </button>
          </div>
          {pendingOutboxCount > 0 && (
            <div className="backup-message backup-warning-note" role="status">
              <AlertTriangle size={16} />
              <span>
                {pendingOutboxCount} local queued mutation(s) are retained on this device. Signing out never deletes local records.
              </span>
            </div>
          )}
        </div>
      ) : (
        <form onSubmit={(e) => void handleSignIn(e)} className="cloud-auth-form">
          <p className="backup-description">
            Sign in with your Loopi Studio account so your laptop, phone, and tablet resolve to the same shared workspace.
          </p>
          <div className="cloud-auth-fields">
            <label className="yarn-field">
              <span>Email</span>
              <input
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>
            <label className="yarn-field">
              <span>Password</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </label>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button type="submit" className="backup-button" disabled={busy}>
              <LogIn size={16} />
              {busy ? "Signing in..." : "Sign in"}
            </button>
          </div>
        </form>
      )}

      {message && (
        <div className={`backup-message ${error ? "backup-error" : ""}`} role="status">
          {error ? <AlertTriangle size={16} /> : <ShieldCheck size={16} />}
          <span>{message}</span>
        </div>
      )}

      <div className="backup-footnote">
        <ShieldCheck size={15} />
        <span>
          Workspace access uses Row Level Security with your authenticated session. No privileged keys are ever stored in the browser.
        </span>
      </div>
    </section>
  );
}
