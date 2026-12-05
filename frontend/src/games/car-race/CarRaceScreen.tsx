/**
 * The race itself: `/games/car-race/race`.
 *
 * ## Two paths, one screen
 *
 * `mode=solo` runs the whole race in the browser, with the opponents
 * simulated by the same shared module the server runs. `mode=friends` and
 * `mode=random` are real rooms on the race server, with real opponents and
 * real progress. A multiplayer race that cannot reach the server says so — it
 * does not quietly become a race against a bot.
 *
 * ## The race does not start by itself
 *
 * The screen opens on a countdown. The clock does not run, the bots do not
 * move and the typing is locked until it reaches GO.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { DIFFICULTIES } from "@shared/bots.js";
import { Button } from "../../components/ui";
import CarRaceView from "./CarRaceView";
import CarRaceResults from "./CarRaceResults";
import RaceWaiting from "./RaceWaiting";
import { useSoloRace } from "./useSoloRace";
import { useCarRaceRoom } from "./useCarRaceRoom";
import { useCarRaceStore, averageWpm, refreshAverageWpm } from "./carRaceStore";
import { useMultiplayerStore } from "../../stores/multiplayerStore";
import { useAuthStore } from "../../stores/authStore";
import { normaliseRoomCode } from "./roomCode";
import type {
  CarLanguage,
  CarStanding,
  CarStopOnError,
  BotDifficulty,
} from "./types";
import {
  CAR_DEFAULT_DURATION,
  CAR_DEFAULT_STOP_ON_ERROR,
  CAR_DEFAULT_TEXT_LENGTH,
  CAR_MAX_CARS,
} from "./types";

export default function CarRaceScreen() {
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const nickname = useMultiplayerStore((s) => s.nickname) || "Racer";
  const selectedSkin = useCarRaceStore((s) => s.selected);
  const authUser = useAuthStore((s) => s.user);

  const [paused, setPaused] = useState(false);
  const [soloKey, setSoloKey] = useState(0);

  /* ── The settings, from the deep link ─────────────────────── */

  const raceMode = params.get("mode");

  const [botCount, setBotCount] = useState(3);
  const [difficulty, setDifficulty] = useState<BotDifficulty>("medium");
  const [wordCount, setWordCount] = useState(CAR_DEFAULT_TEXT_LENGTH);
  const [duration, setDuration] = useState(CAR_DEFAULT_DURATION);
  const [language, setLanguage] = useState<CarLanguage>("en");
  const [stopOnError, setStopOnError] = useState<CarStopOnError>(
    CAR_DEFAULT_STOP_ON_ERROR,
  );
  const [allowBots, setAllowBots] = useState(true);

  /*
   * The settings of a race that was started from a link.
   *
   * `/games/car-race/race?mode=solo&…` carries everything the race needs, so
   * a link to a race is a race that plays the same way for whoever opens it —
   * and a refresh does not quietly change the rules.
   */
  useEffect(() => {
    const bots = Number(params.get("bots"));
    if (Number.isFinite(bots) && bots >= 0) {
      setBotCount(params.get("practice") === "1" ? 0 : bots);
    }

    const diff = params.get("difficulty");
    if (diff && diff in DIFFICULTIES) setDifficulty(diff as BotDifficulty);

    const words = Number(params.get("words"));
    if (Number.isFinite(words) && words > 0) setWordCount(words);

    const dur = Number(params.get("duration"));
    if (Number.isFinite(dur) && dur > 0) setDuration(dur);

    const lang = params.get("lang");
    if (lang === "en" || lang === "ur") setLanguage(lang);

    const rule = params.get("stopOnError");
    if (rule === "letter" || rule === "word" || rule === "off") {
      setStopOnError(rule);
    }

    const botsAllowed = params.get("bots");
    setAllowBots(botsAllowed !== "0");
  }, [params]);

  /* ── Average WPM, for the "match my average" difficulty ─────── */

  const [avgWpm, setAvgWpm] = useState(0);

  useEffect(() => {
    let live = true;
    setAvgWpm(averageWpm());
    if (!authUser) return;
    void refreshAverageWpm().then((value) => {
      if (live) setAvgWpm(value);
    });
    return () => {
      live = false;
    };
  }, [authUser]);

  /* ── The solo path ─────────────────────────────────────────── */

  /*
   * It is always mounted, so the bots and the passage exist the moment the
   * screen appears and the countdown can start without a round trip. In
   * multiplayer the solo path is idle: its race never starts, because the
   * server owns the clock there.
   */
  const solo = useSoloRace(
    useMemo(
      () => ({
        nickname,
        skin: selectedSkin,
        /* A practice run has no opponents at all. */
        botCount: Math.max(0, Math.min(CAR_MAX_CARS - 1, botCount)),
        difficulty,
        playerAvgWpm: avgWpm,
        language,
        duration,
        wordCount,
        stopOnError,
      }),
      [nickname, selectedSkin, botCount, difficulty, avgWpm, language, duration, wordCount, stopOnError],
    ),
  );

  const room = useCarRaceRoom(nickname);

  /* ── The room handshake ────────────────────────────────────── */

  const { create, join, quickMatch, playAgain, startRace: hostStart, reportProgress } = room;

  const wantedCreate = params.get("create") === "1";
  const wantedRoomName = params.get("name") ?? undefined;
  const wantedPrivacy = params.get("privacy") ?? "link";
  const wantedPassword = params.get("pw") ?? null;
  const wantedMax = Math.min(
    CAR_MAX_CARS,
    Number(params.get("max")) || CAR_MAX_CARS,
  );
  const wantedJoinCode = params.get("room");
  const wantedMode = params.get("mode");

  const joinCodeFromUrl = wantedJoinCode ? normaliseRoomCode(wantedJoinCode) : null;

  const sentRef = useRef<string | null>(null);

  useEffect(() => {
    /*
     * Wait for the socket.
     *
     * The socket drops anything sent before it is open, so a join fired on
     * mount would vanish silently and the player would sit in "Joining the
     * race…" for ever. The handshake waits for the connection instead.
     */
    if (!room.online) return;

    const handshake = wantedCreate
      ? `create:${wantedRoomName ?? ""}:${wantedPrivacy}:${wantedMax}`
      : joinCodeFromUrl
        ? `join:${joinCodeFromUrl}`
        : wantedMode === "random"
          ? "quick"
          : null;

    if (!handshake || sentRef.current === handshake) return;
    sentRef.current = handshake;

    if (handshake.startsWith("create:")) {
      create({
        roomName: wantedRoomName,
        privacy: wantedPrivacy as never,
        password: wantedPassword,
        language,
        duration,
        wordCount,
        maxPlayers: wantedMax,
        allowBots,
        stopOnError,
      });
      return;
    }

    if (handshake.startsWith("join:")) {
      join(joinCodeFromUrl!);
      return;
    }

    quickMatch({ language, allowBots });
  }, [
    room.online,
    wantedCreate,
    wantedRoomName,
    wantedPrivacy,
    wantedMax,
    joinCodeFromUrl,
    wantedMode,
    create,
    join,
    quickMatch,
    language,
    duration,
    wordCount,
    allowBots,
    stopOnError,
  ]);

  /* ── Restart ───────────────────────────────────────────────── */

  const restart = useCallback(() => {
    setPaused(false);
    if (raceMode === "friends" || raceMode === "random") {
      playAgain();
      return;
    }
    /*
     * The solo race is rebuilt: the key gives the race screen a fresh typing
     * engine, and the reset puts the field back on the start line.
     */
    setSoloKey((n) => n + 1);
    solo.reset();
  }, [raceMode, playAgain, solo]);

  const backToGarage = useCallback(() => {
    navigate("/games/car-race");
  }, [navigate]);

  /* ── The multiplayer path ──────────────────────────────────── */

  if (raceMode === "friends" || raceMode === "random") {
    if (!room.online) {
      return (
        <div className="crk-setup">
          <p className="crk-setup-warn" role="alert">
            Multiplayer needs the race server. Start it with <code>npm start</code>{" "}
            in <code>/server</code>, then try again — or race a bot, which runs
            here in the browser.
          </p>
          <div className="crk-setup-actions">
            <Button variant="primary" onClick={backToGarage}>
              Back to the garage
            </Button>
            <Button
              variant="secondary"
              onClick={() => {
                navigate("/games/car-race/race?mode=solo&bots=3&difficulty=medium");
              }}
            >
              Race a bot instead
            </Button>
          </div>
        </div>
      );
    }

    if (room.error) {
      return (
        <div className="crk-setup">
          <p className="crk-setup-warn" role="alert">
            {room.error.message}
          </p>
          <div className="crk-setup-actions">
            <Button variant="primary" onClick={backToGarage}>
              Back to the garage
            </Button>
          </div>
        </div>
      );
    }

    if (!room.room) {
      return (
        <div className="crk-setup">
          <p className="crk-setup-note" role="status">
            Joining the race…
          </p>
          <div className="crk-setup-actions">
            <Button variant="secondary" onClick={backToGarage}>
              Cancel
            </Button>
          </div>
        </div>
      );
    }

    /*
     * The room, before the race opens.
     *
     * The code, the invite link and the grid are all here, because a room
     * nobody can join is not a room. The host starts the race; everybody else
     * waits for them.
     */
    if (!room.race || room.race.state === "waiting") {
      return (
        <RaceWaiting
          name={room.room.name}
          code={room.room.id}
          invitePath={room.invitePath}
          players={room.players}
          maxPlayers={room.room.maxPlayers}
          isHost={room.isHost}
          onStart={hostStart}
          onLeave={() => {
            room.leave();
            backToGarage();
          }}
          modeLabel={raceMode === "random" ? "Multiplayer · random match" : "Multiplayer"}
        />
      );
    }

    return (
      <CarRaceView
        text={room.race.text}
        players={room.players}
        selfId={room.selfId ?? ""}
        language={room.race.language}
        durationSeconds={room.race.durationSeconds}
        state={room.race.state}
        countdownSec={room.countdownSec}
        countdownSource="server"
        elapsedMs={room.elapsedMs}
        isHost={room.isHost}
        onStart={hostStart}
        onBack={backToGarage}
        onFinished={() => {
          /* The server closes the race and sends the results. */
        }}
        onProgress={reportProgress}
        title={room.room.name}
        modeLabel={raceMode === "random" ? "Multiplayer · random match" : "Multiplayer"}
        maxPlayers={room.room.maxPlayers}
        stopOnError={room.race.stopOnError}
        pauseUnavailable="A multiplayer race cannot be paused — the race server runs the clock for everyone."
      >
        {room.results && (
          <CarRaceResults
            standings={room.results as CarStanding[]}
            selfId={room.selfId ?? ""}
            onRaceAgain={restart}
            onChangeMode={backToGarage}
            raceId={`room-${room.room?.id ?? "unknown"}`}
            totalChars={room.race?.text.length ?? 0}
          />
        )}
      </CarRaceView>
    );
  }

  /* ── The solo path ─────────────────────────────────────────── */

  const soloStandings = buildSoloStandings(solo.players);
  const isPractice = botCount === 0;

  return (
    <CarRaceView
      key={soloKey}
      text={solo.text}
      players={solo.players}
      selfId={solo.meId}
      language={language}
      durationSeconds={duration}
      state={solo.phase}
      countdownSec={0}
      countdownSource="local"
      onCountdownGo={solo.start}
      elapsedMs={solo.elapsedMs}
      onBack={backToGarage}
      onFinished={() => undefined}
      onProgress={solo.reportSelf}
      title="Type Racer"
      modeLabel={
        isPractice
          ? "Practice"
          : `VS bot · ${botCount} opponent${botCount === 1 ? "" : "s"}`
      }
      maxPlayers={botCount + 1}
      stopOnError={stopOnError}
      paused={paused}
      onPause={() => setPaused((v) => !v)}
    >
      <CarRaceResults
        standings={soloStandings}
        selfId={solo.meId}
        onRaceAgain={restart}
        onChangeMode={backToGarage}
        raceId={`solo-${soloKey}`}
        totalChars={solo.text.length}
      />
    </CarRaceView>
  );
}

/**
 * Ranks a finished solo field.
 *
 * Mirrors the server's `standings` ordering exactly — finishers by time, then
 * everyone else by progress, then WPM — so the two paths cannot produce
 * different results from the same race.
 */
function buildSoloStandings(
  players: ReturnType<typeof useSoloRace>["players"],
): CarStanding[] {
  const rows: CarStanding[] = players.map((p) => ({
    ...p,
    rank: 0,
    finishTimeMs: p.finished ? (p.finishTimeMs ?? null) : null,
  }));

  rows.sort((a, b) => {
    if (a.finished !== b.finished) return a.finished ? -1 : 1;

    if (a.finished && b.finished) {
      const at = a.finishTimeMs ?? 0;
      const bt = b.finishTimeMs ?? 0;
      if (at !== bt) return at - bt;
    }

    if (b.progress !== a.progress) return b.progress - a.progress;
    return b.wpm - a.wpm;
  });

  rows.forEach((r, i) => {
    r.rank = i + 1;
  });

  return rows;
}

export { useSoloRace };
