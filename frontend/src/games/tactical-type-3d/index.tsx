import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { useNavigate } from "react-router-dom";
import type { Checkpoint, Screen } from "./game/types";
import { GameEngine } from "./game/GameEngine";
import { useTacticalStore } from "./state/useTacticalStore";
import { tacticalAudio } from "./audio";
import { GameCanvas, MenuCanvas } from "./scene/GameCanvas";
import { WorldOverlay } from "./scene/WorldOverlay";
import { GameHUD } from "./components/GameHUD";
import { MainMenu } from "./components/MainMenu";
import { LevelSelect } from "./components/LevelSelect";
import { StatsScreen } from "./components/StatsScreen";
import { SettingsScreen } from "./components/SettingsScreen";
import { PauseScreen } from "./components/PauseScreen";
import { ResultScreen } from "./components/ResultScreen";
import "./tactical.css";

/*
 * The page owns three things the simulation cannot: the engine's lifetime, the
 * canvas mount, and the AudioContext handshake.
 *
 *   - One engine exists only while a run is on screen. Leaving for the menu,
 *     the mission list or the results disposes it, which empties the entity
 *     arrays and stops the audio beds.
 *   - The canvas is keyed by run so restarting a level rebuilds every scene
 *     component instead of trying to re-home an old one.
 *   - Audio is unlocked from the first real gesture. Until then the AudioManager
 *     has no graph at all, which is the only reliable way to satisfy browser
 *     autoplay policy.
 */

const DEFAULT_ACCENT = "#43C0B1";

export default function TacticalType3DPage() {
  const navigate = useNavigate();
  const screen = useTacticalStore((state) => state.screen);
  const settings = useTacticalStore((state) => state.settings);

  const [engine, setEngine] = useState<GameEngine | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const [runKey, setRunKey] = useState(0);

  /* Volume and quality changes reach the audio graph immediately. */
  useEffect(() => {
    tacticalAudio.setSettings(settings);
  }, [settings]);

  /* ── Audio handshake ─────────────────────────────────────────────────── */

  useEffect(() => {
    const unlock = () => {
      const wasReady = tacticalAudio.ready;
      tacticalAudio.unlock(useTacticalStore.getState().settings);
      if (wasReady || !tacticalAudio.ready) return;
      useTacticalStore.getState().setAudioReady(true);
      const run = engineRef.current;
      if (run) {
        run.onAudioUnlocked();
      } else {
        tacticalAudio.startAmbient("menu");
        tacticalAudio.startMusic(0);
      }
    };

    window.addEventListener("pointerdown", unlock, { passive: true });
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  /* ── Run lifecycle ───────────────────────────────────────────────────── */

  const startRun = useCallback((levelId: number, checkpoint: Checkpoint | null) => {
    const state = useTacticalStore.getState();
    const previous = engineRef.current;
    engineRef.current = null;
    previous?.dispose();

    state.resetSession();
    const next = new GameEngine(levelId, checkpoint, tacticalAudio);
    engineRef.current = next;
    setEngine(next);
    setRunKey((key) => key + 1);
    state.setScreen("playing");
    next.start();
  }, []);

  const stopRun = useCallback((nextScreen: Screen) => {
    const current = engineRef.current;
    engineRef.current = null;
    current?.dispose();
    setEngine(null);

    const state = useTacticalStore.getState();
    state.setTarget(null);
    state.setAltTargets([]);
    state.setWaveBanner(null);
    state.setBossBanner(null);
    state.setSlowMo(false);
    state.setScreen(nextScreen);

    if (nextScreen === "menu" || nextScreen === "levels") {
      tacticalAudio.setDucked(false);
      tacticalAudio.startAmbient("menu");
      tacticalAudio.setMusicIntensity(0);
      tacticalAudio.startMusic(0);
    }
  }, []);

  const pauseRun = useCallback(() => {
    const run = engineRef.current;
    if (!run || useTacticalStore.getState().screen !== "playing") return;
    tacticalAudio.uiClick();
    run.pause();
    useTacticalStore.getState().setScreen("paused");
  }, []);

  const resumeRun = useCallback(() => {
    const run = engineRef.current;
    if (!run) return;
    run.resume();
    tacticalAudio.uiClick();
    useTacticalStore.getState().setScreen("playing");
  }, []);

  const restartFromCheckpoint = useCallback(() => {
    const run = engineRef.current;
    const checkpoint = useTacticalStore.getState().checkpoint;
    const levelId = run?.level.id ?? checkpoint?.levelId ?? 1;
    const cp =
      checkpoint && checkpoint.levelId === levelId ? checkpoint : null;
    startRun(levelId, cp);
  }, [startRun]);

  const restartLevel = useCallback(() => {
    const run = engineRef.current;
    const checkpoint = useTacticalStore.getState().checkpoint;
    const levelId = run?.level.id ?? checkpoint?.levelId ?? 1;
    startRun(levelId, null);
  }, [startRun]);

  const retryCheckpoint = useCallback(() => {
    const summary = useTacticalStore.getState().result;
    const checkpoint = useTacticalStore.getState().checkpoint;
    const levelId = summary?.levelId ?? engineRef.current?.level.id ?? 1;
    const cp =
      checkpoint && checkpoint.levelId === levelId ? checkpoint : null;
    startRun(levelId, cp);
  }, [startRun]);

  const replayMission = useCallback(() => {
    const summary = useTacticalStore.getState().result;
    if (!summary) return;
    startRun(summary.levelId, null);
  }, [startRun]);

  const nextMission = useCallback(() => {
    const summary = useTacticalStore.getState().result;
    if (!summary || summary.levelId >= 5) return;
    startRun(summary.levelId + 1, null);
  }, [startRun]);

  /* ── Teardown ────────────────────────────────────────────────────────── */

  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
      tacticalAudio.suspend();
      const state = useTacticalStore.getState();
      state.setAudioReady(false);
      state.setScreen("menu");
      state.setTarget(null);
      state.setAltTargets([]);
      state.setWaveBanner(null);
      state.setBossBanner(null);
      state.setSlowMo(false);
    };
  }, []);

  /* ── Render ──────────────────────────────────────────────────────────── */

  const accent = engine ? engine.level.theme.uiAccent : DEFAULT_ACCENT;
  const showWorld = engine !== null || screen === "menu";
  const playing = engine !== null && screen === "playing";

  return (
    <div
      className="tt-root"
      data-contrast={settings.highContrast ? "true" : undefined}
      data-screen={screen}
      style={{ "--tt-accent": accent } as CSSProperties}
    >
      {showWorld && (
        <div className="tt-world">
          {engine ? (
            <GameCanvas
              key={runKey}
              engine={engine}
              quality={settings.quality}
            />
          ) : (
            <MenuCanvas quality={settings.quality} />
          )}
        </div>
      )}

      {playing && engine && (
        <>
          <WorldOverlay engine={engine} />
          <GameHUD engine={engine} onPause={pauseRun} />
        </>
      )}

      {screen === "menu" && (
        <MainMenu
          onDeploy={() => useTacticalStore.getState().setScreen("levels")}
          onContinue={() => {
            const checkpoint = useTacticalStore.getState().checkpoint;
            if (checkpoint) startRun(checkpoint.levelId, checkpoint);
          }}
          onStats={() => useTacticalStore.getState().setScreen("stats")}
          onSettings={() => useTacticalStore.getState().setScreen("settings")}
          onBack={() => navigate("/games")}
        />
      )}

      {screen === "levels" && (
        <LevelSelect
          onBack={() => useTacticalStore.getState().setScreen("menu")}
          onDeploy={startRun}
        />
      )}

      {screen === "stats" && (
        <StatsScreen
          onBack={() => useTacticalStore.getState().setScreen("menu")}
        />
      )}

      {screen === "settings" && (
        <SettingsScreen
          onBack={() => useTacticalStore.getState().setScreen("menu")}
        />
      )}

      {screen === "paused" && (
        <PauseScreen
          onResume={resumeRun}
          onRestart={restartFromCheckpoint}
          onAbandon={() => stopRun("menu")}
        />
      )}

      {(screen === "gameover" || screen === "complete") && (
        <ResultScreen
          onNext={nextMission}
          onReplay={replayMission}
          onRetry={retryCheckpoint}
          onRestartLevel={restartLevel}
          onLevels={() => stopRun("levels")}
        />
      )}

      <div className="tt-scanlines" aria-hidden />
    </div>
  );
}
