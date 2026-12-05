import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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

import { GlassCard, GlassButton, GlassTable, GlassTableHeader, GlassTableBody, GlassTableHeadCell, GlassTableRow, GlassTableCell, GlassBadge } from "../components/liquid-glass";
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

function SeededBadge() {
  return (
    <span
      className="lb-seeded-badge"
      title="Synthetic seeded QA performance"
      aria-label="Synthetic seeded QA performance"
    >
      Seeded QA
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
          {item?.is_synthetic && <SeededBadge />}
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
  const [showMobilePanel, setShowMobilePanel] = useState(false);
  const [titles, setTitles] = useState<EarnedTitle[]>([]);
  const [equippedTitleId, setEquippedTitleId] = useState<string | null>(null);
  const [selectedTitleId, setSelectedTitleId] = useState("");
  const [titleError, setTitleError] = useState<string | null>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const currentConfig = ALL_CONFIGS[configIndex];

  useEffect(() => {
    let active = true;
    void seasonsApi.list().then((response) => {
      if (!active) return;
      setSeasons(response.seasons);
      setSelectedSeasonId((current) => current || response.current_season_id || "all_time");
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

  // A detail panel describes one board. Close it when the board changes so a
  // bot's old WPM is never shown under a newly selected duration.
  useEffect(() => {
    setSelectedEntry(null);
    setShowMobilePanel(false);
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
    setShowMobilePanel(true);
  };

  const handleClosePanel = () => {
    setSelectedEntry(null);
    setShowMobilePanel(false);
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
                    Best verified result per player · AI opponents are marked AI
                    {language !== "all" ? ` · ${language === "ur" ? "Urdu" : "English"} boards` : ""}
                  </p>
                </div>
                <span className="lb-live-chip">
                  <span className="lb-live-dot" aria-hidden="true" />
                  Server verified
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
                                {item.is_synthetic && <SeededBadge />}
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

                {/* Right panel — desktop */}
                {selectedEntry && (
                  <GlassCard
                    padding="none"
                    className="lb-detail sticky top-[calc(var(--navbar-height)+16px)] hidden w-80 shrink-0 self-start overflow-hidden xl:block"
                  >
                    {selectedEntry.is_bot ? (
                      <BotPanel item={selectedEntry} currentConfig={currentConfig} onClose={handleClosePanel} />
                    ) : (
                      <PlayerPanel
                        key={selectedEntry.username}
                        username={selectedEntry.username}
                        currentConfig={currentConfig}
                        onClose={handleClosePanel}
                      />
                    )}
                  </GlassCard>
                )}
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
                      {data.user_best.is_synthetic && <SeededBadge />}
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

      {/* Player detail overlay — below the xl breakpoint the inline panel
          would squeeze the table, so details open as a sheet instead. */}
      {showMobilePanel && selectedEntry && (
        <div className="fixed inset-0 z-[var(--z-overlay)] xl:hidden">
          <button
            type="button"
            className="absolute inset-0 w-full cursor-default"
            style={{ background: "var(--overlay)" }}
            aria-label="Close player panel"
            onClick={handleClosePanel}
          />
          <div
            ref={panelRef}
            className="absolute bottom-0 left-0 right-0 max-h-[80vh] overflow-y-auto rounded-t-[var(--glass-radius-xl)] border-t border-[var(--glass-border)] bg-[var(--surface)]"
          >
            <div className="flex justify-center pt-3 pb-1" aria-hidden="true">
              <div className="h-1 w-10 rounded-full bg-[var(--glass-border)]" />
            </div>
            {selectedEntry.is_bot ? (
              <BotPanel item={selectedEntry} currentConfig={currentConfig} onClose={handleClosePanel} />
            ) : (
              <PlayerPanel
                key={selectedEntry.username}
                username={selectedEntry.username}
                currentConfig={currentConfig}
                onClose={handleClosePanel}
              />
            )}
          </div>
        </div>
      )}
    </PageShell>
  );
}

function BotPanel({
  item,
  currentConfig,
  onClose,
}: {
  item: LeaderboardItem;
  currentConfig: ConfigDef;
  onClose: () => void;
}) {
  return (
    <GlassCard padding="none">
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--glass-border)]">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">AI Opponent</span>
        <button onClick={onClose} className="p-1 rounded-lg hover:bg-[var(--glass-border)] hover:text-[var(--text)] text-[var(--text-muted)]" aria-label="Close AI opponent panel">
          <X size={16} />
        </button>
      </div>
      <div className="p-6">
        <div className="flex flex-col items-center mb-5">
          <Avatar username={item.username} avatar_url={item.avatar_url} size={48} />
          <span className="profile-name-row mt-2">
            <p className="text-sm font-semibold text-[var(--text)]">@{item.username}</p>
            <BotBadge title={item.bot_title} />
          </span>
          {item.bot_title && <p className="lb-bot-title mt-1">{item.bot_title}</p>}
        </div>

        <div className="flex items-center justify-center gap-2 mb-5">
          <Trophy size={14} style={{ color: "var(--accent)" }} />
          <span className="font-mono text-sm text-[var(--accent)]">#{item.rank.toLocaleString()}</span>
          <span className="text-[11px] text-[var(--text-muted)]">on this board</span>
        </div>

        <div className="space-y-2">
          {[
            { label: "Board", value: currentConfig.label },
            { label: "Best WPM", value: String(Math.round(item.wpm)) },
            { label: "Accuracy", value: `${item.accuracy.toFixed(1)}%` },
            { label: "Rated attempts", value: item.tests.toLocaleString() },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between py-2 border-b border-[var(--glass-border)]/50">
              <span className="text-[11px] text-[var(--text-muted)]">{row.label}</span>
              <span className="font-mono text-xs text-[var(--text)]">{row.value}</span>
            </div>
          ))}
        </div>

        <p className="lb-bot-panel-note">
          This is a simulated AI opponent, not a registered player. Its scores are generated and persisted by the server.
        </p>
      </div>
    </GlassCard>
  );
}

function PlayerPanel({
  username,
  currentConfig,
  onClose,
}: {
  username: string;
  currentConfig: ConfigDef;
  onClose: () => void;
}) {
  const [profile, setProfile] = useState<PublicPlayerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await playersApi.publicProfile(username, {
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
  }, [username, currentConfig]);

  useEffect(() => {
    void fetchProfile();
  }, [fetchProfile]);

  if (loading) {
    return (
      <GlassCard padding="none">
        <div className="p-6 flex flex-col items-center justify-center h-64">
          <div className="h-6 w-24 rounded bg-[var(--skeleton)] animate-pulse" />
        </div>
      </GlassCard>
    );
  }

  if (error) {
    return (
      <GlassCard padding="lg">
        <EmptyState
          icon={<X size={20} aria-hidden="true" />}
          title="Unable to load player statistics"
          body={error}
          action={
            <GlassButton variant="secondary" onClick={() => void fetchProfile()}>
              <RefreshCw size={14} className="mr-2" />
              Retry
            </GlassButton>
          }
        />
      </GlassCard>
    );
  }

  if (!profile) return null;

  if (profile.is_private) {
    return (
      <GlassCard padding="lg">
        <div className="flex flex-col items-center justify-center py-8 text-center">
          <div className="w-16 h-16 rounded-full flex items-center justify-center mb-4" style={{ background: "var(--bg-secondary)", border: "1px solid var(--glass-border)" }}>
            <X size={24} style={{ color: "var(--text-muted)" }} />
          </div>
          <p className="text-sm font-semibold mb-1 text-[var(--text)]">This player is private</p>
          <p className="text-xs text-[var(--text-muted)]">This player's profile statistics are not publicly available.</p>
        </div>
      </GlassCard>
    );
  }

  const joinedDate = profile.created_at
    ? new Date(profile.created_at).toLocaleDateString("en-US", { month: "long", year: "numeric" })
    : null;

  const formatTime = (ms: number | null) => {
    if (ms == null) return "—";
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    return `${m}:${String(s).padStart(2, "0")}`;
  };

  return (
    <GlassCard padding="none" className={profilePrestigeClass(profile.title)}>
      <ProfilePrestigeAura title={profile.title} />
      <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--glass-border)]">
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Player Stats</span>
        <button onClick={onClose} className="p-1 rounded-lg hover:bg-[var(--glass-border)] hover:text-[var(--text)] text-[var(--text-muted)]" style={{ color: "var(--text-muted)" }}>
          <X size={16} />
        </button>
      </div>

      <div className="p-6">
        <div className="flex flex-col items-center mb-6">
          <Avatar username={profile.username} avatar_url={profile.avatar_url} size={48} />
          <span className="profile-name-row">
            <p className="text-sm font-semibold text-[var(--text)]">@{profile.username}</p>
            {profile.title && <TitleBadge title={profile.title} size="xs" />}
          </span>
          {joinedDate && (
            <p className="text-[11px] mt-1 text-[var(--text-muted)]">Joined {joinedDate}</p>
          )}
        </div>

        {profile.rank != null && (
          <div className="flex items-center justify-center gap-2 mb-6">
            <Trophy size={14} style={{ color: "var(--accent)" }} />
            <span className="font-mono text-sm text-[var(--accent)]">#{profile.rank.toLocaleString()}</span>
            {profile.total_players != null && (
              <span className="text-[11px] text-[var(--text-muted)]">of {profile.total_players.toLocaleString()} players</span>
            )}
          </div>
        )}

        <div className="space-y-2">
          {[
            { icon: <Zap size={13} />, label: "Best WPM", value: profile.best_wpm != null ? String(Math.round(profile.best_wpm)) : "—" },
            { icon: <BarChart3 size={13} />, label: "Average WPM", value: profile.avg_wpm != null ? String(Math.round(profile.avg_wpm)) : "—" },
            { icon: <Target size={13} />, label: "Accuracy", value: profile.avg_accuracy != null ? `${profile.avg_accuracy.toFixed(1)}%` : "—" },
            { icon: <Trophy size={13} />, label: "Tests Completed", value: profile.total_tests != null ? profile.total_tests.toLocaleString() : "—" },
            { icon: <Clock size={13} />, label: "Typing Time", value: formatTime(profile.total_time_ms) },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between py-2 border-b border-[var(--glass-border)]/50">
              <div className="flex items-center gap-2 text-[var(--text-muted)] text-[11px]">
                {row.icon}
                <span>{row.label}</span>
              </div>
              <span className="font-mono text-xs text-[var(--text)]">{row.value}</span>
            </div>
          ))}
        </div>
      </div>
    </GlassCard>
  );
}
