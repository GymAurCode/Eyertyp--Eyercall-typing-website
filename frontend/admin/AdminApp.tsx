import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Command,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Moon,
  Search,
  ShieldCheck,
  Sun,
  Users,
  Trophy,
  Timer,
} from "lucide-react";
import ReleaseUpdatesPanel from "./ReleaseUpdatesPanel";

type UserItem = {
  id: string;
  username: string;
  email: string;
  role: string;
  is_active: boolean;
  created_at: string;
  last_seen_at: string | null;
};
type TestResult = {
  id: string;
  mode: string;
  duration_seconds: number | null;
  word_count: number | null;
  raw_wpm: number;
  adjusted_wpm: number;
  accuracy: number;
  consistency: number;
  elapsed_ms: number;
  result_status: string;
  created_at: string;
  completed_at: string;
  is_synthetic: boolean;
  synthetic_batch_id: string | null;
  is_competition: boolean;
  competition_approved_at: string | null;
  competition_approved_by: string | null;
  leaderboard_eligible: boolean | null;
};
type SystemStats = {
  total_users: number;
  active_users_30d: number;
  total_typing_tests: number;
  total_leaderboard_entries: number;
  pending_suspicious: number;
  available_modes: Array<{
    mode: string;
    duration_seconds: number | null;
    word_count: number | null;
  }>;
  seasons: Array<{
    id: string;
    season_number: number;
    status: string;
    start_at: string;
    end_at: string;
  }>;
  recent_activity: Array<{
    result_id: string;
    user_id: string;
    username: string;
    mode: string;
    duration_seconds: number | null;
    word_count: number | null;
    wpm: number;
    result_status: string;
    is_competition: boolean;
    created_at: string;
  }>;
};

type Section = "overview" | "users" | "leaderboard" | "whats-new";
const PAGE_SIZE = 25;
async function request<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) {
    let message = `${response.status} ${response.statusText}`;
    try {
      const body = await response.json();
      if (typeof body.detail === "string") message = body.detail;
    } catch {
      // Keep the HTTP status when an error response is not JSON.
    }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

function requireCurrentAdminApi(value: SystemStats): SystemStats {
  if (
    typeof value.total_users !== "number" ||
    typeof value.active_users_30d !== "number" ||
    typeof value.total_typing_tests !== "number" ||
    !Array.isArray(value.available_modes) ||
    !Array.isArray(value.seasons)
  ) {
    throw new Error("The Railway backend needs the admin API update before this panel can connect.");
  }
  return value;
}

function dateLabel(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.valueOf())
    ? "—"
    : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function modeLabel(result: Pick<TestResult, "mode" | "duration_seconds" | "word_count">): string {
  if (result.mode === "time") return `${result.duration_seconds ?? "?"} Seconds`;
  if (result.mode === "words") return `${result.word_count ?? "?"} Words`;
  return result.mode.charAt(0).toUpperCase() + result.mode.slice(1);
}

export default function AdminApp() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [section, setSection] = useState<Section>("overview");
  const [dark, setDark] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loginError, setLoginError] = useState("");
  const [stats, setStats] = useState<SystemStats | null>(null);

  const clearSession = useCallback(() => {
    setAuthenticated(false);
    setStats(null);
  }, []);

  const loadDashboard = useCallback(async () => {
    const data = requireCurrentAdminApi(await request<SystemStats>("/api/admin/system"));
    setStats(data);
  }, []);

  useEffect(() => {
    loadDashboard()
      .then(() => setAuthenticated(true))
      .catch(() => clearSession())
      .finally(() => setCheckingSession(false));
  }, [loadDashboard, clearSession]);

  const login = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setLoginError("");
    try {
      const response = await fetch("/__admin/session/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        credentials: "same-origin",
      });
      if (!response.ok) {
        let message = `Login failed (${response.status}).`;
        try {
          const body = await response.json();
          if (typeof body.detail === "string") message = body.detail;
        } catch {
          // Keep the HTTP status when the local auth server returns a non-JSON error.
        }
        throw new Error(message);
      }
      setStats(requireCurrentAdminApi(await request<SystemStats>("/api/admin/system")));
      setAuthenticated(true);
    } catch (cause) {
      clearSession();
      setLoginError(
        cause instanceof Error
          ? cause.message
          : "Admin access was not granted.",
      );
    } finally {
      setBusy(false);
    }
  };

  if (checkingSession) {
    return <main className="login-shell"><section className="login-card glass"><p className="muted">Checking local admin session…</p></section></main>;
  }

  if (!authenticated) {
    return (
      <main className="login-shell">
        <div className="login-glow login-glow-a" />
        <div className="login-glow login-glow-b" />
        <section className="login-card glass">
          <div className="brand-lockup">
            <div className="brand-mark"><Command size={19} /></div>
            <span>EYERTYPE <b>ADMIN</b></span>
          </div>
          <div className="login-icon"><ShieldCheck size={25} /></div>
          <p className="eyebrow">PRIVATE CONSOLE · LOCAL ONLY</p>
          <h1>Welcome back.</h1>
          <p className="muted login-copy">
            Sign in with the locally configured administrator account. Credentials stay on this computer; the live API verifies the admin role.
          </p>
          <form onSubmit={login} className="login-form">
            {loginError && <p className="error-banner" role="alert">{loginError}</p>}
            <button className="primary-button wide" disabled={busy}>
              {busy ? "Verifying admin role…" : "Connect as administrator"}
              <ShieldCheck size={16} />
            </button>
          </form>
          <div className="secure-note"><span className="pulse-dot" /> Credentials are stored in the local server environment, never browser JavaScript.</div>
        </section>
        <span className="local-stamp"><span /> 127.0.0.1 · PRIVATE</span>
      </main>
    );
  }

  const signOut = () => {
    void fetch("/__admin/session/logout", {
      method: "POST",
      credentials: "same-origin",
    });
    clearSession();
    setLoginError("");
  };

  return (
    <div className={`admin-app ${dark ? "theme-dark" : "theme-light"}`}>
      <aside className="sidebar glass">
        <div className="brand-lockup sidebar-brand">
          <div className="brand-mark"><Command size={18} /></div>
          <span>EYERTYPE <b>ADMIN</b></span>
        </div>
        <p className="nav-caption">WORKSPACE</p>
        <nav className="side-nav" aria-label="Admin sections">
          <NavButton active={section === "overview"} onClick={() => setSection("overview")} icon={<LayoutDashboard size={17} />}>Overview</NavButton>
          <NavButton active={section === "users"} onClick={() => setSection("users")} icon={<Users size={17} />}>Users</NavButton>
          <NavButton active={section === "leaderboard"} onClick={() => setSection("leaderboard")} icon={<Trophy size={17} />}>Leaderboards</NavButton>
          <NavButton active={section === "whats-new"} onClick={() => setSection("whats-new")} icon={<Megaphone size={17} />}>What's New</NavButton>
        </nav>
        <div className="sidebar-bottom">
          <div className="live-backend"><span className="pulse-dot" /><span><b>Production API</b><small>Railway · connected</small></span></div>
          <button className="nav-button signout" onClick={signOut}><LogOut size={17} /> Sign out</button>
          <span className="sidebar-foot">LOCAL CONSOLE · NOT DEPLOYED</span>
        </div>
      </aside>

      <main className="main-panel">
        <header className="topbar">
          <div className="crumb"><span>Console</span><ChevronRight size={14} /><b>{sectionTitle(section)}</b></div>
          <div className="top-actions">
            <span className="connection-pill"><span /> LIVE BACKEND</span>
            <button className="icon-button" aria-label="Toggle color theme" onClick={() => setDark((value) => !value)}>
              {dark ? <Sun size={17} /> : <Moon size={17} />}
            </button>
            <div className="admin-avatar">A</div>
          </div>
        </header>
        <div className="content-wrap">
          {error && <div className="error-banner" role="alert">{error}<button onClick={() => setError("")}>Dismiss</button></div>}
          {section === "overview" && stats && (
            <Overview stats={stats} setError={setError} onOpenUsers={() => setSection("users")} />
          )}
          {section === "users" && (
            <UsersView setError={setError} />
          )}
          {section === "leaderboard" && (
            <LeaderboardView setError={setError} />
          )}
          {section === "whats-new" && (
            <ReleaseUpdatesPanel setError={setError} />
          )}
        </div>
        <footer className="page-foot">EyerType private admin <span>•</span> Admin API authorization enforced server-side</footer>
      </main>
    </div>
  );
}

function sectionTitle(section: Section): string {
  if (section === "overview") return "Overview";
  if (section === "users") return "User management";
  if (section === "leaderboard") return "Leaderboards";
  return "What's New";
}

function NavButton({
  active,
  onClick,
  icon,
  children,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return <button className={`nav-button ${active ? "active" : ""}`} onClick={onClick}>{icon}{children}</button>;
}

function Overview({
  stats,
  setError,
  onOpenUsers,
}: {
  stats: SystemStats;
  setError: (message: string) => void;
  onOpenUsers: () => void;
}) {
  const [users, setUsers] = useState<UserItem[]>([]);
  useEffect(() => {
    request<{ items: UserItem[] }>("/api/admin/users?q=1umermughal&page_size=5")
      .then((response) => setUsers(response.items))
      .catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Could not load user lookup."));
  }, [setError]);

  return (
    <>
      <div className="page-heading">
        <div><p className="eyebrow">PRODUCTION SNAPSHOT</p><h1>System overview</h1><p className="muted">Live data from the authenticated Railway admin API.</p></div>
        <div className="heading-date"><span className="pulse-dot" /> Read-only dashboard</div>
      </div>
      <div className="metric-grid">
        <MetricCard title="Registered users" value={stats.total_users} icon={<Users size={18} />} tone="violet" detail="All accounts" />
        <MetricCard title="Active users" value={stats.active_users_30d} icon={<Activity size={18} />} tone="mint" detail="Seen in the last 30 days" />
        <MetricCard title="Typing tests" value={stats.total_typing_tests} icon={<Timer size={18} />} tone="blue" detail="Persisted test results" />
        <MetricCard title="Leaderboard entries" value={stats.total_leaderboard_entries} icon={<Trophy size={18} />} tone="amber" detail={`${stats.pending_suspicious} pending reviews`} />
      </div>
      <div className="overview-grid">
        <section className="panel-card glass">
          <div className="panel-heading"><div><p className="eyebrow">ACTIVITY STREAM</p><h2>Recent test activity</h2></div><Activity size={18} className="subtle-icon" /></div>
          {stats.recent_activity.length ? (
            <div className="activity-list">
              {stats.recent_activity.map((item) => (
                <div className="activity-row" key={item.result_id}>
                  <div className="activity-avatar">{item.username.slice(0, 1).toUpperCase()}</div>
                  <div className="activity-main"><b>{item.username}</b><span>{item.mode === "time" ? `${item.duration_seconds}s test` : `${item.word_count ?? ""} ${item.mode} test`}</span></div>
                  <div className="activity-score"><b>{item.wpm.toFixed(1)} <small>WPM</small></b><span>{dateLabel(item.created_at)}</span></div>
                  {item.is_competition && <span className="badge accent">COMPETITION</span>}
                </div>
              ))}
            </div>
          ) : <EmptyState>No test activity returned by the API.</EmptyState>}
        </section>
        <section className="panel-card glass">
          <div className="panel-heading"><div><p className="eyebrow">AVAILABLE CONFIGURATIONS</p><h2>Typing modes</h2></div><span className="count-chip">{stats.available_modes.length}</span></div>
          <div className="mode-chips">
            {stats.available_modes.map((mode) => (
              <span className="mode-chip" key={`${mode.mode}-${mode.duration_seconds}-${mode.word_count}`}>
                <span className="mode-dot" />{mode.mode === "time" ? `${mode.duration_seconds}s` : mode.mode === "words" ? `${mode.word_count} words` : mode.mode}
              </span>
            ))}
          </div>
          <div className="panel-divider" />
          <div className="panel-heading user-focus-head"><div><p className="eyebrow">PRIORITY PROFILE</p><h2>1umermughal</h2></div><button className="text-button" onClick={onOpenUsers}>Open user search <ArrowUpRight size={14} /></button></div>
          {users.map((user) => <button key={user.id} className="focus-user" onClick={onOpenUsers}>
            <div className="user-avatar">1</div><span><b>{user.username}</b><small>{user.email}</small></span><span className={`badge ${user.is_active ? "success" : "warning"}`}>{user.is_active ? "ACTIVE" : "DISABLED"}</span><ArrowUpRight size={15} />
          </button>)}
          {!users.length && <EmptyState>Account not found in the live API response.</EmptyState>}
        </section>
      </div>
    </>
  );
}

function MetricCard({ title, value, icon, tone, detail }: { title: string; value: number; icon: React.ReactNode; tone: string; detail: string }) {
  return <article className={`metric-card glass tone-${tone}`}><div className="metric-top"><span>{title}</span><div className="metric-icon">{icon}</div></div><strong>{value.toLocaleString()}</strong><div className="metric-detail">{detail}</div><div className="metric-spark"><span /><span /><span /><span /><span /><span /><span /><span /><span /></div></article>;
}

function UsersView({ setError }: { setError: (message: string) => void }) {
  const [query, setQuery] = useState("1umermughal");
  const [submittedQuery, setSubmittedQuery] = useState("1umermughal");
  const [users, setUsers] = useState<UserItem[]>([]);
  const [userPage, setUserPage] = useState(1);
  const [userTotal, setUserTotal] = useState(0);
  const [selected, setSelected] = useState<UserItem | null>(null);
  const [profile, setProfile] = useState<Record<string, unknown> | null>(null);
  const [results, setResults] = useState<TestResult[]>([]);
  const [category, setCategory] = useState<"all" | "standard" | "competition">("all");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [focusedResult, setFocusedResult] = useState<Record<string, unknown> | null>(null);
  const [working, setWorking] = useState(false);
  const [attemptMode, setAttemptMode] = useState<"time" | "words" | "quote" | "custom">("time");
  const [customConfigType, setCustomConfigType] = useState<"time" | "words">("time");
  const [attemptDuration, setAttemptDuration] = useState(30);
  const [attemptWordCount, setAttemptWordCount] = useState(10);
  const [targetWpm, setTargetWpm] = useState(90);
  const [targetAccuracy, setTargetAccuracy] = useState(95);

  const loadUsers = useCallback(async () => {
    try {
      const response = await request<{ items: UserItem[]; total: number }>(
        `/api/admin/users?q=${encodeURIComponent(submittedQuery)}&page=${userPage}&page_size=${PAGE_SIZE}`,
      );
      setUsers(response.items);
      setUserTotal(response.total);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not search users.");
    }
  }, [submittedQuery, userPage, setError]);

  const loadProfile = useCallback(async (user: UserItem) => {
    setSelected(user);
    setPage(1);
    setFocusedResult(null);
    try {
      const [detail, pageData] = await Promise.all([
        request<Record<string, unknown>>(`/api/admin/users/${user.id}`),
        request<{ total: number; items: TestResult[] }>(`/api/admin/users/${user.id}/results?category=${category}&page=1&page_size=${PAGE_SIZE}`),
      ]);
      setProfile(detail);
      setResults(pageData.items);
      setTotal(pageData.total);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load user profile.");
    }
  }, [category, setError]);

  const loadResults = useCallback(async (user: UserItem, nextPage = page) => {
    try {
      const response = await request<{ total: number; items: TestResult[] }>(
        `/api/admin/users/${user.id}/results?category=${category}&page=${nextPage}&page_size=${PAGE_SIZE}`,
      );
      setResults(response.items);
      setTotal(response.total);
      setPage(nextPage);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load test history.");
    }
  }, [category, page, setError]);

  useEffect(() => { void loadUsers(); }, [loadUsers]);
  useEffect(() => {
    if (selected) void loadResults(selected, 1);
  // Reload page 1 when the user changes result category.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  const selectUser = (user: UserItem) => { void loadProfile(user); };
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const statsRecord = (profile?.stats ?? null) as Record<string, unknown> | null;
  const personalBests = (profile?.personal_bests ?? []) as Array<Record<string, unknown>>;
  const achievements = (profile?.achievements ?? []) as Array<Record<string, unknown>>;
  const positions = (profile?.leaderboard_positions ?? []) as Array<Record<string, unknown>>;

  const recalculate = async () => {
    const confirmation = "Rebuild cached stats and personal bests for this account? Approved competition entries count as verified results.";
    if (!selected || !window.confirm(confirmation)) return;
    const reason = window.prompt("Enter an audit reason (at least 8 characters):");
    if (!reason || reason.trim().length < 8) return;
    setWorking(true);
    try {
      await request(`/api/admin/users/${selected.id}/recalculate`, {
        method: "POST",
        body: JSON.stringify({ confirm: true, reason }),
      });
      await loadProfile(selected);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not recalculate user statistics.");
    } finally {
      setWorking(false);
    }
  };

  const inspectResult = async (result: TestResult) => {
    try {
      const data = await request<Record<string, unknown>>(`/api/admin/results/${result.id}`);
      setFocusedResult(data);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not inspect result.");
    }
  };

  const correctResult = async (result: TestResult) => {
    if (result.result_status !== "valid") {
      setError("Only valid test results can be corrected.");
      return;
    }
    if (!window.confirm("Correct this result's stored score? The original values will be retained in the audit log.")) return;
    const wpmInput = window.prompt("Adjusted WPM (leave blank to keep unchanged):", result.adjusted_wpm.toString());
    if (wpmInput === null) return;
    const accuracyInput = window.prompt("Accuracy (leave blank to keep unchanged):", result.accuracy.toString());
    if (accuracyInput === null) return;
    const values: { adjusted_wpm?: number; accuracy?: number } = {};
    if (wpmInput.trim()) {
      const value = Number(wpmInput);
      if (!Number.isFinite(value) || value < 0 || value > 250) {
        setError("Adjusted WPM must be between 0 and 250.");
        return;
      }
      values.adjusted_wpm = value;
    }
    if (accuracyInput.trim()) {
      const value = Number(accuracyInput);
      if (!Number.isFinite(value) || value < 0 || value > 100) {
        setError("Accuracy must be between 0 and 100.");
        return;
      }
      values.accuracy = value;
    }
    if (Object.keys(values).length === 0) {
      setError("Enter at least one corrected value.");
      return;
    }
    const reason = window.prompt("Enter an audit reason (at least 8 characters):");
    if (!reason || reason.trim().length < 8) return;
    if (!window.confirm("Apply the validated correction and recalculate standard statistics?")) return;
    try {
      await request(`/api/admin/results/${result.id}`, {
        method: "PATCH",
        body: JSON.stringify({ ...values, confirm: true, reason }),
      });
      if (selected) await loadProfile(selected);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not correct result.");
    }
  };

  const changeEligibility = async (result: TestResult) => {
    if (!result.leaderboard_eligible && result.leaderboard_eligible !== false) return;
    const next = !result.leaderboard_eligible;
    if (!window.confirm(`${next ? "Include" : "Exclude"} this result from the public leaderboard? This does not change its WPM or other source values.`)) return;
    const reason = window.prompt("Enter an audit reason (at least 8 characters):");
    if (!reason || reason.trim().length < 8) return;
    try {
      await request(`/api/admin/results/${result.id}/eligibility`, {
        method: "PATCH",
        body: JSON.stringify({ eligible: next, confirm: true, reason }),
      });
      await loadResults(selected!, page);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update leaderboard eligibility.");
    }
  };

  const changeCompetitionApproval = async (result: TestResult, approved: boolean) => {
    const action = approved ? "approve and include" : "revoke approval and exclude";
    if (!window.confirm(`Confirm ${action} this competition result in the existing public rankings?`)) return;
    const reason = window.prompt("Enter an audit reason (at least 8 characters):");
    if (!reason || reason.trim().length < 8) return;
    if (!selected) return;
    try {
      await request(`/api/admin/results/${result.id}/competition-approval`, {
        method: "PATCH",
        body: JSON.stringify({ approved, confirm: true, reason }),
      });
      await loadProfile(selected);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update competition approval.");
    }
  };

  const createCompetitionAttempt = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!selected) return;
    const timed = attemptMode === "time" || (attemptMode === "custom" && customConfigType === "time");
    const configLabel = attemptMode === "quote"
      ? "quote"
      : timed
        ? `${attemptDuration}-second`
        : `${attemptWordCount}-word`;
    if (!window.confirm(`Generate a ${configLabel} competition attempt for @${selected.username} at ${targetWpm} target WPM and ${targetAccuracy}% target accuracy? It will be verified immediately: it counts in statistics and personal bests and appears on the public leaderboards.`)) return;
    const reason = window.prompt("Enter an audit reason (at least 8 characters):");
    if (!reason || reason.trim().length < 8) return;
    setWorking(true);
    try {
      await request(`/api/admin/users/${selected.id}/competition-results`, {
        method: "POST",
        body: JSON.stringify({
          confirm: true,
          mode: attemptMode,
          duration_seconds: timed ? attemptDuration : null,
          word_count: (attemptMode === "words" || (attemptMode === "custom" && customConfigType === "words"))
            ? attemptWordCount
            : null,
          target_wpm: targetWpm,
          target_accuracy: targetAccuracy,
          reason,
        }),
      });
      await loadProfile(selected);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create competition attempt.");
    } finally {
      setWorking(false);
    }
  };

  const removeResult = async (result: TestResult) => {
    if (!window.confirm(`Permanently remove this result (${result.adjusted_wpm.toFixed(1)} WPM)? The action is audited and cannot be undone from this panel.`)) return;
    const reason = window.prompt("Enter an audit reason (at least 8 characters):");
    if (!reason || reason.trim().length < 8) return;
    if (!window.confirm("Confirm permanent removal of this exact result?")) return;
    try {
      await request(`/api/admin/results/${result.id}`, {
        method: "DELETE",
        body: JSON.stringify({ confirm: true, reason }),
      });
      setFocusedResult(null);
      if (selected) await loadProfile(selected);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not remove result.");
    }
  };

  return (
    <>
      <div className="page-heading"><div><p className="eyebrow">ACCOUNT DIRECTORY</p><h1>User management</h1><p className="muted">Search all accounts, inspect profiles, achievements and complete test history.</p></div></div>
      <div className="users-layout">
        <section className="panel-card glass user-directory">
          <div className="panel-heading"><div><p className="eyebrow">REGISTERED ACCOUNTS</p><h2>Search users</h2></div><span className="count-chip">{users.length}</span></div>
          <form className="search-bar" onSubmit={(event) => { event.preventDefault(); setUserPage(1); setSubmittedQuery(query); }}>
            <Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Username or email" /><button aria-label="Search users"><ChevronRight size={17} /></button>
          </form>
          <div className="directory-list">
            {users.map((user) => (
              <button key={user.id} className={`directory-user ${selected?.id === user.id ? "selected" : ""}`} onClick={() => selectUser(user)}>
                <div className="user-avatar">{user.username.slice(0, 1).toUpperCase()}</div>
                <span className="directory-name"><b>{user.username}</b><small>{user.email}</small></span>
                <span className={`status-dot ${user.is_active ? "on" : ""}`} />
              </button>
            ))}
            {!users.length && <EmptyState>No matching accounts.</EmptyState>}
          </div>
          <div className="table-footer directory-footer"><span>{userTotal} accounts</span><div><button className="pager-button" disabled={userPage <= 1} onClick={() => setUserPage((value) => value - 1)}><ChevronLeft size={15} /></button><span>{userPage} / {Math.max(1, Math.ceil(userTotal / PAGE_SIZE))}</span><button className="pager-button" disabled={userPage >= Math.ceil(userTotal / PAGE_SIZE)} onClick={() => setUserPage((value) => value + 1)}><ChevronRight size={15} /></button></div></div>
        </section>
        <section className="profile-workspace">
          {!selected ? <div className="panel-card glass empty-profile"><Users size={28} /><h2>Select an account</h2><p>Search the entire production user directory.</p></div> : (
            <>
              <div className="panel-card glass profile-hero">
                <div className="profile-avatar">{selected.username.slice(0, 1).toUpperCase()}</div>
                <div className="profile-identity"><p className="eyebrow">USER PROFILE · {selected.role.toUpperCase()}</p><h2>{selected.username}</h2><span>{selected.email}</span><small>ID: {selected.id}</small></div>
                <div className={`badge ${selected.is_active ? "success" : "warning"}`}>{selected.is_active ? "ACTIVE" : "DISABLED"}</div>
                <button className="secondary-button" disabled={working} onClick={() => void recalculate()}>{working ? "Working…" : "Recalculate stats"}</button>
              </div>
              <div className="profile-stat-grid">
                <MiniStat label="Total tests" value={String(statsRecord?.total_tests ?? 0)} />
                <MiniStat label="Highest WPM" value={Number(statsRecord?.best_wpm ?? 0).toFixed(1)} />
                <MiniStat label="Average accuracy" value={`${Number(statsRecord?.avg_accuracy ?? 0).toFixed(1)}%`} />
                <MiniStat label="Registered" value={dateLabel(selected.created_at)} />
              </div>
              <div className="panel-card glass profile-detail-card">
                <div className="panel-heading"><div><p className="eyebrow">PERSONAL BESTS & TITLES</p><h2>Profile statistics</h2></div></div>
                <div className="pb-list">
                  {personalBests.map((best, index) => <div className="pb-row" key={`${best.mode}-${best.duration_seconds}-${best.word_count}-${index}`}><span>{modeLabel(best as unknown as Pick<TestResult, "mode" | "duration_seconds" | "word_count">)}</span><b>{Number(best.wpm).toFixed(1)} <small>WPM</small></b><span>{Number(best.accuracy).toFixed(1)}% accuracy</span></div>)}
                  {!personalBests.length && <EmptyState>No personal bests recorded.</EmptyState>}
                </div>
                <div className="panel-divider" />
                <div className="cache-note">
                  <span className="eyebrow">STANDARD STATS CACHE</span>
                  <span>{String((profile?.verified_stats_cache as Record<string, unknown> | undefined)?.total_tests ?? 0)} tests · {Number((profile?.verified_stats_cache as Record<string, unknown> | undefined)?.best_wpm ?? 0).toFixed(1)} WPM best</span>
                  <small>Approved competition entries count in this cache and personal bests. Recalculate rebuilds both from verified results.</small>
                </div>
                <div className="panel-divider" />
                <div className="profile-extras">
                  <div><span className="eyebrow">ACHIEVEMENTS</span><div className="achievement-list">{achievements.length ? achievements.map((item) => <span className="achievement-chip" key={String(item.key)}><Check size={12} />{String(item.name)}</span>) : <span className="muted">No achievements.</span>}</div></div>
                  <div><span className="eyebrow">EQUIPPED TITLE</span><p className="equipped-title">{String((profile?.equipped_title as Record<string, unknown> | undefined)?.name ?? "No title equipped")}</p></div>
                </div>
                <div className="panel-divider" />
                <div className="panel-heading"><div><p className="eyebrow">RANKING DETAILS</p><h2>Leaderboard positions</h2></div></div>
                <div className="position-list">
                  {positions.map((position, index) => <div className="position-row" key={`${position.mode}-${position.duration_seconds}-${position.word_count}-${position.season_id ?? "all"}-${index}`}>
                    <span>{modeLabel(position as unknown as Pick<TestResult, "mode" | "duration_seconds" | "word_count">)}</span>
                    {position.is_competition === true && <span className="badge accent">Competition</span>}
                    <b>#{String(position.rank)} <small>of {String(position.total_players)}</small></b>
                    <span>{position.season_id ? `Season ${String(position.season_id).slice(0, 8)}` : "All time"}</span>
                  </div>)}
                  {!positions.length && <EmptyState>No eligible leaderboard entries.</EmptyState>}
                </div>
              </div>
              <div className="panel-card glass history-card">
                <div className="panel-heading history-heading"><div><p className="eyebrow">COMPLETE TEST HISTORY</p><h2>Test records <span className="count-chip">{total}</span></h2></div>
                  <div className="segmented">
                    {(["all", "standard", "competition"] as const).map((value) => <button key={value} className={category === value ? "selected" : ""} onClick={() => setCategory(value)}>{value === "all" ? "All" : value === "standard" ? "Standard" : "Competition"}</button>)}
                  </div>
                </div>
                <form className="competition-attempt-form" onSubmit={(event) => void createCompetitionAttempt(event)}>
                  <div><p className="eyebrow">ADMIN-GENERATED RESULT</p><h3>Create competition attempt</h3><p className="muted">Uses the server replay scorer and is verified immediately, so it counts in statistics and public rankings.</p></div>
                  <div className="attempt-controls">
                    <label>Mode<select value={attemptMode} onChange={(event) => setAttemptMode(event.target.value as "time" | "words" | "quote" | "custom")}><option value="time">Time</option><option value="words">Words</option><option value="quote">Quote</option><option value="custom">Custom</option></select></label>
                    {attemptMode === "custom" && <label>Custom configuration<select value={customConfigType} onChange={(event) => setCustomConfigType(event.target.value as "time" | "words")}><option value="time">Duration</option><option value="words">Word count</option></select></label>}
                    {(attemptMode === "time" || (attemptMode === "custom" && customConfigType === "time"))
                      ? <label>Duration<select value={attemptDuration} onChange={(event) => setAttemptDuration(Number(event.target.value))}>{[15, 30, 60, 120, 300].map((value) => <option key={value} value={value}>{value} seconds</option>)}</select></label>
                      : (attemptMode === "words" || (attemptMode === "custom" && customConfigType === "words"))
                        ? <label>Word count<select value={attemptWordCount} onChange={(event) => setAttemptWordCount(Number(event.target.value))}>{[10, 25, 50, 100].map((value) => <option key={value} value={value}>{value} words</option>)}</select></label>
                        : null}
                    <label>Target WPM<input type="number" min="1" max="250" step="0.1" value={targetWpm} onChange={(event) => setTargetWpm(Number(event.target.value))} required /></label>
                    <label>Target accuracy<input type="number" min="50" max="100" step="0.1" value={targetAccuracy} onChange={(event) => setTargetAccuracy(Number(event.target.value))} required /></label>
                    <button className="primary-button" type="submit" disabled={working}>{working ? "Creating…" : "Create attempt"}</button>
                  </div>
                </form>
                <div className="history-table-wrap"><table className="data-table"><thead><tr><th>Mode</th><th>WPM</th><th>Accuracy</th><th>Duration</th><th>Test date</th><th>Category</th><th>Actions</th></tr></thead>
                  <tbody>{results.map((result) => <tr key={result.id}>
                    <td><b>{modeLabel(result)}</b><small className="id-line">{result.id.slice(0, 8)}</small></td>
                    <td className="score-cell">{result.adjusted_wpm.toFixed(1)}</td>
                    <td>{result.accuracy.toFixed(1)}%</td>
                    <td>{(result.elapsed_ms / 1000).toFixed(0)}s</td>
                    <td>{dateLabel(result.created_at)}</td>
                    <td><span className={`badge ${result.is_competition ? "accent" : "verified"}`}>{result.is_competition ? "COMPETITION" : "STANDARD"}</span>{result.is_competition && <small className="batch-id">{result.competition_approved_at ? "Approved" : "Awaiting approval"}</small>}</td>
                    <td><div className="row-actions"><button title="Inspect result" onClick={() => void inspectResult(result)}>Inspect</button><button title="Correct validated score" onClick={() => void correctResult(result)}>Correct</button>{result.is_competition && <button title={result.competition_approved_at ? "Revoke competition approval" : "Approve and include in public rankings"} onClick={() => void changeCompetitionApproval(result, !result.competition_approved_at)}>{result.competition_approved_at ? "Revoke" : "Approve"}</button>}{result.leaderboard_eligible !== null && (!result.is_competition || result.competition_approved_at) && <button title="Change public leaderboard eligibility" onClick={() => void changeEligibility(result)}>{result.leaderboard_eligible ? "Exclude" : "Include"}</button>}<button className="danger-text" title="Remove result" onClick={() => void removeResult(result)}>Remove</button></div></td>
                  </tr>)}</tbody></table>
                  {!results.length && <EmptyState>No results in this category.</EmptyState>}
                </div>
                <div className="table-footer"><span>Showing {total ? (page - 1) * PAGE_SIZE + 1 : 0}–{Math.min(page * PAGE_SIZE, total)} of {total}</span><div><button className="pager-button" disabled={page <= 1} onClick={() => void loadResults(selected, page - 1)}><ChevronLeft size={15} /></button><span>{page} / {pageCount}</span><button className="pager-button" disabled={page >= pageCount} onClick={() => void loadResults(selected, page + 1)}><ChevronRight size={15} /></button></div></div>
              </div>
              {focusedResult && <ResultInspector data={focusedResult} onClose={() => setFocusedResult(null)} />}
            </>
          )}
        </section>
      </div>
    </>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return <div className="mini-stat glass"><span>{label}</span><b>{value}</b></div>;
}

function ResultInspector({ data, onClose }: { data: Record<string, unknown>; onClose: () => void }) {
  const result = data.result as Record<string, unknown>;
  const session = data.session as Record<string, unknown> | null;
  const leaderboard = data.leaderboard as Record<string, unknown> | null;
  return <div className="inspector-card glass">
    <div className="panel-heading"><div><p className="eyebrow">RECORD INSPECTOR</p><h2>{String(result.id)}</h2></div><button className="icon-button" onClick={onClose}>×</button></div>
    <div className="inspector-grid"><span>WPM <b>{Number(result.adjusted_wpm).toFixed(1)}</b></span><span>Raw WPM <b>{Number(result.raw_wpm).toFixed(1)}</b></span><span>Accuracy <b>{Number(result.accuracy).toFixed(1)}%</b></span><span>Test status <b>{String(result.result_status)}</b></span><span>Session state <b>{String(session?.status ?? "missing")}</b></span><span>Leaderboard <b>{leaderboard ? (leaderboard.eligible ? "Eligible" : "Excluded") : "No entry"}</b></span></div>
    <p className="muted">Inspection is read-only. Eligible record corrections and removals require a separate confirmation and audit reason.</p>
  </div>;
}

function LeaderboardView({ setError }: { setError: (message: string) => void }) {
  const [mode, setMode] = useState("overall");
  const [duration, setDuration] = useState("30");
  const [words, setWords] = useState("10");
  const [period, setPeriod] = useState("all_time");
  const [username, setUsername] = useState("");
  const [seasonId, setSeasonId] = useState("");
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [availableModes, setAvailableModes] = useState<SystemStats["available_modes"]>([]);
  const [seasons, setSeasons] = useState<SystemStats["seasons"]>([]);

  const query = useMemo(() => {
    const params = new URLSearchParams({ mode, period, page: String(page), page_size: String(PAGE_SIZE) });
    if (mode === "time") params.set("duration_seconds", duration);
    if (mode === "words") params.set("word_count", words);
    if (username.trim()) params.set("username", username.trim());
    if (seasonId.trim()) params.set("season_id", seasonId.trim());
    return params.toString();
  }, [mode, period, page, duration, words, username, seasonId]);

  const load = useCallback(async () => {
    try {
      const [board, system] = await Promise.all([
        request<{ total: number; items: Array<Record<string, unknown>> }>(`/api/admin/leaderboard?${query}`),
        request<SystemStats>("/api/admin/system"),
      ]);
      setRows(board.items);
      setTotal(board.total);
      setAvailableModes(system.available_modes);
      setSeasons(system.seasons);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load leaderboard.");
    }
  }, [query, setError]);
  useEffect(() => { void load(); }, [load]);

  const modeConfigs = availableModes.filter((item) => item.mode === mode);
  const durations = [...new Set(modeConfigs.map((item) => item.duration_seconds).filter((value): value is number => value !== null))].sort((a, b) => a - b);
  const wordCounts = [...new Set(modeConfigs.map((item) => item.word_count).filter((value): value is number => value !== null))].sort((a, b) => a - b);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  return <>
    <div className="page-heading"><div><p className="eyebrow">RANKING MANAGEMENT</p><h1>Leaderboards</h1><p className="muted">Ranks are computed by the same ranking services used by the public API.</p></div></div>
    <section className="panel-card glass board-card">
      <div className="board-controls">
        <label>Mode<select value={mode} onChange={(event) => { setMode(event.target.value); setPage(1); }}>
          <option value="overall">Global / overall</option><option value="time">Time mode</option><option value="words">Words mode</option><option value="quote">Quote mode</option><option value="custom">Custom mode</option>
        </select></label>
        {mode === "time" && <label>Duration<select value={duration} onChange={(event) => { setDuration(event.target.value); setPage(1); }}>{durations.map((value) => <option key={value} value={value}>{value} seconds</option>)}</select></label>}
        {mode === "words" && <label>Word count<select value={words} onChange={(event) => { setWords(event.target.value); setPage(1); }}>{wordCounts.map((value) => <option key={value} value={value}>{value} words</option>)}</select></label>}
        {mode === "custom" && <>
          <label>Duration<input type="number" min="1" max="600" value={duration} onChange={(event) => { setDuration(event.target.value); setPage(1); }} /></label>
          <label>Word count<input type="number" min="1" max="500" value={words} onChange={(event) => { setWords(event.target.value); setPage(1); }} /></label>
        </>}
        <label>Season<select value={seasonId} onChange={(event) => { setSeasonId(event.target.value); setPage(1); }}><option value="">All seasons</option>{seasons.map((season) => <option key={season.id} value={season.id}>S{season.season_number} · {season.status}</option>)}</select></label>
        <label>Period<select value={period} onChange={(event) => { setPeriod(event.target.value); setPage(1); }}><option value="all_time">All time</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
        <label>Search user<div className="inline-search"><Search size={14} /><input value={username} onChange={(event) => { setUsername(event.target.value); setPage(1); }} placeholder="Username" /></div></label>
      </div>
      <div className="board-category-row"><span className="badge accent">EXISTING PUBLIC RANKINGS</span></div>
      <div className="history-table-wrap"><table className="data-table"><thead><tr><th>Rank</th><th>Player</th><th>Mode</th><th>WPM</th><th>Accuracy</th><th>Date</th><th>Category</th></tr></thead><tbody>
        {rows.map((row) => <tr key={String(row.entry_id)}><td><span className={`rank rank-${row.rank}`}>#{String(row.rank).padStart(2, "0")}</span></td><td><button className="player-link" onClick={() => { setUsername(String(row.username)); }}>{String(row.username)}</button><small className="id-line">{String(row.user_id ?? "bot participant")}</small></td><td>{modeLabel(row as unknown as Pick<TestResult, "mode" | "duration_seconds" | "word_count">)}</td><td className="score-cell">{Number(row.wpm).toFixed(1)}</td><td>{Number(row.accuracy).toFixed(1)}%</td><td>{dateLabel(String(row.result_date))}</td><td>{row.is_competition === true ? <span className="badge accent">COMPETITION</span> : <span className="badge verified">STANDARD</span>}</td></tr>)}
      </tbody></table>{!rows.length && <EmptyState>No leaderboard entries match these filters.</EmptyState>}</div>
      <div className="table-footer"><span>{total} ranked participants</span><div><button className="pager-button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}><ChevronLeft size={15} /></button><span>{page} / {pages}</span><button className="pager-button" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}><ChevronRight size={15} /></button></div></div>
    </section>
  </>;
}

function EmptyState({ children }: { children: React.ReactNode }) {
  return <div className="empty-state">{children}</div>;
}
