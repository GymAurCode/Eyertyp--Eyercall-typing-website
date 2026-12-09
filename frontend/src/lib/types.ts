export interface User {
  id: string;
  username: string;
  display_name?: string | null;
  email: string;
  role: string;
  avatar_url: string | null;
  created_at: string;
  is_email_verified: boolean;
  email_verified_at?: string | null;
  title?: TitleVisualInfo | null;
}

export interface PublicPlayerProfile {
  username: string;
  display_name?: string | null;
  avatar_url: string | null;
  is_private: boolean;
  created_at: string | null;
  total_tests: number | null;
  total_time_ms: number | null;
  total_time_formatted: string | null;
  avg_wpm: number | null;
  best_wpm: number | null;
  avg_accuracy: number | null;
  best_accuracy: number | null;
  personal_bests: Array<{
    mode: string;
    duration_seconds: number | null;
    word_count: number | null;
    wpm: number;
    accuracy: number;
  }>;
  rank: number | null;
  total_players: number | null;
  percentile: number | null;
  title?: TitleVisualInfo | null;
  achievements?: PublicPlayerAchievement[];
  achievements_total?: number;
}

export interface PublicPlayerAchievement {
  key: string;
  name: string;
  description: string;
  category: string;
  icon: string;
  unlocked_at: string | null;
}

export interface TokenResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  user: User;
}

export interface TestStartResponse {
  session_id: string;
  text: string;
  text_hash: string;
  mode: "time" | "words" | "quote" | "custom";
  duration_seconds: number | null;
  word_count: number | null;
  language: string;
  punctuation: boolean;
  numbers: boolean;
  stop_on_error: boolean;
  started_at: string;
}

export type ResultStatus = "valid" | "suspicious" | "rejected";

export interface TestResult {
  id: string;
  session_id: string;
  mode: string;
  duration_seconds: number | null;
  word_count: number | null;
  language: string;
  punctuation: boolean;
  numbers: boolean;
  raw_wpm: number;
  adjusted_wpm: number;
  accuracy: number;
  consistency: number;
  correct_chars: number;
  incorrect_chars: number;
  extra_chars: number;
  missed_chars: number;
  errors: number;
  backspaces: number;
  total_keystrokes: number;
  total_words: number;
  elapsed_ms: number;
  started_at: string;
  completed_at: string;
  result_status: ResultStatus;
  is_perfect: boolean;
  is_personal_best: boolean;
  created_at: string;
}

export interface NewAchievement {
  key: string;
  name: string;
  icon: string;
}

export interface PersonalBestCelebration {
  is_new_record: boolean;
  is_match: boolean;
  is_first_result: boolean;
  new_wpm: number;
  previous_wpm: number | null;
  wpm_diff: number;
  accuracy: number;
  mode_label: string;
}

export interface TestCompleteResponse {
  status: ResultStatus;
  reasons: string[];
  result: TestResult;
  personal_best: { wpm: number; accuracy: number } | null;
  is_new_personal_best: boolean;
  personal_best_celebration?: PersonalBestCelebration;
  rank: { rank: number } | null;
  new_achievements: NewAchievement[];
  prestige_upgrade?: PrestigeUpgrade;
}

export interface HistoryItem {
  id: string;
  created_at: string;
  mode: string;
  duration_seconds: number | null;
  word_count: number | null;
  language: string;
  punctuation: boolean;
  numbers: boolean;
  raw_wpm: number;
  adjusted_wpm: number;
  accuracy: number;
  consistency: number;
  correct_chars: number;
  incorrect_chars: number;
  extra_chars: number;
  missed_chars: number;
  errors: number;
  elapsed_ms: number;
  result_status: ResultStatus;
  is_personal_best: boolean;
  total_words: number;
}

export interface HistoryResponse {
  items: HistoryItem[];
  total: number;
  page: number;
  page_size: number;
  pages: number;
}

export type TitleRequirementStatus =
  | "completed"
  | "in_progress"
  | "pending"
  | "failed"
  | "unverified";

export interface TitleRequirement {
  key: string;
  label: string;
  status: TitleRequirementStatus;
  completed: boolean;
  progress?: number | null;
  target?: number | null;
  detail?: string;
}

export interface TitleVisualInfo {
  title_id: string;
  name: string;
  description?: string;
  category?: string;
  rarity?: string;
  tier: string;
  color: string;
  secondary_color?: string | null;
  glow?: string | null;
  animation?: string;
  season_id?: string | null;
  season_number?: number | null;
  expires_in_days?: number | null;
  expires_at?: string | null;
  earned_at?: string | null;
  last_verified_at?: string | null;
  renewed_at?: string | null;
  owned?: boolean;
  expired?: boolean;
  equipped?: boolean;
  is_synthetic?: boolean;
  /** Server-computed checklist; display only, never editable by the client. */
  requirements?: TitleRequirement[];
  progress_completed?: number;
  progress_total?: number;
  next_check_at?: string | null;
  next_check_label?: string | null;
  season_status?: string | null;
}

export interface LeaderboardItem {
  rank: number;
  username: string;
  avatar_url: string | null;
  wpm: number;
  accuracy: number;
  tests: number;
  result_date: string | null;
  prestige?: {
    tier: string;
    name: string;
    color: string;
  } | null;
  title?: TitleVisualInfo | null;
  /** AI opponents are real leaderboard participants, not user accounts. */
  is_bot?: boolean;
  bot_title?: string | null;
  is_synthetic?: boolean;
  is_competition?: boolean;
}

export interface UserBest {
  wpm: number;
  accuracy: number;
  rank: number | null;
  mode: string;
  duration_seconds: number | null;
  word_count: number | null;
  is_synthetic?: boolean;
}

export interface LeaderboardResponse {
  mode: string;
  duration_seconds: number | null;
  word_count: number | null;
  period: string;
  items: LeaderboardItem[];
  total_players: number;
  user_rank: number | null;
  user_best: UserBest | null;
}

export interface SeasonInfo {
  id: string;
  season_number: number;
  start_at: string;
  end_at: string;
  status: "active" | "completed";
  is_current: boolean;
}

export interface SeasonListResponse {
  current_season_id: string | null;
  seasons: SeasonInfo[];
}

export interface EarnedTitle {
  title_id: string;
  season_id: string | null;
  season_number?: number | null;
  name?: string;
  description?: string;
  tier?: string;
  rarity?: string;
  color?: string;
  secondary_color?: string | null;
  glow?: string | null;
  animation?: string;
  earned_at: string;
  expires_at?: string | null;
  expired?: boolean;
  equipped: boolean;
}

export interface UserTitlesResponse {
  titles: EarnedTitle[];
  catalog: TitleVisualInfo[];
  equipped_title_id: string | null;
}

export interface StatSummary {
  total_tests: number;
  total_time_ms: number;
  total_chars: number;
  total_words: number;
  total_errors: number;
  avg_wpm: number;
  best_wpm: number;
  avg_accuracy: number;
  best_accuracy: number;
  last_test_at: string | null;
}

export interface StatsPoint {
  date: string;
  wpm: number;
  accuracy: number;
  tests: number;
}

export interface ActivityPoint {
  date: string;
  tests: number;
  time_ms: number;
}

export interface PersonalBestInfo {
  mode: string;
  duration_seconds: number | null;
  word_count: number | null;
  wpm: number;
  accuracy: number;
  updated_at: string;
}

export interface StatsHistoryResponse {
  summary: StatSummary;
  wpm_series: StatsPoint[];
  accuracy_series: StatsPoint[];
  activity: ActivityPoint[];
  personal_bests: PersonalBestInfo[];
  current_streak: number;
}

export interface Achievement {
  id: string;
  key: string;
  name: string;
  description: string;
  category: string;
  icon: string;
}

export interface UserAchievement {
  achievement: Achievement;
  unlocked_at: string | null;
  progress: number | null;
  progress_target: number | null;
}

export interface AchievementListResponse {
  total: number;
  unlocked: number;
  items: UserAchievement[];
}

export interface ProfileResponse {
  user: {
    id: string;
    username: string;
    display_name?: string | null;
    avatar_url: string | null;
  };
  stats: StatSummary;
  personal_bests: PersonalBestInfo[];
  title?: TitleVisualInfo | null;
  recent_results: Array<{
    id: string;
    created_at: string;
    mode: string;
    duration_seconds: number | null;
    word_count: number | null;
    wpm: number;
    accuracy: number;
  }>;
}

export type CaretStyle =
  | "line"
  | "thin-line"
  | "thick-line"
  | "block"
  | "underline";
export type CursorBlinkSpeed = "slow" | "normal" | "fast";
export type CursorColorMode = "theme" | "custom";

/** Fields the backend `/api/settings` contract knows about. */
export interface AppSettings {
  theme: string;
  font_size: number;
  font_family: string;
  font_weight: number;
  line_height: number;
  ui_density: string;
  show_wpm: boolean;
  show_accuracy: boolean;
  show_timer: boolean;
  show_errors: boolean;
  caret_style: CaretStyle;
  smooth_caret: boolean;
  cursor_blink: boolean;
  cursor_blink_speed: CursorBlinkSpeed;
  cursor_color_mode: CursorColorMode;
  cursor_color: string;
  restart_with_enter: boolean;
  stop_on_error: boolean;
  punctuation: boolean;
  numbers: boolean;
  sound_enabled: boolean;
  completion_sound: boolean;
  sound_volume: number;
  profile_visibility: "public" | "private";
}

/**
 * Settings that only exist in the browser for now. They are merged into the
 * same `settings` object and persisted to localStorage, but are deliberately
 * NOT sent to `/api/settings` — the backend schema has no field for them yet.
 */
export interface LocalSettings {
  /** 10FastFingers-style on-screen QWERTY keyboard under the typing area. */
  show_keyboard: boolean;
  /** Hide the characters; the caret still tracks the typing position. */
  blind_mode: boolean;
  word_list: string;

  /* ── Language and layout (Part 1) ─────────────────────────────
     All local-only: the backend `/api/settings` schema has no field for
     them, and an Urdu test cannot be replayed server-side anyway. */

  /** Which script the test text is written in. */
  language: TestLanguage;
  /** Which keyboard layout produces that script. Only meaningful for Urdu. */
  keyboard_layout: string;
  /** Nastaliq or Naskh for the words area. */
  urdu_font: UrduFontStyle;
  /** Type ۰۱۲۳۴۵۶۷۸۹ instead of 1234567890. */
  urdu_digits: boolean;
  /** Show the layout-aware on-screen keyboard. */
  show_keyboard_guide: boolean;
  /** Tint keys by finger zone, with a legend. */
  keyboard_finger_colors: boolean;
  /** Force the shift layer on (touch screens, lessons). */
  keyboard_shift_layer: boolean;
  /** Draw the hands illustration under the keyboard. */
  keyboard_hands: boolean;
}

export type TestLanguage = "en" | "ur";
export type UrduFontStyle = "nastaliq" | "naskh";

/** The full settings object held by the settings store. */
export type UserSettings = AppSettings & LocalSettings;

// --- Learning (Typing Academy) ---

export interface LearningLessonInfo {
  id: string;
  level_id: string;
  position: number;
  title: string;
  summary: string;
  kind: string;
  target_keys: string[];
  allowed_keys: string[];
  required_accuracy: number;
  required_wpm: number;
  required_consistency: number;
  min_repetitions: number;
}

export interface LearningLevelInfo {
  id: string;
  position: number;
  title: string;
  subtitle: string;
  description: string;
  icon: string;
  color: string;
}

export interface LessonStepInfo {
  type: string;
  title: string | null;
  content?: { title: string; paragraphs: string[]; tip?: string | null; finger_keys: string[] };
  text?: string;
  required_accuracy?: number;
  required_wpm?: number;
  required_consistency?: number;
}

export interface LessonDetail {
  lesson: LearningLessonInfo;
  steps: LessonStepInfo[];
  status: "locked" | "unlocked" | "passed" | "skipped";
  is_final: boolean;
  best_attempt: { wpm: number; accuracy: number; passed: boolean; created_at: string } | null;
  placement_level: string | null;
}

export interface LearningLevelCard extends LearningLevelInfo {
  status: "completed" | "in_progress" | "skipped" | "locked";
  lessons: Array<LearningLessonInfo & { status: string; best_accuracy: number | null }>;
}

export interface WeakKey {
  key: string;
  accuracy: number;
  repetitions: number;
}

export interface LearningRecommendation {
  mode: string;
  focus_keys: string[];
  reason: string;
}

export interface LearningDashboard {
  course: { id: string; title: string; total_lessons: number; total_levels: number };
  progress: {
    percent: number;
    completed_lessons: number;
    total_lessons: number;
    current_level: LearningLevelInfo | null;
    current_lesson: LearningLessonInfo | null;
    wpm: number;
    accuracy: number;
    streak_days: number;
    keys_mastered: number;
    practice_minutes_today: number;
    daily_goal_minutes: number;
    placement_level: LearningLevelInfo | null;
    placement_wpm: number | null;
    placement_accuracy: number | null;
    certificate_awarded: boolean;
    certificate_awarded_at: string | null;
  };
  levels: LearningLevelCard[];
  weak_keys: WeakKey[];
  recommendation: LearningRecommendation;
  practice_modes: string[];
  daily_goal_options: number[];
}

export interface LessonAttemptResult {
  attempt_id: string;
  passed: boolean;
  source: string;
  requirements: { accuracy: number; wpm: number; consistency: number };
  newly_mastered: string[];
  next_lesson: LearningLessonInfo | null;
  weak_keys: WeakKey[];
  new_achievements: Array<{ key: string; name: string; icon: string }>;
  certificate_awarded: boolean;
  course_complete: boolean;
}

export interface PracticeContent {
  mode: string;
  title: string;
  text: string;
  focus_keys: string[];
}

export interface PracticeSessionResult {
  id: string;
  practice_minutes_today: number;
  daily_goal_minutes: number;
  streak_days: number;
}

export interface PlacementResult {
  recommended_level: LearningLevelInfo | null;
  wpm: number;
  accuracy: number;
  reason: string;
  placement_level_id: string;
  new_achievements: Array<{ key: string; name: string; icon: string }>;
}

export interface MasteryRow {
  key: string;
  accuracy: number;
  repetitions: number;
  mastered: boolean;
}

export interface LearningStats {
  course_progress: number;
  lessons_completed: number;
  total_lessons: number;
  keys_mastered: number;
  total_keys: number;
  avg_accuracy: number;
  avg_wpm: number;
  best_wpm: number;
  best_accuracy: number;
  practice_minutes: number;
  practice_days: number;
  streak_days: number;
  current_level: LearningLevelInfo | null;
  weakest_keys: WeakKey[];
  strongest_keys: Array<{ key: string; accuracy: number; repetitions: number; mastered: boolean }>;
  unmastered_keys: Array<{ key: string; accuracy: number; repetitions: number; mastered: boolean }>;
  heatmap: Record<string, { accuracy: number; repetitions: number; mastered: boolean }>;
  practice_history: Array<{ date: string; minutes: number; lessons: number }>;
  certificate_awarded: boolean;
  placement_level_id: string | null;
}

// --- Analytics Dashboard ---

export interface AnalyticsProfile {
  username: string;
  display_name?: string | null;
  avatar_url: string | null;
  created_at: string | null;
  total_tests: number;
  total_time_ms: number;
  total_time_formatted: string;
  total_chars: number;
  total_words: number;
  total_errors: number;
  avg_wpm: number;
  best_wpm: number;
  avg_accuracy: number;
  best_accuracy: number;
  last_test_at: string | null;
  title?: TitleVisualInfo | null;
}

export interface LeaderboardRank {
  mode: string;
  duration_seconds: number | null;
  word_count: number | null;
  rank: number | null;
  total_players: number;
  percentile: number | null;
  best_wpm: number | null;
}

export interface ModeBest {
  mode: string;
  duration_seconds: number | null;
  word_count: number | null;
  wpm: number;
  accuracy: number;
  updated_at: string | null;
}

export interface HeatmapDay {
  date: string;
  tests: number;
  time_ms: number;
  chars: number;
  words: number;
}

export interface AnalyticsSummary {
  total_tests: number;
  total_time_ms: number;
  total_time_formatted: string;
  total_chars: number;
  total_words: number;
  total_errors: number;
  avg_wpm: number;
  best_wpm: number;
  avg_raw_wpm: number;
  best_raw_wpm: number;
  avg_accuracy: number;
  best_accuracy: number;
  avg_consistency: number;
  best_consistency: number;
  estimated_words: number;
  speed_change_per_hour: number;
  last_10_avg_wpm: number;
  last_10_avg_raw_wpm: number;
  last_10_avg_accuracy: number;
  last_10_avg_consistency: number;
}

export interface WpmTrendPoint {
  index: number;
  date: string;
  wpm: number;
  raw_wpm: number;
  accuracy: number;
  consistency: number;
}

export interface AccConsistencyPoint {
  index: number;
  date: string;
  accuracy: number;
  consistency: number;
}

export interface WpmRawPoint {
  index: number;
  date: string;
  wpm: number;
  raw_wpm: number;
}

export interface DistributionBucket {
  range: string;
  count: number;
}

export interface AnalyticsResponse {
  profile: AnalyticsProfile;
  leaderboard_ranks: LeaderboardRank[];
  mode_bests: ModeBest[];
  heatmap: HeatmapDay[];
  summary: AnalyticsSummary;
  wpm_trend: WpmTrendPoint[];
  acc_consistency_trend: AccConsistencyPoint[];
  wpm_raw_trend: WpmRawPoint[];
  distribution: DistributionBucket[];
}

// --- Prestige Titles ---

export interface PrestigeInfo {
  tier: string;
  name: string;
  description: string;
  color: string;
  animation: string;
  earned_at: string;
  stats: {
    consecutive_top3: number;
    consecutive_top10: number;
    consecutive_top100: number;
    total_top3_finishes: number;
    total_top10_finishes: number;
    total_top100_finishes: number;
    best_wpm_streak: number;
  };
}

export interface PrestigeHistoryItem {
  previous_tier: string | null;
  new_tier: string;
  change_reason: string;
  wpm: number;
  accuracy: number;
  rank: number;
  total_players: number;
  consecutive_top3: number;
  consecutive_top10: number;
  consecutive_top100: number;
  created_at: string;
}

export interface PrestigeTierDef {
  tier: string;
  name: string;
  description: string;
  color: string;
  animation: string;
  requirements: {
    min_top100: number;
    min_top10: number;
    min_top3: number;
    min_wins: number;
  };
}

export interface PrestigeUpgrade {
  new_tier: string;
  name: string;
  description: string;
  color: string;
  animation: string;
}