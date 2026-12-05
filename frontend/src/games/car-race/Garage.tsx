/**
 * The garage.
 *
 * ## The first screen of the game
 *
 * The race used to start the moment the game opened. It does not any more:
 * the game opens on the garage, the garage is where the car is chosen and
 * where the mode is picked, and the race only begins when the player presses
 * **Start Race**.
 *
 * ## Three doors
 *
 *   - **My Cars** — the cars the player owns, and the one they drive;
 *   - **Car Shop** — every car, with the price of a premium one and the
 *     requirement of a locked one;
 *   - **Race** — the mode and the settings that go with it.
 *
 * ## The shop is real
 *
 * The balance is the game's own: credits, earned by racing and spent here.
 * A car the player already owns cannot be bought again, and a car they cannot
 * afford cannot be bought at all — the button says so rather than failing
 * silently. Everything is persisted by the car-race store, so a purchase
 * survives a refresh.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowLeft, Coins, Play } from "lucide-react";
import { Button } from "../../components/ui";
import { CarImage } from "./CarImage";
import { CarGrid } from "./CarGrid";
import RaceSetupPanel from "./RaceSetupPanel";
import CreateRoomDialog from "./CreateRoomDialog";
import { carRaceSound } from "./carRaceSound";
import { useCarRaceStore } from "./carRaceStore";
import { CAR_SKINS, getSkin, isUnlocked, type CarSkin } from "./carSkins";
import { useMultiplayerStore } from "../../stores/multiplayerStore";
import { isValidNickname, sanitizeNickname } from "../../lib/raceNickname";
import {
  CAR_DEFAULT_DURATION,
  CAR_DEFAULT_STOP_ON_ERROR,
  CAR_DEFAULT_TEXT_LENGTH,
  CAR_MAX_CARS,
  type BotDifficulty,
  type CarLanguage,
  type CarRaceMode,
  type CarStopOnError,
} from "./types";

type GarageTab = "cars" | "shop" | "race";

const TABS: Array<{ id: GarageTab; label: string }> = [
  { id: "cars", label: "My Cars" },
  { id: "shop", label: "Car Shop" },
  { id: "race", label: "Race" },
];

export interface GarageProps {
  /** Leaves the garage and goes back to the games list. */
  onExit: () => void;
  /** True when the race server is connected. Only multiplayer needs it. */
  online: boolean;
  /**
   * The tab to open on.
   *
   * Read from the URL, so the shop and the setup can be linked to directly.
   */
  initialTab?: GarageTab;
}

export default function Garage({ onExit, online, initialTab = "cars" }: GarageProps) {
  const navigate = useNavigate();

  /* ── The store ─────────────────────────────────────────────── */

  const selected = useCarRaceStore((s) => s.selected);
  const credits = useCarRaceStore((s) => s.credits);
  const unlocked = useCarRaceStore((s) => s.unlocked);
  const bought = useCarRaceStore((s) => s.owned);
  const races = useCarRaceStore((s) => s.races);
  const wins = useCarRaceStore((s) => s.wins);
  const bestWpm = useCarRaceStore((s) => s.bestWpm);
  const lastSettings = useCarRaceStore((s) => s.lastSettings);
  const equipCar = useCarRaceStore((s) => s.equipCar);
  const buyCar = useCarRaceStore((s) => s.buyCar);
  const setLastSettings = useCarRaceStore((s) => s.setLastSettings);

  const nickname = useMultiplayerStore((s) => s.nickname);
  const setNickname = useMultiplayerStore((s) => s.setNickname);

  /* ── The tabs ──────────────────────────────────────────────── */

  const [tab, setTab] = useState<GarageTab>(initialTab);
  const [message, setMessage] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  /* ── The settings ──────────────────────────────────────────── */

  const [mode, setMode] = useState<CarRaceMode>("bot");
  const [botCount, setBotCount] = useState(3);
  const [difficulty, setDifficulty] = useState<BotDifficulty>("medium");
  const [wordCount, setWordCount] = useState(CAR_DEFAULT_TEXT_LENGTH);
  const [duration, setDuration] = useState(CAR_DEFAULT_DURATION);
  const [language, setLanguage] = useState<CarLanguage>("en");
  const [stopOnError, setStopOnError] = useState<CarStopOnError>(
    CAR_DEFAULT_STOP_ON_ERROR,
  );
  const [allowBots, setAllowBots] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [draftNick, setDraftNick] = useState(nickname || "Racer");

  /*
   * The saved settings, so a second visit starts where the last one left off.
   *
   * Applied once, on the first render: the player is about to choose.
   */
  const appliedRef = useRef(false);
  useEffect(() => {
    if (appliedRef.current || !lastSettings) return;
    appliedRef.current = true;
    setBotCount(lastSettings.botCount);
    setDifficulty(lastSettings.difficulty);
    setWordCount(lastSettings.wordCount ?? CAR_DEFAULT_TEXT_LENGTH);
    setDuration(lastSettings.duration);
    setLanguage(lastSettings.language);
    setAllowBots(lastSettings.allowBots);
  }, [lastSettings]);

  useEffect(() => {
    setLastSettings({
      mode: mode === "multiplayer" ? "friends" : "bots",
      botCount,
      difficulty,
      wordCount,
      language,
      duration,
      allowBots,
    });
  }, [
    mode,
    botCount,
    difficulty,
    wordCount,
    language,
    duration,
    allowBots,
    setLastSettings,
  ]);

  /* ── Ownership ─────────────────────────────────────────────── */

  const progress = useMemo(
    () => ({ races, wins, bestWpm }),
    [races, wins, bestWpm],
  );

  /*
   * The cars the player owns.
   *
   * The same rule the store's `canDrive` uses: earned by racing, or bought.
   */
  const ownedIds = useMemo(() => {
    const set = new Set([...unlocked, ...bought]);
    return CAR_SKINS.filter(
      (skin) => set.has(skin.id) || isUnlocked(skin, progress),
    ).map((skin) => skin.id);
  }, [unlocked, bought, progress]);

  /** What a locked car takes to open. Null when it is not locked. */
  const requirementOf = useCallback(
    (skin: CarSkin): string | null => {
      if (ownedIds.includes(skin.id)) return null;
      if (skin.tier === "premium") return null;
      return skin.unlock?.label ?? null;
    },
    [ownedIds],
  );

  const myCars = useMemo(
    () => CAR_SKINS.filter((skin) => ownedIds.includes(skin.id)),
    [ownedIds],
  );

  const shopCars = useMemo(() => CAR_SKINS, []);

  const selectedSkin = getSkin(selected);

  /* ── Actions ───────────────────────────────────────────────── */

  const handleEquip = useCallback(
    (id: string) => {
      carRaceSound.unlock();
      carRaceSound.play("select");
      equipCar(id);
    },
    [equipCar],
  );

  const handleBuy = useCallback(
    (id: string) => {
      carRaceSound.unlock();
      const result = buyCar(id);
      if (result.ok) {
        carRaceSound.play("select");
        setMessage(`The ${getSkin(id).name} is yours. It is equipped.`);
        equipCar(id);
      } else {
        carRaceSound.play("click");
        setMessage(result.reason ?? "That purchase did not go through.");
      }
    },
    [buyCar, equipCar],
  );

  const commitNickname = (value: string) => {
    setDraftNick(value);
    const clean = sanitizeNickname(value);
    if (clean && clean !== nickname) setNickname(clean);
  };

  /** The query string every race route understands. */
  const raceQuery = useCallback(
    (extra: Record<string, string> = {}) => {
      const qs = new URLSearchParams({
        lang: language,
        duration: String(duration),
        words: String(wordCount),
        bots: allowBots ? "1" : "0",
        stopOnError,
        max: String(CAR_MAX_CARS),
        ...extra,
      });
      return qs;
    },
    [language, duration, wordCount, allowBots, stopOnError],
  );

  const startRace = useCallback(() => {
    carRaceSound.unlock();
    carRaceSound.play("click");

    if (mode === "multiplayer") {
      navigate(`/games/car-race/race?${raceQuery({ mode: "random" }).toString()}`);
      return;
    }

    const qs = raceQuery({
      mode: "solo",
      practice: mode === "practice" ? "1" : "0",
      bots: String(mode === "practice" ? 0 : botCount),
      difficulty,
    });
    navigate(`/games/car-race/race?${qs.toString()}`);
  }, [mode, raceQuery, navigate, botCount, difficulty]);

  const startMultiplayer = useCallback(
    (how: "create" | "quick" | "join") => {
      carRaceSound.unlock();
      carRaceSound.play("click");

      if (how === "create") {
        setCreateOpen(true);
        return;
      }
      if (how === "join") {
        const code = joinCode.trim().toUpperCase();
        if (code.length < 6) return;
        const qs = raceQuery({ mode: "friends", room: code });
        navigate(`/games/car-race/race?${qs.toString()}`);
        return;
      }
      const qs = raceQuery({ mode: "random" });
      navigate(`/games/car-race/race?${qs.toString()}`);
    },
    [joinCode, raceQuery, navigate],
  );

  const canStart = mode !== "multiplayer" || online;

  return (
    <div className="crk-garage">
      {/* ── The header ─────────────────────────────────────────── */}
      <header className="crk-garage-head">
        <button type="button" className="crk-garage-back" onClick={onExit}>
          <ArrowLeft size={14} aria-hidden="true" />
          Back to games
        </button>

        <div className="crk-garage-title-block">
          <h1 className="crk-garage-title">Type Racer</h1>
          <p className="crk-garage-sub">
            Pick a car, pick a mode, and type to drive.
          </p>
        </div>

        <div className="crk-garage-wallet" title="Credits earned by racing">
          <Coins size={15} aria-hidden="true" />
          <span className="crk-garage-credits">{credits.toLocaleString()}</span>
          <span className="crk-garage-credits-label">credits</span>
        </div>
      </header>

      <div className="crk-garage-body">
        {/* ── The preview ───────────────────────────────────────── */}
        <aside className="crk-garage-preview">
          <div className="crk-garage-preview-art">
            <CarImage
              skin={selectedSkin}
              size={190}
              premium={selectedSkin.tier === "premium"}
              title={selectedSkin.name}
            />
          </div>

          <h2 className="crk-garage-preview-name">{selectedSkin.name}</h2>

          <p className="crk-garage-preview-tier">
            {selectedSkin.tier === "premium" ? "Premium" : "Standard"} car
          </p>

          {ownedIds.includes(selectedSkin.id) ? (
            <p className="crk-garage-preview-state" data-owned="true">
              {selected === selectedSkin.id ? "Equipped" : "Owned"}
            </p>
          ) : (
            <p className="crk-garage-preview-state">
              {selectedSkin.price.toLocaleString()} credits
            </p>
          )}

          <div className="crk-garage-nick">
            <label className="crk-setup-label" htmlFor="crk-nick">
              Your name
            </label>
            <input
              id="crk-nick"
              className="input crk-setup-nick"
              value={draftNick}
              onChange={(e) => commitNickname(e.target.value.slice(0, 16))}
              placeholder="Your nickname"
              maxLength={16}
              spellCheck={false}
              autoComplete="off"
            />
          </div>

          <dl className="crk-garage-stats">
            <div>
              <dt>Races</dt>
              <dd>{races}</dd>
            </div>
            <div>
              <dt>Wins</dt>
              <dd>{wins}</dd>
            </div>
            <div>
              <dt>Best</dt>
              <dd>{bestWpm} wpm</dd>
            </div>
            <div>
              <dt>Cars</dt>
              <dd>
                {ownedIds.length}/{CAR_SKINS.length}
              </dd>
            </div>
          </dl>
        </aside>

        {/* ── The tabs and their panels ─────────────────────────── */}
        <section className="crk-garage-main">
          <div className="crk-garage-tabs" role="tablist" aria-label="Garage">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`crk-tab-${t.id}`}
                aria-selected={tab === t.id}
                aria-controls={`crk-panel-${t.id}`}
                className="crk-garage-tab"
                data-selected={tab === t.id ? "true" : undefined}
                onClick={() => {
                  carRaceSound.unlock();
                  setTab(t.id);
                }}
              >
                {t.label}
              </button>
            ))}
          </div>

          {message && (
            <p className="crk-garage-message" role="status">
              {message}
            </p>
          )}

          <div
            className="crk-garage-panel"
            role="tabpanel"
            id={`crk-panel-${tab}`}
            aria-labelledby={`crk-tab-${tab}`}
          >
            {tab === "cars" && (
              <CarGrid
                cars={myCars}
                equippedId={selected}
                ownedIds={ownedIds}
                credits={credits}
                requirementOf={requirementOf}
                onEquip={handleEquip}
                onBuy={handleBuy}
                emptyLabel="No cars yet — finish a race to earn one."
              />
            )}

            {tab === "shop" && (
              <CarGrid
                cars={shopCars}
                equippedId={selected}
                ownedIds={ownedIds}
                credits={credits}
                requirementOf={requirementOf}
                onEquip={handleEquip}
                onBuy={handleBuy}
              />
            )}

            {tab === "race" && (
              <RaceSetupPanel
                mode={mode}
                onMode={setMode}
                botCount={botCount}
                onBotCount={setBotCount}
                difficulty={difficulty}
                onDifficulty={setDifficulty}
                wordCount={wordCount}
                onWordCount={setWordCount}
                duration={duration}
                onDuration={setDuration}
                language={language}
                onLanguage={setLanguage}
                stopOnError={stopOnError}
                onStopOnError={setStopOnError}
                allowBots={allowBots}
                onAllowBots={setAllowBots}
                online={online}
                joinCode={joinCode}
                onJoinCode={setJoinCode}
                onJoin={() => startMultiplayer("join")}
                onQuickMatch={() => startMultiplayer("quick")}
                onCreateRoom={() => startMultiplayer("create")}
                canRace={isValidNickname(draftNick)}
              />
            )}
          </div>
        </section>
      </div>

      {/* ── The footer ──────────────────────────────────────────── */}
      <footer className="crk-garage-foot">
        <p className="crk-garage-foot-note">
          {mode === "multiplayer"
            ? online
              ? "Multiplayer needs the race server — you are connected."
              : "Multiplayer needs the race server. VS Bot and Practice run here in the browser."
            : `${getSkin(selected).name} is your car. The race starts when you press Start Race.`}
        </p>

        <Button
          variant="primary"
          onClick={startRace}
          disabled={!canStart}
          title={
            canStart ? undefined : "Multiplayer needs the race server"
          }
        >
          <Play size={15} aria-hidden="true" />
          Start Race
        </Button>
      </footer>

      {createOpen && (
        <CreateRoomDialog
          nickname={nickname || draftNick}
          defaults={{ language, duration, wordCount, allowBots, stopOnError }}
          onClose={() => setCreateOpen(false)}
          onCreate={(settings) => {
            setCreateOpen(false);
            const qs = raceQuery({
              mode: "friends",
              create: "1",
              privacy: settings.privacy,
            });
            if (settings.roomName) qs.set("name", settings.roomName);
            if (settings.privacy === "id" && settings.password) {
              qs.set("pw", settings.password);
            }
            navigate(`/games/car-race/race?${qs.toString()}`);
          }}
        />
      )}
    </div>
  );
}
