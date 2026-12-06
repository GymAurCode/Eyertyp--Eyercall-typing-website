import { apiAssetUrl } from "../api/client";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  HelpCircle,
  Lock as LockIcon,
  Minus,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { Link } from "react-router-dom";
import { seasonsApi } from "../api/endpoints";
import { useAuthStore } from "../stores/authStore";
import type {
  TitleRequirement,
  TitleRequirementStatus,
  TitleVisualInfo,
  UserTitlesResponse,
} from "../lib/types";
import { Badge, Button, Card, Modal, Segmented } from "./ui";
import { GlassButton } from "./liquid-glass";
import { TitleBadge, TitleUnlockBurst } from "./title-visuals";

type TitleFilter = "all" | "owned" | "global" | "seasonal" | "mythical";

const REQUIREMENT_STATUS_LABEL: Record<TitleRequirementStatus, string> = {
  completed: "Met",
  in_progress: "In progress",
  pending: "Pending",
  failed: "Not met",
  unverified: "Unverified",
};

function formatTitleDate(value: string): string {
  const day = value.slice(0, 10);
  const parsed = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return day;
  return parsed.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function RequirementIcon({ status }: { status: TitleRequirementStatus }) {
  if (status === "completed") return <Check size={11} aria-hidden="true" />;
  if (status === "failed") return <X size={11} aria-hidden="true" />;
  if (status === "unverified") return <HelpCircle size={11} aria-hidden="true" />;
  if (status === "pending") return <Minus size={11} aria-hidden="true" />;
  return null;
}

function TitleChecklist({
  title,
  compact = false,
}: {
  title: TitleVisualInfo;
  compact?: boolean;
}) {
  const requirements = title.requirements ?? [];
  if (requirements.length === 0) return null;
  const completed =
    title.progress_completed ?? requirements.filter((item) => item.completed).length;
  const total = title.progress_total ?? requirements.length;
  const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;

  return (
    <section
      className={`title-checklist ${compact ? "title-checklist--compact" : ""}`}
      aria-label={`${title.name} requirements`}
    >
      <div className="title-checklist__head">
        <span className="title-checklist__title">Requirements</span>
        <span className="title-checklist__count">
          {completed}/{total} met
        </span>
      </div>
      <div
        className="title-progress"
        role="progressbar"
        aria-label={`${title.name} requirements completed`}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={completed}
      >
        <span style={{ width: `${percent}%` }} />
      </div>
      <ul className="title-checklist__list">
        {requirements.map((requirement: TitleRequirement) => {
          const progressPercent =
            requirement.target && requirement.target > 0
              ? Math.min(
                  100,
                  Math.round(((requirement.progress ?? 0) / requirement.target) * 100),
                )
              : null;
          return (
            <li
              key={requirement.key}
              className="title-requirement"
              data-status={requirement.status}
            >
              <span className="title-requirement__check" aria-hidden="true">
                <RequirementIcon status={requirement.status} />
              </span>
              <span className="title-requirement__body">
                <span className="title-requirement__label">
                  <span className="title-requirement__text">{requirement.label}</span>
                  <span className="title-requirement__state">
                    {REQUIREMENT_STATUS_LABEL[requirement.status] ?? requirement.status}
                  </span>
                </span>
                {!compact && (
                  <>
                    {requirement.target != null &&
                      requirement.progress != null && (
                        <span className="title-requirement__bar" aria-hidden="true">
                          <i style={{ width: `${progressPercent ?? 0}%` }} />
                        </span>
                      )}
                    {requirement.detail && (
                      <span className="title-requirement__detail">
                        {requirement.detail}
                      </span>
                    )}
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
      {!compact && title.next_check_at && (
        <p className="title-checklist__next">
          {title.next_check_label ?? "Next check"}:{" "}
          <strong>{formatTitleDate(title.next_check_at)}</strong>
        </p>
      )}
    </section>
  );
}

function UserTitlePreview({
  username,
  avatarUrl,
  title,
}: {
  username: string;
  avatarUrl: string | null;
  title: TitleVisualInfo | null;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 rounded-[var(--radius)] border border-[var(--glass-border)] bg-[var(--surface)] px-3 py-2">
      {avatarUrl ? (
        <img src={apiAssetUrl(avatarUrl) ?? undefined} alt="" className="h-7 w-7 shrink-0 rounded-full object-cover" />
      ) : (
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft)] text-[10px] font-bold text-[var(--accent)]">
          {username.charAt(0).toUpperCase()}
        </span>
      )}
      <span className="min-w-0 truncate text-sm font-medium text-[var(--text)]">
        {username}
      </span>
      {title && <TitleBadge title={title} size="sm" />}
    </div>
  );
}

export default function TitleStudio() {
  const user = useAuthStore((s) => s.user);
  const [data, setData] = useState<UserTitlesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState<TitleFilter>("all");
  const [preview, setPreview] = useState<TitleVisualInfo | null>(null);
  const [equipping, setEquipping] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const response = await seasonsApi.myTitles();
      setData(response);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load titles");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  // Progress is computed server-side; refresh when the player returns to the
  // tab so a day that just completed shows up without a manual reload.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") void load();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [load]);

  const equipped = useMemo(
    () => data?.catalog.find((title) => title.equipped) ?? null,
    [data],
  );

  const visible = useMemo(() => {
    if (!data) return [];
    return data.catalog.filter((title) => {
      if (filter === "owned") return title.owned;
      if (filter === "global") return title.category === "leaderboard";
      if (filter === "seasonal") return title.category === "seasonal";
      if (filter === "mythical") return title.title_id === "mythical";
      return true;
    });
  }, [data, filter]);

  const equip = async (titleId: string | null) => {
    const previewSnapshot = preview;
    setEquipping(titleId ?? "none");
    setError(null);
    setNotice(null);
    try {
      const response = await seasonsApi.equipTitle(titleId);
      const nextTitle =
        data?.catalog.find((title) => title.title_id === response.equipped_title_id) ??
        (previewSnapshot && previewSnapshot.title_id === response.equipped_title_id
          ? previewSnapshot
          : null);
      const auth = useAuthStore.getState();
      if (auth.user) auth.setUser({ ...auth.user, title: nextTitle });
      setData((current) =>
        current
          ? {
              ...current,
              equipped_title_id: response.equipped_title_id,
              catalog: current.catalog.map((title) => ({
                ...title,
                equipped: Boolean(response.equipped_title_id) && title.title_id === response.equipped_title_id,
              })),
            }
          : current,
      );
      setNotice(titleId ? "Title equipped." : "Title unequipped.");
      setPreview(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not equip title");
    } finally {
      setEquipping(null);
    }
  };

  if (!user) {
    return (
      <Card>
        <div className="flex flex-col items-start gap-3">
          <Badge tone="accent">
            <LockIcon size={12} aria-hidden="true" />
            Sign in required
          </Badge>
          <div>
            <h2 className="card-title">Title Studio</h2>
            <p className="mt-1 max-w-prose text-xs leading-relaxed text-[var(--text-muted)]">
              Sign in to preview your collection, inspect unlock animations, and equip
              a title you own. Previewing grants no title or progress.
            </p>
          </div>
          <Link
            to="/login"
            className="inline-flex items-center gap-2 rounded-[var(--radius)] border border-[var(--glass-border)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-semibold text-[var(--accent)]"
          >
            Sign in to open Title Studio
          </Link>
        </div>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="card-title">Title Studio</h2>
            <p className="mt-1 max-w-prose text-xs leading-relaxed text-[var(--text-muted)]">
              Preview every title design, check the requirements you still need,
              and equip a title you actually own. Every requirement is scored from
              the verified daily rankings on the server; previewing a locked title
              grants nothing, and AI opponents never count toward titles.
            </p>
          </div>
          <Badge tone="accent">
            <ShieldCheck size={12} aria-hidden="true" />
            Server verified
          </Badge>
        </div>

        <div className="mt-4 grid gap-3 rounded-[var(--radius)] border border-[var(--glass-border)] bg-[var(--surface)] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-subtle)]">
              Your name preview
            </div>
            {equipped ? (
              <GlassButton size="sm" variant="ghost" onClick={() => void equip(null)} loading={equipping === "none"}>
                Unequip
              </GlassButton>
            ) : null}
          </div>
          <UserTitlePreview username={user.username} avatarUrl={user.avatar_url} title={equipped} />
        </div>
      </Card>

      {error && <p className="text-xs text-[var(--danger,#f87171)]">{error}</p>}
      {notice && <p className="text-xs text-[var(--correct)]">{notice}</p>}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="card-title">Collection</h2>
          <Segmented
            ariaLabel="Title filter"
            value={filter}
            onChange={(value) => setFilter(value as TitleFilter)}
            options={[
              { value: "all", label: "All" },
              { value: "owned", label: "Owned" },
              { value: "global", label: "Global" },
              { value: "seasonal", label: "Seasonal" },
              { value: "mythical", label: "Mythical" },
            ]}
          />
        </div>

        {loading && <p className="mt-4 text-xs text-[var(--text-muted)]">Loading title catalogue…</p>}
        {!loading && visible.length === 0 && (
          <p className="mt-4 text-xs text-[var(--text-muted)]">No titles in this filter yet.</p>
        )}

        <div className="title-studio-grid mt-4">
          {visible.map((title) => {
            const locked = !title.owned || title.expired;
            return (
              <article
                key={`${title.title_id}:${title.season_id ?? ""}`}
                data-tier={title.tier}
                className={`title-showcase ${locked ? "is-locked" : ""} ${
                  title.equipped ? "is-equipped" : ""
                }`}
                style={{
                  ["--title-color" as string]: title.color ?? "#dcdce2",
                  ["--title-secondary" as string]: title.secondary_color ?? title.color ?? "#dcdce2",
                  ["--title-glow" as string]: title.glow ?? "transparent",
                }}
              >
                <div className="title-showcase__head">
                  <TitleBadge title={title} size="md" />
                  {title.equipped ? (
                    <span className="inline-flex items-center gap-1 text-[10px] uppercase tracking-wider text-[var(--correct)]">
                      <Check size={11} aria-hidden="true" /> Equipped
                    </span>
                  ) : locked ? (
                    <LockIcon size={13} className="text-[var(--text-subtle)]" aria-label="Locked" />
                  ) : (
                    <span className="text-[10px] uppercase tracking-wider text-[var(--text-subtle)]">Owned</span>
                  )}
                </div>
                <p className="title-showcase__desc">{title.description}</p>
                <div className="title-showcase__meta">
                  {title.rarity && <span className="capitalize">{title.rarity}</span>}
                  {title.season_number != null && <span>Season {title.season_number}</span>}
                  {title.next_check_at && (
                    <span>
                      {title.next_check_label ?? "Next check"}{" "}
                      {formatTitleDate(title.next_check_at)}
                    </span>
                  )}
                  {!title.next_check_at && title.expires_at && (
                    <span>Expires {formatTitleDate(title.expires_at)}</span>
                  )}
                  {title.expired && <span className="text-[var(--text-subtle)]">Expired</span>}
                </div>
                <TitleChecklist title={title} compact />
                <div className="title-showcase__actions">
                  <Button variant="secondary" size="sm" onClick={() => setPreview(title)}>
                    <Sparkles size={12} aria-hidden="true" />
                    Preview
                  </Button>
                  <Button
                    variant={title.equipped ? "ghost" : "primary"}
                    size="sm"
                    disabled={locked || title.equipped}
                    loading={equipping === title.title_id}
                    onClick={() => void equip(title.title_id)}
                  >
                    {title.equipped ? "Equipped" : locked ? "Locked" : "Equip"}
                  </Button>
                </div>
              </article>
            );
          })}
        </div>
      </Card>

      <Modal
        open={Boolean(preview)}
        onClose={() => setPreview(null)}
        title={preview ? `${preview.name} preview` : "Title preview"}
        description="Preview mode does not award or equip the title. Nothing is saved."
        size="sm"
        footer={
          <>
            <Button variant="ghost" onClick={() => setPreview(null)}>Close</Button>
            {preview && preview.owned && !preview.expired && !preview.equipped && (
              <Button
                variant="primary"
                loading={equipping === preview.title_id}
                onClick={() => void equip(preview.title_id)}
              >
                Equip title
              </Button>
            )}
          </>
        }
      >
        {preview && (
          <div className="flex flex-col items-center gap-5 py-2">
            <div
              className="title-showcase relative w-full max-w-sm items-center"
              data-tier={preview.tier}
              style={{
                ["--title-color" as string]: preview.color ?? "#dcdce2",
                ["--title-secondary" as string]: preview.secondary_color ?? preview.color ?? "#dcdce2",
                ["--title-glow" as string]: preview.glow ?? "transparent",
              }}
            >
              {preview.tier !== "season_top10" && (
                <TitleUnlockBurst key={preview.title_id} title={preview} />
              )}
              <TitleBadge title={preview} size="md" />
              <div className="text-center">
                <div className="text-sm font-semibold text-[var(--text)]">{preview.name}</div>
                <div className="mt-1 text-xs text-[var(--text-muted)]">{preview.description}</div>
              </div>
            </div>
            <TitleChecklist title={preview} />
            <UserTitlePreview username={user.username} avatarUrl={user.avatar_url} title={preview} />
            <p className="text-center text-[11px] text-[var(--text-subtle)]">
              {preview.owned
                ? preview.expired
                  ? "This title has expired and cannot be equipped. It stays in your history."
                  : "You own this title."
                : preview.requirements?.length
                  ? "Locked. Requirements are tracked automatically from verified daily rankings."
                  : "Locked. Meet the server-side requirement to earn it."}
            </p>
          </div>
        )}
      </Modal>
    </div>
  );
}