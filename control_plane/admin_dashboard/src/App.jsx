import { useCallback, useEffect, useMemo, useState } from "react";
import { envConfigured, invokeFunction, supabase } from "./lib/supabase.js";

const TABS = [
  "assignments",
  "approvals",
  "tasks",
  "laptops",
  "health",
  "audit",
];

function badgeClass(status) {
  if (["ok", "approved", "done", "active", "completed"].includes(status)) {
    return "badge ok";
  }
  if (["pending", "claimed", "blocked", "degraded", "draft", "held"].includes(status)) {
    return "badge warn";
  }
  if (["rejected", "down", "cancelled"].includes(status)) {
    return "badge danger";
  }
  return "badge";
}

export default function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [tab, setTab] = useState("assignments");
  const [email, setEmail] = useState("po@example.com");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [rows, setRows] = useState({
    assignments: [],
    approvals: [],
    tasks: [],
    laptops: [],
    health: [],
    audit: [],
  });
  const [newAssignment, setNewAssignment] = useState({
    title: "",
    description: "",
    role: "developer",
  });

  const token = session?.access_token;

  useEffect(() => {
    if (!envConfigured || !supabase) {
      setError(
        "This Netlify build is missing VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. Set them in Netlify → Site configuration → Environment variables, then trigger a new deploy.",
      );
      return undefined;
    }
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const loadProfile = useCallback(async (user) => {
    if (!user) {
      setProfile(null);
      return;
    }
    const { data, error: err } = await supabase
      .from("cp_users")
      .select("*")
      .or(`auth_user_id.eq.${user.id},email.eq.${user.email}`)
      .limit(1)
      .maybeSingle();
    if (err) {
      console.warn(err);
      setProfile(null);
      return;
    }
    if (data && !data.auth_user_id) {
      await supabase
        .from("cp_users")
        .update({ auth_user_id: user.id })
        .eq("id", data.id);
    }
    setProfile(data);
  }, []);

  useEffect(() => {
    loadProfile(session?.user ?? null);
  }, [session, loadProfile]);

  const refresh = useCallback(async () => {
    if (!session) return;
    setError("");
    const [assignments, approvals, tasks, laptops, health, audit] =
      await Promise.all([
        supabase.from("cp_assignments").select("*").order("updated_at", { ascending: false }),
        supabase.from("cp_approvals").select("*").order("created_at", { ascending: false }),
        supabase.from("cp_tasks").select("*").order("updated_at", { ascending: false }),
        supabase.from("cp_laptops").select("*").order("updated_at", { ascending: false }),
        supabase.from("cp_health").select("*").order("reported_at", { ascending: false }),
        supabase.from("cp_audit").select("*").order("id", { ascending: false }).limit(40),
      ]);
    const firstErr = [assignments, approvals, tasks, laptops, health, audit].find(
      (r) => r.error,
    )?.error;
    if (firstErr) {
      setError(firstErr.message);
      return;
    }
    setRows({
      assignments: assignments.data ?? [],
      approvals: approvals.data ?? [],
      tasks: tasks.data ?? [],
      laptops: laptops.data ?? [],
      health: health.data ?? [],
      audit: audit.data ?? [],
    });
  }, [session]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!session) return undefined;
    // Subscribe to base tables (views do not emit Realtime events).
    const channel = supabase
      .channel("control-plane-live")
      .on(
        "postgres_changes",
        { event: "*", schema: "control_plane", table: "assignments" },
        () => refresh(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "control_plane", table: "approvals" },
        () => refresh(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "control_plane", table: "tasks" },
        () => refresh(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "control_plane", table: "health" },
        () => refresh(),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [session, refresh]);

  const pendingApprovals = useMemo(
    () => rows.approvals.filter((a) => a.status === "pending"),
    [rows.approvals],
  );

  async function onLogin(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { error: err } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      setBusy(false);
      if (err) {
        setError(
          err.message === "Failed to fetch"
            ? "Failed to fetch — Vite is using placeholder Supabase env. Fix control_plane/admin_dashboard/.env (copy SUPABASE_URL/ANON_KEY from repo root), restart npm run dev, then hard-refresh."
            : err.message,
        );
        return;
      }
    } catch (err) {
      setBusy(false);
      const msg = err instanceof Error ? err.message : "Sign in failed";
      setError(
        msg === "Failed to fetch"
          ? "Failed to fetch — Vite is using placeholder Supabase env. Fix control_plane/admin_dashboard/.env (copy SUPABASE_URL/ANON_KEY from repo root), restart npm run dev, then hard-refresh."
          : msg,
      );
    }
  }

  async function onLogout() {
    await supabase.auth.signOut();
    setProfile(null);
  }

  async function createAssignment(e) {
    e.preventDefault();
    if (!profile?.id) {
      setError("Your Auth user is not linked to a control_plane user yet.");
      return;
    }
    if (!token) {
      setError("Missing session token — sign in again.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await invokeFunction(
        "publish-assignment",
        {
          title: newAssignment.title.trim(),
          description: newAssignment.description.trim(),
          role: newAssignment.role,
          created_by: profile.id,
          actor_handle: profile.agent_handle || profile.primary_role,
        },
        token,
      );
      const key = data?.crew_task?.key;
      setNotice(
        key
          ? `Assignment published to Crew-Sync as ${key}. The ${newAssignment.role} agent can list_tasks / claim_task.`
          : "Assignment published.",
      );
      setNewAssignment({ title: "", description: "", role: "developer" });
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Publish failed");
    } finally {
      setBusy(false);
    }
  }

  async function decide(approvalId, status, { advanceNextStage = false } = {}) {
    if (!token || !profile?.id) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const data = await invokeFunction(
        "decide-approval",
        {
          approval_id: approvalId,
          status,
          actor_handle: profile.agent_handle || profile.primary_role,
          advance_next_stage: Boolean(advanceNextStage),
          reason:
            status === "approved"
              ? advanceNextStage
                ? "approved + next stage by admin"
                : "approved by admin (manual)"
              : status === "held"
                ? "held by admin"
                : "rejected by admin",
        },
        token,
      );
      const nextKey = data?.next_stage?.crew_task?.key;
      const nextRole = data?.next_stage?.role;
      if (status === "approved" && nextKey) {
        setNotice(
          `Approved and sent to ${nextRole}: ${nextKey}. That agent can list_tasks / claim_task.`,
        );
      } else if (status === "approved") {
        setNotice("Approved by admin. Next stage was not sent — use Approve & next stage when ready.");
      } else if (status === "held") {
        setNotice("Held by admin — still waiting on your decision.");
      } else if (data?.pipeline_note) {
        setNotice(data.pipeline_note);
      } else {
        setNotice(`Approval ${status}.`);
      }
      refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (!envConfigured) {
    return (
      <div className="app-shell">
        <div className="brand">
          <div>
            <h1>BMAD Control Plane</h1>
            <p>Admin UI is deployed, but Supabase env was not set at build time.</p>
          </div>
        </div>
        <section className="panel login-panel">
          <p className="error">
            Set Netlify Site environment variables{" "}
            <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, then
            trigger a new deploy (Clear cache and deploy site).
          </p>
          <p className="meta">
            Also add the Netlify URL under Supabase → Authentication → URL configuration.
          </p>
        </section>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="app-shell">
        <div className="brand">
          <div>
            <h1>BMAD Control Plane</h1>
            <p>Supabase-hosted admin for assignments, approvals, tasks, and health.</p>
          </div>
        </div>
        <section className="panel login-panel">
          <form onSubmit={onLogin}>
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            <button type="submit" disabled={busy}>
              Sign in
            </button>
            {error ? <p className="error">{error}</p> : null}
          </form>
        </section>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <header className="brand">
        <div>
          <h1>BMAD Control Plane</h1>
          <p>
            Signed in as {session.user.email}
            {profile ? ` · ${profile.display_name} (${profile.primary_role})` : ""}
          </p>
        </div>
        <div className="row">
          <button type="button" className="secondary" onClick={refresh} disabled={busy}>
            Refresh
          </button>
          <button type="button" className="secondary" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </header>

      <nav className="tabs" aria-label="Sections">
        {TABS.map((name) => (
          <button
            key={name}
            type="button"
            className={tab === name ? "active" : ""}
            onClick={() => setTab(name)}
          >
            {name}
            {name === "approvals" && pendingApprovals.length
              ? ` (${pendingApprovals.length})`
              : ""}
          </button>
        ))}
      </nav>

      <section className="panel">
        <div className="toolbar">
          <strong>{tab}</strong>
          <span className="meta">live via Realtime · Edge Functions for decisions</span>
        </div>
        {error ? <p className="error">{error}</p> : null}
        {notice ? <p className="success">{notice}</p> : null}

        {tab === "assignments" ? (
          <>
            <div className="grid">
              {rows.assignments.map((item) => (
                <article className="card" key={item.id}>
                  <h3>{item.title}</h3>
                  <p>{item.description || "No description"}</p>
                  <div className="row">
                    <span className={badgeClass(item.status)}>{item.status}</span>
                    {item.role ? <span className="badge">{item.role}</span> : null}
                  </div>
                </article>
              ))}
            </div>
            <form className="form-inline" onSubmit={createAssignment}>
              <label>
                Title
                <input
                  value={newAssignment.title}
                  onChange={(e) =>
                    setNewAssignment((s) => ({ ...s, title: e.target.value }))
                  }
                  required
                />
              </label>
              <label>
                Description
                <input
                  value={newAssignment.description}
                  onChange={(e) =>
                    setNewAssignment((s) => ({ ...s, description: e.target.value }))
                  }
                />
              </label>
              <label>
                Role
                <select
                  value={newAssignment.role}
                  onChange={(e) =>
                    setNewAssignment((s) => ({ ...s, role: e.target.value }))
                  }
                >
                  <option value="po">po</option>
                  <option value="ba">ba</option>
                  <option value="developer">developer</option>
                  <option value="tester">tester</option>
                </select>
              </label>
              <button type="submit" disabled={busy}>
                Create assignment
              </button>
            </form>
          </>
        ) : null}

        {tab === "approvals" ? (
          <div className="grid">
            <p className="meta">
              Approvals are manual (PO/admin only). Completing a task only creates a pending gate —
              nothing is auto-approved. Use Approve, or Approve &amp; next stage when you want the next
              BMAD role to get work.
            </p>
            {rows.approvals.map((item) => (
              <article className="card" key={item.id}>
                <h3>Approval {item.id.slice(0, 8)}</h3>
                <p>{item.reason || "No reason"}</p>
                <p className="meta">
                  task {item.task_id ? item.task_id.slice(0, 8) : "—"} · assignment{" "}
                  {item.assignment_id ? item.assignment_id.slice(0, 8) : "—"}
                </p>
                <div className="row">
                  <span className={badgeClass(item.status)}>{item.status}</span>
                  {item.status === "pending" || item.status === "held" ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => decide(item.id, "approved", { advanceNextStage: false })}
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => decide(item.id, "approved", { advanceNextStage: true })}
                      >
                        Approve &amp; next stage
                      </button>
                      {item.status === "pending" ? (
                        <button
                          type="button"
                          className="secondary"
                          disabled={busy}
                          onClick={() => decide(item.id, "held")}
                        >
                          Hold
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="secondary"
                        disabled={busy}
                        onClick={() => decide(item.id, "rejected")}
                      >
                        Reject
                      </button>
                    </>
                  ) : null}
                </div>
              </article>
            ))}
          </div>
        ) : null}

        {tab === "tasks" ? (
          <div className="grid">
            {rows.tasks.map((item) => (
              <article className="card" key={item.id}>
                <h3>
                  <span className="meta">{item.key}</span> · {item.title}
                </h3>
                <p>{item.description || "No description"}</p>
                <div className="row">
                  <span className={badgeClass(item.status)}>{item.status}</span>
                </div>
              </article>
            ))}
          </div>
        ) : null}

        {tab === "laptops" ? (
          <div className="grid">
            {rows.laptops.map((item) => (
              <article className="card" key={item.id}>
                <h3>{item.hostname}</h3>
                <p>{item.label || "No label"}</p>
                <p className="meta">last seen {item.last_seen_at || "—"}</p>
              </article>
            ))}
          </div>
        ) : null}

        {tab === "health" ? (
          <div className="grid">
            {rows.health.map((item) => (
              <article className="card" key={item.id}>
                <h3>
                  {item.subject_type}/{item.subject_id}
                </h3>
                <div className="row">
                  <span className={badgeClass(item.status)}>{item.status}</span>
                  <span className="meta">{item.reported_at}</span>
                </div>
              </article>
            ))}
          </div>
        ) : null}

        {tab === "audit" ? (
          <div className="grid">
            {rows.audit.map((item) => (
              <article className="card" key={item.id}>
                <h3>{item.action}</h3>
                <p className="meta">
                  {item.resource_type} {item.resource_id || ""} · {item.actor_handle || "—"}
                </p>
                <p className="meta">{item.created_at}</p>
              </article>
            ))}
          </div>
        ) : null}
      </section>
    </div>
  );
}
