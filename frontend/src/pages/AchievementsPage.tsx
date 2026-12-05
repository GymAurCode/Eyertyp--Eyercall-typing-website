import { useEffect, useMemo, useState } from "react";
import { Award, Lock as LockIcon } from "lucide-react";
import { achievementsApi } from "../api/endpoints";
import type { AchievementListResponse } from "../lib/types";
import { useAuthStore } from "../stores/authStore";
import { iconByName } from "../lib/icons";
import {
  Badge,
  Card,
  EmptyState,
  ErrorNotice,
  LoadingGrid,
  PageHeader,
  PageShell,
  RequireAuth,
} from "../components/ui";

/**
 * The six product categories. Achievement rows keep their fine-grained
 * category in the database; the page folds related ones together so a
 * leaderboard placement and a title reward sit under one readable heading.
 */
const CATEGORY_GROUPS: Array<{ key: string; label: string; categories: string[] }> = [
  { key: "milestones", label: "Typing Milestones", categories: ["general", "milestones"] },
  { key: "speed", label: "Speed", categories: ["speed"] },
  { key: "accuracy", label: "Accuracy", categories: ["accuracy"] },
  {
    key: "titles",
    label: "Leaderboard Titles",
    categories: ["leaderboard", "titles"],
  },
  { key: "seasonal", label: "Seasonal Rewards", categories: ["seasonal"] },
  {
    key: "special",
    label: "Special Achievements",
    categories: ["special", "personal", "consistency", "volume", "streak", "other"],
  },
];

interface CategoryGroup {
  key: string;
  label: string;
  items: AchievementListResponse["items"];
  unlocked: number;
}

function groupByCategory(
  items: AchievementListResponse["items"],
): CategoryGroup[] {
  const known = new Set(CATEGORY_GROUPS.flatMap((group) => group.categories));
  const groups = CATEGORY_GROUPS.map((group) => ({
    ...group,
    items: items.filter((item) =>
      group.categories.includes(item.achievement.category || "other"),
    ),
  })).filter((group) => group.items.length > 0);

  const unknown = items.filter(
    (item) => !known.has(item.achievement.category || "other"),
  );
  if (unknown.length > 0) {
    groups.push({
      key: "other",
      label: "Special Achievements",
      categories: ["other"],
      items: unknown,
    });
  }

  return groups.map((group) => ({
    key: group.key,
    label: group.label,
    items: group.items,
    unlocked: group.items.filter((item) => item.unlocked_at).length,
  }));
}

export default function AchievementsPage() {
  const user = useAuthStore((s) => s.user);
  const [data, setData] = useState<AchievementListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!user) return;

    let cancelled = false;
    setLoading(true);
    setError(null);

    achievementsApi
      .mine()
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "Failed to load");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [user, reloadToken]);

  const groups = useMemo(
    () => (data ? groupByCategory(data.items) : []),
    [data],
  );

  const unlockedCount = data?.items.filter((i) => i.unlocked_at).length ?? 0;
  const percent =
    data && data.total > 0
      ? Math.round((unlockedCount / data.total) * 100)
      : 0;

  return (
    <RequireAuth isAuthenticated={Boolean(user)} what="your achievements">
      <PageShell>
        <PageHeader
          icon={<Award size={22} />}
          title="Achievements"
          subtitle={
            data
              ? `${unlockedCount} of ${data.total} unlocked`
              : "Track your progress across every milestone."
          }
          actions={
            data && (
              <Badge tone={percent === 100 ? "success" : "accent"}>
                {percent}%
              </Badge>
            )
          }
        />

        {/* ── Overall progress ── */}
        {data && data.total > 0 && (
          <Card padding="sm" className="mb-6">
            <div
              className="mb-2 flex items-center justify-between text-xs text-[var(--text-muted)]"
              role="progressbar"
              aria-valuenow={percent}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label="Achievements unlocked"
            >
              <span>Overall progress</span>
              <span className="tabular">
                {unlockedCount} / {data.total}
              </span>
            </div>
            {/*
              The bar itself carries no role.

              The label-and-count row above it already is the `progressbar`, and
              adding a second one with the same accessible name gives a screen
              reader two identical progress bars to announce and no way to tell
              them apart. The visual track here is presentational.
            */}
            <div className="ach-progress-track">
              <div className="ach-progress-fill" style={{ width: `${percent}%` }} />
            </div>
          </Card>
        )}

        {error && (
          <ErrorNotice
            message={error}
            onRetry={() => setReloadToken((t) => t + 1)}
          />
        )}

        {loading && <LoadingGrid count={9} height={150} />}

        {!loading && !error && data && data.items.length === 0 && (
          <Card>
            <EmptyState
              icon={<Award size={20} aria-hidden="true" />}
              title="No achievements yet"
              body="Complete tests to start unlocking milestones."
            />
          </Card>
        )}

        {!loading &&
          !error &&
          data &&
          data.items.length > 0 &&
          groups.map((group) => (
            <section key={group.key} className="mb-8 last:mb-0">
              <div className="mb-3 flex items-center justify-between gap-4">
                <h2 className="divider-label flex-1">{group.label}</h2>
                <span className="text-xs tabular text-[var(--text-subtle)]">
                  {group.unlocked} / {group.items.length}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-4">
                {group.items.map((item) => (
                  <AchievementCard key={item.achievement.id} item={item} />
                ))}
              </div>
            </section>
          ))}
      </PageShell>
    </RequireAuth>
  );
}

/**
 * One achievement.
 *
 * The unlocked/locked distinction is carried by the *icon chip and the label*, not
 * by the card.
 *
 * This used to fill the whole card with `--accent-soft` and give it an accent
 * border, which meant a grid of forty achievements was a grid of coloured boxes
 * and the unlocked ones shouted from across the room. A user scanning this page is
 * looking for the two or three they have not got yet, and that is the opposite
 * problem.
 *
 * So: every card is the same neutral glass. Unlocking fills a 40px icon chip and
 * sets the title to full-contrast. The earned state is legible without the card
 * itself becoming a status light.
 */
function AchievementCard({
  item,
}: {
  item: AchievementListResponse["items"][number];
}) {
  const { achievement, unlocked_at: unlockedAt, progress, progress_target: target } = item;
  const unlocked = Boolean(unlockedAt);
  const percent =
    progress != null && target
      ? Math.max(0, Math.min(100, Math.round((progress / target) * 100)))
      : null;
  const progressLabel =
    progress != null && target != null
      ? target >= 1000
        ? `${Math.round(progress).toLocaleString()} / ${Math.round(target).toLocaleString()}`
        : `${Math.round(progress * 10) / 10} / ${Math.round(target * 10) / 10}`
      : null;

  return (
    <div
      className="card ach-card ach-card--compact"
      data-unlocked={unlocked}
      data-category={achievement.category}
    >
      <div className="flex items-start gap-2.5">
        <span className="ach-icon" aria-hidden="true">
          {unlocked ? iconByName(achievement.icon, 16) : <LockIcon size={13} />}
        </span>

        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-1.5">
            <h3 className="ach-name text-xs">{achievement.name}</h3>
            {unlocked && <Badge tone="success">Unlocked</Badge>}
          </div>

          <p className="mt-0.5 text-[11px] leading-snug text-[var(--text-subtle)]">
            {achievement.description}
          </p>

          {!unlocked && percent != null && percent > 0 && (
            <div className="mt-2">
              <div className="mb-1 flex items-center justify-between text-[10px] tabular text-[var(--text-subtle)]">
                <span>Progress</span>
                <span>{progressLabel}</span>
              </div>
              <div className="ach-progress-track">
                <div className="ach-progress-fill" style={{ width: `${percent}%` }} />
              </div>
            </div>
          )}

          {unlockedAt && (
            <p className="mt-2 text-[10px] text-[var(--text-subtle)]">
              {new Date(unlockedAt).toLocaleDateString(undefined, {
                day: "numeric",
                month: "short",
                year: "numeric",
              })}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
