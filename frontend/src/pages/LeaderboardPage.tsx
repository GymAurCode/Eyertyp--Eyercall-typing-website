import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Trophy, Zap, RefreshCw, X, Clock, Target, BarChart3, Crown, ArrowUp, ArrowDown, CalendarDays, Languages, Medal, Sparkles, Bot } from "lucide-react";
import { leaderboardApi, playersApi, seasonsApi } from "../api/endpoints";
import { useAuthStore } from "../stores/authStore";
import type { EarnedTitle, LeaderboardResponse, LeaderboardItem, PublicPlayerProfile, SeasonInfo } from "../lib/types";
import {
  EmptyState,
  ErrorNotice,
  PageHeader,
  PageShell,
} from "../components/ui";

import { GlassCard, GlassButton, GlassTable, GlassTableHeader, GlassTableBody, GlassTableHeadCell, GlassTableRow, GlassTableCell, GlassBadge, GlassModal } from "../components/liquid-glass";
import { iconByName } from "../lib/icons";
import {
  ProfilePrestigeAura,
  TitleBadge,
  profilePrestigeClass,
} from "../components/title-visuals";

interface ConfigDef {
  mode: string;
  label: string;
  shortLabel: string;
  duration_seconds?: number;
  word_count?: number;
}

/**
 * The sidebar is the board selector. Every option maps to a different stored
 * ranking key on the server, so switching one always refetches that board.
 */
const ALL_CONFIGS: ConfigDef[] = [
  { mode: "overall", label: "All Time", shortLabel: "Global best" },
  { mode: "time", label: "15 Seconds", shortLabel: "15s", duration_seconds: 15 },
  { mode: "time", label: "30 Seconds", shortLabel: "30s", duration_seconds: 30 },
  { mode: "time", label: "1 Minute", shortLabel: "60s", duration_seconds: 60 },
  { mode: "time", label: "2 Minutes", shortLabel: "120s", duration_seconds: 120 },
  { mode: "time", label: "5 Minutes", shortLabel: "300s", duration_seconds: 300 },
];

function Avatar({ username, avatar_url, size = 32 }: { username: string; avatar_url: string | null; size?: number }) {
  if (avatar_url) {
    return (
      <img
        src={avatar_url}
        alt={username}
        className="rounded-full object-cover shrink-0"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className="rounded-full flex items-center justify-center text-xs font-bold text-white shrink-0"
      style={{ width: size, height: size, background: "var(--accent)" }}
    >
      {username.charAt(0).toUpperCase()}
    </div>
  );
}

export const PODIUM_ORDER = [2, 1, 3] as const;

function BotBadge({ title }: { title?: string | null }) {
  return (
    <span
      className="lb-bot-badge"
      title={title ? `AI opponent · ${title}` : "AI opponent"}
      aria-label={title ? `AI opponent: ${title}` : "AI opponent"}
    >
      <Bot size={10} aria-hidden="true" />
      AI
    </span>
  );
}

function RankChange({ value }: { value?: number | null }) {
  if (value == null || value === 0) {
    return (
      <span
        className="lb-change"
        title="No rank-change data for this period"
        aria-label="No rank change data"
      >
        —
      </span>
    );
  }
  const up = value > 0;
  return (
    <span
      className={`lb-change ${up ? "is-up" : "is-down"}`}
      aria-label={`${up ? "Up" : "Down"} ${Math.abs(value)} places`}
    >
      {up ? <ArrowUp size={11} aria-hidden="true" /> : <ArrowDown size={11} aria-hidden="true" />}
      {Math.abs(value)}
    </span>
  );
}

function PodiumCard({
  place,
  item,
  isCurrentUser,
  onSelect,
}: {
  place: 1 | 2 | 3;
  item: LeaderboardItem | undefined;
  isCurrentUser: boolean;
  onSelect: (item: LeaderboardItem) => void;
}) {
  const label =
    place === 1 ? "Champion" : place === 2 ? "Runner-up" : "Third place";
  const select = () => {
    if (item) onSelect(item);
  };

  return (
    <div
      className={`lb-podium-card lb-podium-card--${place}${
        isCurrentUser ? " is-you" : ""
      }`}
      data-place={place}
      role={item ? "button" : undefined}
      tabIndex={item ? 0 : undefined}
      onClick={select}
      onKeyDown={(event) => {
        if (!item) return;
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          select();
        }
      }}
      aria-label={
        item
          ? `${label}: ${item.username}, ${Math.round(item.wpm)} words per minute, ${item.accuracy.toFixed(1)} percent accuracy`
          : `${label}: open slot`
      }
    >
      {place === 1 && (
        <Crown className="lb-podium-crown" size={30} aria-hidden="true" />
      )}
      <span className="lb-podium-place" aria-hidden="true">
        {place}
      </span>
      <div className="lb-podium-avatar">
        {item ? (
          <Avatar
            username={item.username}
            avatar_url={item.avatar_url}
            size={place === 1 ? 76 : 56}
          />
        ) : (
          <span className="lb-podium-empty-avatar" aria-hidden="true">
            ?
          </span>
        )}
      </div>
      <div className="lb-podium-body">
        <span className="lb-podium-name-row">
          <span className="lb-podium-name">{item?.username ?? "Open slot"}</span>
          {item?.is_bot && <BotBadge title={item.bot_title} />}
          {item?.is_competition && <GlassBadge tone="accent">Competition</GlassBadge>}
          {item?.title && <TitleBadge title={item.title} size="xs" />}
        </span>
        {item?.is_bot && item.bot_title && (
          <span className="lb-bot-title">{item.bot_title}</span>
        )}
        {item ? (
          <>
            <span className="lb-podium-wpm">
              {Math.round(item.wpm)} <span>WPM</span>
            </span>
            <span className="lb-podium-sub">
              {item.accuracy.toFixed(1)}% accuracy ·{" "}
              {item.tests.toLocaleString()} tests
            </span>
            {item.prestige && (
              <span className="lb-podium-prestige">{item.prestige.name}</span>
            )}
          </>
        ) : (
          <span className="lb-podium-sub">Be the first to claim it</span>
        )}
      </div>
      {isCurrentUser && (
        <span className="lb-podium-you">
          <GlassBadge tone="accent">You</GlassBadge>
        </span>
      )}
    </div>
  );
}

export default function LeaderboardPage() {
  const user = useAuthStore((s) => s.user);
  const [configIndex, setConfigIndex] = useState(0);
  const [language, setLanguage] = useState<"en" | "ur" | "all">("en");
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [seasons, setSeasons] = useState<SeasonInfo[]>([]);
  const [selectedSeasonId, setSelectedSeasonId] = useState("");
  const [seasonsLoaded, setSeasonsLoaded] = useState(false);
  const [seasonLoadFailed, setSeasonLoadFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<LeaderboardItem | null>(null);
  const [titles, setTitles] = useState<EarnedTitle[]>([]);
  const [equippedTitleId, setEquippedTitleId] = useState<string | null>(null);
  const [selectedTitleId, setSelectedTitleId] = useState("");
  const [titleError, setTitleError] = useState<string | null>(null);

  const currentConfig = ALL_CONFIGS[configIndex];
  const activeSeason = seasons.find((season) => season.id === selectedSeasonId) ?? null;

  useEffect(() => {
    let active = true;
    void seasonsApi.list().then((response) => {
      if (!active) return;
      setSeasons(response.seasons);
      setSelectedSeasonId((current) => current || "all_time");
    }).catch((e) => {
      if (active) {
        setError((e as Error).message);
        setSeasonLoadFailed(true);
      }
    }).finally(() => {
      if (active) setSeasonsLoaded(true);
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    if (!user) {
      setTitles([]);
      setEquippedTitleId(null);
      setSelectedTitleId("");
      return () => { active = false; };
    }

    void seasonsApi.myTitles().then((response) => {
      if (!active) return;
      setTitles(response.titles);
      setEquippedTitleId(response.equipped_title_id);
      setSelectedTitleId(response.equipped_title_id ?? "");
      setTitleError(null);
    }).catch((e) => {
      if (active) setTitleError((e as Error).message);
    });
    return () => { active = false; };
  }, [user]);

  const fetchData = useCallback(async () => {
    if (!seasonsLoaded || seasonLoadFailed) return;
    setLoading(true);
    setError(null);
    try {
      const cfg = ALL_CONFIGS[configIndex];
      const res = await leaderboardApi.get({
        mode: cfg.mode === "overall" ? "overall" : cfg.mode,
        duration_seconds: cfg.duration_seconds,
        word_count: cfg.word_count,
        period: "all_time",
        limit: 100,
        language: language === "all" ? undefined : language,
        season_id: selectedSeasonId !== "all_time" ? selectedSeasonId : undefined,
      });
      setData(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [configIndex, language, seasonsLoaded, seasonLoadFailed, selectedSeasonId]);

  useEffect(() => {
    void fetchData();
  }, [fetchData]);

  // The profile dialog describes one board. Close it when the board changes so
  // a bot's old WPM is never shown under a newly selected duration.
  useEffect(() => {
    setSelectedEntry(null);
  }, [configIndex, language, selectedSeasonId]);

  const userInTopList = useMemo(() => {
    if (!user || !data) return false;
    return data.items.some((i) => i.username === user.username);
  }, [user, data]);

  const userRank = useMemo(() => {
    if (!user || !data) return null;
    if (data.user_rank != null) return data.user_rank;
    if (data.user_best?.rank != null) return data.user_best.rank;
    if (userInTopList) {
      const item = data.items.find((i) => i.username === user.username);
      return item?.rank ?? null;
    }
    return null;
  }, [user, data, userInTopList]);

  const handleRowClick = (item: LeaderboardItem) => {
    setSelectedEntry(item);
  };

  const handleClosePanel = () => {
    setSelectedEntry(null);
  };

  const handleEquipTitle = async () => {
    setTitleError(null);
    try {
      const response = await seasonsApi.equipTitle(selectedTitleId || null);
      setEquippedTitleId(response.equipped_title_id);
      setTitles((current) => current.map((title) => ({
        ...title,
        equipped: title.title_id === response.equipped_title_id,
      })));
    } catch (e) {
      setTitleError((e as Error).message);
    }
  };

  return (
    <PageShell>
      <PageHeader
        icon={<Trophy size={22} />}
        title="Leaderboard"
        subtitle={
          data ? `${data.total_players.toLocaleString()} players` : "Global rankings"
        }
      />

      <div className="lb-layout">
        <aside className="lb-sidebar" aria-label="Leaderboard filters">
          <GlassCard padding="none" className="lb-filter-panel">
            <div className="lb-filter-section">
              <div className="lb-filter-heading">
                <Medal size={13} aria-hidden="true" /> Board
              </div>
              <div className="lb-filter-list">
                {ALL_CONFIGS.map((cfg, index) => {
                  const active = index === configIndex;
                  return (
                    <button
                      key={cfg.label}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setConfigIndex(index)}
                      className={`lb-filter ${active ? "is-active" : ""}`}
                    >
                      <span>{cfg.label}</span>
                      <span className="lb-filter__meta">{cfg.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="lb-filter-divider" />

            <div className="lb-filter-section">
              <div className="lb-filter-heading">
                <Languages size={13} aria-hidden="true" /> Language
              </div>
              <div className="lb-filter-chip-row">
                {[
                  { value: "en" as const, label: "English" },
                  { value: "ur" as const, label: "اردو" },
                  { value: "all" as const, label: "All" },
                ].map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={language === option.value}
                    onClick={() => setLanguage(option.value)}
                    className={`lb-chip ${language === option.value ? "is-active" : ""}`}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="lb-filter-divider" />

            <div className="lb-filter-section">
              <label className="lb-filter-heading" htmlFor="leaderboard-season">
                <CalendarDays size={13} aria-hidden="true" /> Season
              </label>
              <select
                id="leaderboard-season"
                value={selectedSeasonId}
                onChange={(event) => setSelectedSeasonId(event.target.value)}
                className="lb-select"
              >
                <option value="all_time">All-time rankings</option>
                {seasons.map((season) => (
                  <option key={season.id} value={season.id}>
                    Season {season.season_number}
                    {season.is_current ? " (Current)" : season.status === "completed" ? " (Completed)" : " (Upcoming)"}
                  </option>
                ))}
              </select>
            </div>
          </GlassCard>

          {user && (
            <GlassCard padding="sm" className="lb-title-panel">
              <div className="lb-filter-heading">
                <Sparkles size={13} aria-hidden="true" /> Equipped title
              </div>
              {titles.length > 0 ? (
                <>
                  <select
                    id="equipped-title"
                    aria-label="Equipped title"
                    value={selectedTitleId}
                    onChange={(event) => setSelectedTitleId(event.target.value)}
                    className="lb-select"
                  >
                    <option value="">No title</option>
                    {titles.map((title) => (
                      <option key={`${title.title_id}-${title.earned_at}`} value={title.title_id}>
                        {title.name ?? title.title_id.replace(/_/g, " ")}
                      </option>
                    ))}
                  </select>
                  <GlassButton
                    size="sm"
                    block
                    onClick={() => void handleEquipTitle()}
                    disabled={selectedTitleId === (equippedTitleId ?? "")}
                  >
                    Equip selected
                  </GlassButton>
                  {equippedTitleId && (
                    <p className="text-[10px] text-[var(--text-subtle)]">
                      Equipped: {equippedTitleId.replace(/_/g, " ")}
                    </p>
                  )}
                </>
              ) : (
                <p className="text-[11px] leading-relaxed text-[var(--text-subtle)]">
                  Earn a place on a board to unlock titles. Manage the full collection in Settings → Title Studio.
                </p>
              )}
              {titleError && <span role="alert" className="text-xs text-[var(--danger)]">{titleError}</span>}
            </GlassCard>
          )}
        </aside>

        <main className="lb-main min-w-0">
      {error && (
        <ErrorNotice message={error} onRetry={() => void fetchData()} />
      )}

      {loading && !error && (
        <GlassCard padding="none" className="overflow-hidden h-96">
          <div className="p-6 flex flex-col items-center justify-center h-full">
            <div className="h-8 w-32 rounded bg-[var(--skeleton)] animate-pulse mb-4" />
            <div className="h-4 w-24 rounded bg-[var(--skeleton-hi)] animate-pulse" />
          </div>
        </GlassCard>
      )}

      {!loading && !error && data && (
        <>
          {data.items.length === 0 ? (
            <GlassCard padding="lg">
              <EmptyState
                icon={<Trophy size={20} aria-hidden="true" />}
                title="No scores yet"
                body="Be the first to set a record."
                action={
                  <Link to="/test" className="btn btn-primary mt-2">
                    <Zap size={15} aria-hidden="true" />
                    Start typing
                  </Link>
                }
              />
            </GlassCard>
          ) : (
            <>
              <div className="lb-board-intro">
                <div>
                  <h2 className="lb-board-title">{currentConfig.label}</h2>
                  <p className="lb-board-sub">
                    Best eligible result per player · Competition entries and AI opponents are marked
                    {language !== "all" ? ` · ${language === "ur" ? "Urdu" : "English"} boards` : ""}
                    {activeSeason ? ` · Season ${activeSeason.season_number} only` : ""}
                  </p>
                </div>
                <span className="lb-live-chip">
                  <span className="lb-live-dot" aria-hidden="true" />
                  Eligibility checked
                </span>
              </div>

              {/* Top three podium — 2nd left, 1st centre and tallest, 3rd right */}
              <div className="lb-podium" aria-label="Top three players">
                {PODIUM_ORDER.map((place) => {
                  const item = data.items.find((i) => i.rank === place);
                  return (
                    <PodiumCard
                      key={place}
                      place={place}
                      item={item}
                      isCurrentUser={user?.username === item?.username}
                      onSelect={handleRowClick}
                    />
                  );
                })}
              </div>

              {/* Main layout: table + panel */}
              <div className="lb-results">
                {/* Leaderboard table */}
                <GlassCard padding="none" className="min-w-0 flex-1 overflow-hidden">
                  <GlassTable>
                    <GlassTableHeader>
                      <GlassTableRow>
                        <GlassTableHeadCell className="w-12 text-center">Rank</GlassTableHeadCell>
                        <GlassTableHeadCell className="flex-1 min-w-0">Player</GlassTableHeadCell>
                        <GlassTableHeadCell className="w-20 text-right">WPM</GlassTableHeadCell>
                        <GlassTableHeadCell className="w-14 text-right hidden lg:table-cell">Δ</GlassTableHeadCell>
                        <GlassTableHeadCell className="w-16 text-right hidden xl:table-cell">Acc</GlassTableHeadCell>
                        <GlassTableHeadCell className="w-20 text-right hidden xl:table-cell">Tests</GlassTableHeadCell>
                      </GlassTableRow>
                    </GlassTableHeader>
                    <GlassTableBody>
                    {data.items.map((item) => (
                      <GlassTableRow
                        key={`${item.username}-${item.rank}`}
                        className={`lb-row lg-table-row cursor-pointer transition-colors ${
                          user?.username === item.username ? "is-you" : ""
                        }`}
                        onClick={() => handleRowClick(item)}
                      >
                        <GlassTableCell className="w-12 text-center text-[var(--text-muted)]">
                          {String(item.rank).padStart(2, "0")}
                        </GlassTableCell>
                        <GlassTableCell className="flex-1 min-w-0">
                          <div className="flex items-center gap-3">
                            <Avatar username={item.username} avatar_url={item.avatar_url} size={28} />
                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium truncate text-[var(--text)]">{item.username}</span>
                                {item.is_bot && <BotBadge title={item.bot_title} />}
                                {item.is_competition && <GlassBadge tone="accent">Competition</GlassBadge>}
                                {item.title && <TitleBadge title={item.title} size="xs" />}
                                {item.prestige && (
                                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded" style={{ color: "var(--accent)", backgroundColor: "color-mix(in srgb, var(--accent) 12%, transparent)", border: "1px solid color-mix(in srgb, var(--accent) 28%, transparent)" }}>
                                    {item.prestige.name}
                                  </span>
                                )}
                                {user?.username === item.username && (
                                  <GlassBadge tone="accent">You</GlassBadge>
                                )}
                              </div>
                              {item.is_bot && item.bot_title && (
                                <div className="lb-bot-title">{item.bot_title}</div>
                              )}
                            </div>
                          </div>
                        </GlassTableCell>
                        <GlassTableCell numeric className="w-20 text-right font-mono text-[var(--text)]">
                          {Math.round(item.wpm)}
                        </GlassTableCell>
                        <GlassTableCell numeric className="w-14 text-right hidden lg:table-cell">
                          <RankChange value={item.rank_change} />
                        </GlassTableCell>
                        <GlassTableCell numeric className="w-16 text-right hidden xl:table-cell text-[var(--text-muted)] text-xs">
                          {item.accuracy.toFixed(1)}%
                        </GlassTableCell>
                        <GlassTableCell numeric className="w-20 text-right hidden xl:table-cell text-[var(--text-muted)] text-xs">
                          {item.tests.toLocaleString()}
                        </GlassTableCell>
                      </GlassTableRow>
                    ))}
                    </GlassTableBody>
                  </GlassTable>
                </GlassCard>

              </div>

              {/* User position (when not in top list) */}
              {!userInTopList && user && data.user_best && (
                <GlassCard padding="sm" className="lb-you mt-4 flex items-center gap-4 border border-[var(--accent-soft)]">
                  <div className="shrink-0">
                    <Avatar username={user.username} avatar_url={user.avatar_url} size={36} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-[10px] uppercase tracking-wider mb-0.5 text-[var(--text-muted)]">Your Position</div>
                    <div className="flex items-baseline gap-2">
                      <span className="stat-value text-base text-[var(--accent)]">#{userRank?.toLocaleString() ?? "—"}</span>
                      <span className="text-sm font-medium text-[var(--text)]">{user.username}</span>
                      {user.title && <TitleBadge title={user.title} size="xs" />}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-lg font-mono text-[var(--text)]">{Math.round(data.user_best.wpm)}</div>
                    <div className="text-[11px] text-[var(--text-muted)]">WPM · {data.user_best.accuracy.toFixed(1)}%</div>
                  </div>
                </GlassCard>
              )}
            </>
          )}
        </>
      )}
        </main>
      </div>

      {/* One centered profile dialog for every breakpoint. */}
      {selectedEntry && (
        <PlayerProfileDialog
          key={`${selectedEntry.username}-${currentConfig.label}`}
          entry={selectedEntry}
          currentConfig={currentConfig}
          onClose={handleClosePanel}
        />
      )}
    </PageShell>
  );
}

function formatTypingTime(ms: number | null): string {
  if (ms == null) return "—";
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** "15s", "50 words", or the mode name when it has no configurable size. */
function bestConfigLabel(mode: string, duration: number | null, words: number | null): string {
  if (mode === "time" && duration != null) return `${duration}s`;
  if (mode === "words" && words != null) return `${words} words`;
  if (mode === "quote") return "Quote";
  if (mode === "custom") return "Custom";
  return mode;
}

function ProfileStat({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="lb-profile-stat">
      <span className="lb-profile-stat__icon" aria-hidden="true">
        {icon}
      </span>
      <span className="lb-profile-stat__value">{value}</span>
      <span className="lb-profile-stat__label">{label}</span>
    </div>
  );
}

/**
 * One centered dialog for every player on the board. Humans load their public
 * profile (stats, title, achievements, personal bests); AI opponents show the
 * server-generated numbers they were ranked with.
 */
function PlayerProfileDialog({
  entry,
  currentConfig,
  onClose,
}: {
  entry: LeaderboardItem;
  currentConfig: ConfigDef;
  onClose: () => void;
}) {
  const isBot = Boolean(entry.is_bot);
  const isCompetition = Boolean(entry.is_competition);
  const [profile, setProfile] = useState<PublicPlayerProfile | null>(null);
  const [loading, setLoading] = useState(!isBot && !isCompetition);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = useCallback(async () => {
    if (isBot || isCompetition) return;
    setLoading(true);
    setError(null);
    try {
      const res = await playersApi.publicProfile(entry.username, {
        mode: currentConfig.mode === "overall" ? undefined : currentConfig.mode,
        duration_seconds: currentConfig.duration_seconds,
        word_count: currentConfig.word_count,
      });
      setProfile(res);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [entry.username, isBot, isCompetition, currentConfig]);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  const username = profile?.username ?? entry.username;
  const avatarUrl = profile?.avatar_url ?? entry.avatar_url;
  const title = profile?.title ?? entry.title ?? null;
  const rank = profile?.rank ?? entry.rank;
  const totalPlayers = profile?.total_players ?? null;
  const bestWpm = profile?.best_wpm ?? entry.wpm;
  const accuracy = profile?.avg_accuracy ?? entry.accuracy;
  const tests = profile?.total_tests ?? entry.tests;
  const achievements = profile?.achievements ?? [];
  const achievementsTotal = profile?.achievements_total ?? achievements.length;
  const bests = useMemo(
    () => [...(profile?.personal_bests ?? [])].sort((a, b) => b.wpm - a.wpm).slice(0, 4),
    [profile],
  );

  const joinedDate = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString("en-US", {
        month: "long",
        year: "numeric",
      })
    : null;

  return (
    <GlassModal open onClose={onClose} size="lg" title={isCompetition ? "Competition entry" : "Player profile"}>
      {loading ? (
        <div className="lb-profile-loading" role="status" aria-live="polite">
          <div className="lb-profile-loading__avatar" />
          <div className="lb-profile-loading__line" />
          <div className="lb-profile-loading__line lb-profile-loading__line--short" />
          <div className="lb-profile-loading__grid">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="lb-profile-loading__tile" />
            ))}
          </div>
          <span className="sr-only">Loading player profile</span>
        </div>
      ) : error ? (
        <div className="lb-profile-empty" role="alert">
          <X size={26} aria-hidden="true" />
          <p className="lb-profile-empty__title">Unable to load this profile</p>
          <p className="lb-profile-empty__body">{error}</p>
          <GlassButton variant="secondary" size="sm" onClick={() => void fetchProfile()}>
            <RefreshCw size={14} aria-hidden="true" />
            <span className="ml-1.5">Retry</span>
          </GlassButton>
        </div>
      ) : profile?.is_private ? (
        <div className="lb-profile-empty">
          <Avatar username={username} avatar_url={avatarUrl} size={64} />
          <p className="lb-profile-empty__title">@{username}&apos;s profile is private</p>
          <p className="lb-profile-empty__body">
            This player has hidden their statistics from public view.
          </p>
        </div>
      ) : (
        <div className={`lb-profile ${profilePrestigeClass(title)}`}>
          <div className="lb-profile-hero">
            <ProfilePrestigeAura title={title} />
            <div className="lb-profile-hero__avatar">
              <Avatar username={username} avatar_url={avatarUrl} size={76} />
            </div>
            <div className="lb-profile-hero__meta">
              <div className="lb-profile-hero__name">
                <span className="lb-profile-hero__handle">@{username}</span>
                {isBot ? (
                  <BotBadge title={entry.bot_title} />
                ) : isCompetition ? (
                  <GlassBadge tone="accent">Competition</GlassBadge>
                ) : (
                  title && <TitleBadge title={title} size="xs" />
                )}
              </div>
              <div className="lb-profile-hero__sub">
                <span className="lb-profile-rank">#{rank.toLocaleString()}</span>
                <span>{currentConfig.label} board</span>
                {totalPlayers != null && (
                  <span>of {totalPlayers.toLocaleString()} players</span>
                )}
              </div>
              {isBot && entry.bot_title && (
                <p className="lb-bot-title">{entry.bot_title}</p>
              )}
              {isCompetition && (
                <p className="lb-profile-hero__joined">
                  Owner-approved competition result, scored and ranked by the existing platform rules.
                </p>
              )}
              {joinedDate && (
                <p className="lb-profile-hero__joined">Joined {joinedDate}</p>
              )}
            </div>
          </div>

          <div className="lb-profile-stats">
            <ProfileStat
              icon={<Zap size={14} />}
              label="Best WPM"
              value={String(Math.round(bestWpm))}
            />
            {profile?.avg_wpm != null && (
              <ProfileStat
                icon={<BarChart3 size={14} />}
                label="Average WPM"
                value={String(Math.round(profile.avg_wpm))}
              />
            )}
            <ProfileStat
              icon={<Target size={14} />}
              label="Accuracy"
              value={`${accuracy.toFixed(1)}%`}
            />
            <ProfileStat
              icon={<Trophy size={14} />}
              label="Tests"
              value={tests.toLocaleString()}
            />
            {profile?.total_time_ms != null && (
              <ProfileStat
                icon={<Clock size={14} />}
                label="Typing time"
                value={formatTypingTime(profile.total_time_ms)}
              />
            )}
            {profile?.percentile != null && (
              <ProfileStat
                icon={<Sparkles size={14} />}
                label="Percentile"
                value={`${profile.percentile.toFixed(1)}%`}
              />
            )}
          </div>

          <section className="lb-profile-section" aria-label="Achievements">
            <h4 className="lb-profile-section__title">
              Achievements
              {achievementsTotal > 0 && (
                <span className="lb-profile-section__count">{achievementsTotal}</span>
              )}
            </h4>
            {achievements.length > 0 ? (
              <ul className="lb-profile-badges">
                {achievements.map((achievement) => (
                  <li
                    key={achievement.key}
                    className="lb-profile-badge"
                    title={achievement.description}
                  >
                    <span className="lb-profile-badge__icon" aria-hidden="true">
                      {iconByName(achievement.icon, 14)}
                    </span>
                    <span className="lb-profile-badge__name">{achievement.name}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="lb-profile-empty-line">
                {isBot
                  ? "AI opponents do not earn achievements."
                  : "No achievements unlocked yet."}
              </p>
            )}
          </section>

          {bests.length > 0 && (
            <section className="lb-profile-section" aria-label="Personal bests">
              <h4 className="lb-profile-section__title">Personal bests</h4>
              <ul className="lb-profile-bests">
                {bests.map((best) => (
                  <li
                    key={`${best.mode}-${best.duration_seconds ?? "x"}-${best.word_count ?? "x"}`}
                  >
                    <span className="lb-profile-bests__label">
                      {bestConfigLabel(best.mode, best.duration_seconds, best.word_count)}
                    </span>
                    <span className="lb-profile-bests__value">
                      {Math.round(best.wpm)} wpm
                      <em>{best.accuracy.toFixed(1)}%</em>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {isBot && (
            <p className="lb-bot-panel-note">
              This is a simulated AI opponent, not a registered player. Its scores are
              generated and persisted by the server.
            </p>
          )}
        </div>
      )}
    </GlassModal>
  );
}

