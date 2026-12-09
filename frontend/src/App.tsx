import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";
import GlassNavbar from "./components/liquid-glass/GlassNavbar";
import AppFooter from "./components/AppFooter";
import AdLayout from "./components/ads/AdLayout";
import AdManager from "./components/ads/AdManager";
import { AdProvider } from "./components/ads/AdProvider";
import TestPage from "./pages/TestPage";
import DashboardPage from "./pages/DashboardPage";
import HomePage from "./pages/HomePage";
import LeaderboardPage from "./pages/LeaderboardPage";
import StatsPage from "./pages/StatsPage";
import ProfilePage from "./pages/ProfilePage";
import HistoryPage from "./pages/HistoryPage";
import AchievementsPage from "./pages/AchievementsPage";
import SettingsPage from "./pages/SettingsPage";
import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import VerifyEmailPage from "./pages/VerifyEmailPage";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";
import ResetPasswordPage from "./pages/ResetPasswordPage";
import { VerifyEmailGate } from "./components/auth/VerifyEmailGate";
import AboutPage from "./pages/AboutPage";
import ContactPage from "./pages/ContactPage";
import PrivacyPolicyPage from "./pages/PrivacyPolicyPage";
import TermsPage from "./pages/TermsPage";
import NotFoundPage from "./pages/NotFoundPage";
import MultiplayerPage from "./pages/MultiplayerPage";
import MultiplayerRoomPage from "./pages/MultiplayerRoomPage";
import LearningApp from "./learning/LearningApp";
import UrduLearningApp from "./learning/urdu/UrduLearningApp";
import { useAuthStore } from "./stores/authStore";
import { useSettingsStore } from "./stores/settingsStore";
import { getAccessToken } from "./api/client";
import { isGameRoute } from "./config/gameRoutes";
import PublicLayout from "./layouts/PublicLayout";
import MultiplayerLayout from "./layouts/MultiplayerLayout";
import StudyLayout from "./layouts/StudyLayout";
import TestPageFooter from "./components/TestPageFooter";
import { useGlassReflection } from "./components/liquid-glass/useGlassReflection";
import SplashScreen, { shouldShowSplashForPath } from "./components/SplashScreen";
import ReleaseHistoryPage from "./pages/ReleaseHistoryPage";
import { ReleaseUpdatesProvider } from "./components/releases/ReleaseUpdatesProvider";

const GamesPage = lazy(() => import("./pages/GamesPage"));
const GameShell = lazy(() => import("./games/components/GameShell"));
const StickRushPage = lazy(() => import("./games/stick-rush"));
const ThreeCombatPage = lazy(() => import("./games/three-combat"));
const CarRacePage = lazy(() => import("./games/car-race/CarRacePage"));
const BubbleTroublePage = lazy(() => import("./games/bubble-trouble"));
const TypingCricketPage = lazy(() => import("./games/typing-cricket"));
const TacticalType3DPage = lazy(() => import("./games/tactical-type-3d"));
const GameLayout = lazy(() => import("./games/components/GameLayout"));
const WordStackPage = lazy(() =>
  import("./games/components/ArcadeTypingGames").then((module) => ({ default: module.WordStackPage }))
);
const BalloonPopPage = lazy(() =>
  import("./games/components/ArcadeTypingGames").then((module) => ({ default: module.BalloonPopPage }))
);
const CipherBreakerPage = lazy(() =>
  import("./games/components/ArcadeTypingGames").then((module) => ({ default: module.CipherBreakerPage }))
);

function PageLoader() {
  return (
    <div className="centred-note" role="status" aria-live="polite">
      <video
        src="/eyertype-assets/animations/Keyboard.webm"
        autoPlay
        loop
        muted
        playsInline
        style={{ width: 64, height: 64, objectFit: "contain" }}
      />
      <span>Loading…</span>
    </div>
  );
}

/** Suspense wrapper for the lazily-loaded game routes. */
function lazyRoute(node: React.ReactNode) {
  return <Suspense fallback={<PageLoader />}>{node}</Suspense>;
}

export default function App() {
  const { fetchMe, initialized } = useAuthStore();
  const loadSettings = useSettingsStore((s) => s.load);
  const selectedTheme = useSettingsStore((s) => s.settings.theme);
  const [showSplash, setShowSplash] = useState(() =>
    shouldShowSplashForPath(window.location.pathname),
  );
  // Keep the app shell unmounted while the 3D intro owns the screen. Mounting
  // it at handoff gives the fade real content to reveal and stops the site's
  // own animations and textures from competing with WebGL for frame time.
  const [siteMounted, setSiteMounted] = useState(() => !showSplash);
  const prepareSite = useCallback(() => setSiteMounted(true), []);
  const completeSplash = useCallback(() => {
    setSiteMounted(true);
    setShowSplash(false);
  }, []);
  /** Guards the boot effect against React StrictMode's double invocation. */
  const bootedRef = useRef(false);
  /** Cursor-following specular reflection on glass panels (visual only). */
  useGlassReflection();

  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;

    // Only ask who the user is when there is a token to ask with. Without this
    // a signed-out visitor triggers a guaranteed 401 on every page load.
    if (getAccessToken()) {
      void fetchMe();
    } else {
      useAuthStore.setState({ initialized: true });
    }
    void loadSettings();
  }, [fetchMe, loadSettings]);

  useEffect(() => {
    if (selectedTheme !== "system" || typeof window.matchMedia !== "function") {
      return;
    }

    const preference = window.matchMedia("(prefers-color-scheme: light)");
    const updateTheme = () => useSettingsStore.getState().apply();
    preference.addEventListener("change", updateTheme);
    return () => preference.removeEventListener("change", updateTheme);
  }, [selectedTheme]);

  return (
    <AdProvider>
      {siteMounted ? (
        initialized ? (
          <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <VerifyEmailGate />
            <AdManager>
              <ReleaseUpdatesProvider>
                <AppShell />
              </ReleaseUpdatesProvider>
            </AdManager>
          </BrowserRouter>
        ) : (
          <PageLoader />
        )
      ) : null}
      {showSplash && (
        <SplashScreen onComplete={completeSplash} onPrepareSite={prepareSite} />
      )}
    </AdProvider>
  );
}

/**
 * The shell.
 *
 * The public information routes live outside the application shell entirely:
 * they get `PublicLayout` (glass navbar, shared background, minimal footer)
 * and never render `AdLayout`, the app navbar or the app footer.
 * Every other route keeps the existing application chrome.
 */
function AppShell() {
  const { pathname } = useLocation();
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const isAuthRoute = [
    "/login",
    "/register",
    "/verify-email",
    "/resend-verification",
    "/forgot-password",
    "/reset-password",
  ].includes(normalized);
  const isPublic =
    normalized === "/" ||
    normalized === "/about" ||
    normalized === "/contact" ||
    normalized === "/privacy" ||
    normalized === "/terms" ||
    normalized === "/whats-new";

  if (isPublic) {
    return (
      <Routes>
        <Route element={<PublicLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/privacy" element={<PrivacyPolicyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/whats-new" element={<ReleaseHistoryPage />} />
        </Route>
      </Routes>
    );
  }

  if (isAuthRoute) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/verify-email" element={<VerifyEmailPage />} />
        <Route path="/resend-verification" element={<VerifyEmailPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
      </Routes>
    );
  }

  const inGame = isGameRoute(pathname);
  const isTestPage = normalized === "/test";

  return (
    <div className="app-shell" data-game={inGame ? "true" : undefined}>
      {!inGame && !isAuthRoute && <GlassNavbar />}

      {/*
        `AdLayout` renders the `<main>` outlet itself, plus whatever ad space
        the current route is allowed. Keeping it in one place is what stops
        every page growing its own ad markup; see `components/ads/AdLayout`.
      */}
      <AdLayout>
        <Routes>
          <Route
            path="/test"
            element={
              <StudyLayout>
                <TestPage />
              </StudyLayout>
            }
          />
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/profile/:username" element={<ProfilePage />} />
          <Route path="/history" element={<HistoryPage />} />
          <Route path="/achievements" element={<AchievementsPage />} />
          {/* One socket for the lobby and every room route beneath it. */}
          <Route path="/multiplayer" element={<MultiplayerLayout />}>
            <Route index element={<MultiplayerPage />} />
            {/* Invite link target: /multiplayer/room/:id */}
            <Route path="room/:roomId" element={<MultiplayerRoomPage />} />
          </Route>
          <Route path="/settings" element={<SettingsPage />} />
          <Route
            path="/learn"
            element={
              <StudyLayout>
                <LearningApp />
              </StudyLayout>
            }
          />
          <Route
            path="/learn/urdu"
            element={
              <StudyLayout>
                <UrduLearningApp />
              </StudyLayout>
            }
          />
          <Route path="/games" element={lazyRoute(<GamesPage />)} />
          <Route
            path="/games/stick-rush"
            element={lazyRoute(<GameLayout><StickRushPage /></GameLayout>)}
          />
          <Route
            path="/games/3d-combat"
            element={lazyRoute(<GameLayout><ThreeCombatPage /></GameLayout>)}
          />
          {/*
            Car race has its own lobby and race pages, so both routes are
            declared before `/games/:gameId` — React Router matches in order,
            and the catch-all would otherwise swallow them.
          */}
          {/*
            Car race has its own lobby and race pages, so both routes are
            declared before `/games/:gameId` — React Router matches in order,
            and the catch-all would otherwise swallow them.

            The lobby and the race are now the same screen: the game opens on
            its mode selector, and the race takes over the same route when the
            player presses Start. `/games/car-race/race` is the deep link for a
            race that is already under way.
          */}
          <Route
            path="/games/car-race"
            element={lazyRoute(<GameLayout><CarRacePage /></GameLayout>)}
          />
          <Route
            path="/games/car-race/race"
            element={lazyRoute(<GameLayout><CarRacePage /></GameLayout>)}
          />
          {/*
            Typing Bubble Trouble is a canvas game with its own page, like the
            three above. It is declared before `/games/:gameId` so the generic
            shell does not swallow it.
          */}
          <Route
            path="/games/bubble-trouble"
            element={lazyRoute(<GameLayout><BubbleTroublePage /></GameLayout>)}
          />
          {/*
            Typing Cricket owns the whole viewport too, so it is declared
            before the generic `/games/:gameId` shell.
          */}
          <Route
            path="/games/typing-cricket"
            element={lazyRoute(<GameLayout><TypingCricketPage /></GameLayout>)}
          />
          {/*
            Tactical Type 3D is a full-viewport 3D game with its own menu,
            mission select and results, so it sits before the generic shell.
          */}
          <Route
            path="/games/tactical-type-3d"
            element={lazyRoute(<GameLayout><TacticalType3DPage /></GameLayout>)}
          />
          <Route
            path="/games/word-stack"
            element={lazyRoute(<GameLayout><WordStackPage /></GameLayout>)}
          />
          <Route
            path="/games/balloon-pop"
            element={lazyRoute(<GameLayout><BalloonPopPage /></GameLayout>)}
          />
          <Route
            path="/games/cipher-breaker"
            element={lazyRoute(<GameLayout><CipherBreakerPage /></GameLayout>)}
          />
          <Route
            path="/games/:gameId"
            element={lazyRoute(<GameLayout><GameShell /></GameLayout>)}
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AdLayout>

      {!inGame &&
        (isTestPage ? <TestPageFooter /> : <AppFooter />)}
    </div>
  );
}
