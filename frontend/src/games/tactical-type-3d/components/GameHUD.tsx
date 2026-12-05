import { useEffect, useState } from "react";
import { Crosshair, HeartPulse, Pause, Timer } from "lucide-react";
import type { GameEngine } from "../game/GameEngine";
import type { HudTarget } from "../game/types";
import { useTacticalStore } from "../state/useTacticalStore";
import type { AltTarget } from "../state/useTacticalStore";
import { num } from "./format";

/*
 * The in-frame HUD.
 *
 * Everything here reads the small snapshots the engine publishes through the
 * store (10 Hz for vitals, 8 Hz for the target, 5 Hz for radar). No entity is
 * touched from React, and the typing panel is keyed off the target snapshot,
 * which the engine refreshes on the same tick as the keystroke, so letters
 * appear without waiting for the next HUD pass.
 */

const MAX_PIPS = 12;

function isFormTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === "INPUT" ||
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    target.isContentEditable === true
  );
}

function healthClass(ratio: number): string {
  if (ratio <= 0.3) return "is-danger";
  if (ratio <= 0.6) return "is-warn";
  return "";
}

interface GameHUDProps {
  engine: GameEngine;
  onPause: () => void;
}

export function GameHUD({ engine, onPause }: GameHUDProps) {
  const hud = useTacticalStore((state) => state.hud);
  const target = useTacticalStore((state) => state.target);
  const altTargets = useTacticalStore((state) => state.altTargets);
  const notices = useTacticalStore((state) => state.notices);
  const settings = useTacticalStore((state) => state.settings);
  const slowMo = useTacticalStore((state) => state.slowMo);
  const hitPulse = useTacticalStore((state) => state.hitPulse);
  const errorPulse = useTacticalStore((state) => state.errorPulse);

  const hpRatio = hud.maxHp > 0 ? hud.hp / hud.maxHp : 0;
  const lowHp = hpRatio > 0 && hpRatio <= 0.3;

  /* ── Keyboard ───────────────────────────────────────────────────────────
     Letters are read on `keydown`, never inside the frame loop. Escape pauses;
     Space rolls; the arrows strafe; Backspace rewinds a letter. The letter P
     is deliberately *not* a pause shortcut — it is a letter words need. */
  useEffect(() => {
    const held = { left: false, right: false };

    const strafe = () => {
      engine.setStrafe(held.right ? 1 : held.left ? -1 : 0);
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (isFormTarget(event.target)) return;

      if (event.code === "Escape") {
        event.preventDefault();
        onPause();
        return;
      }
      if (event.code === "Space") {
        event.preventDefault();
        if (!event.repeat) engine.dodge();
        return;
      }
      if (event.code === "ArrowLeft" || event.code === "ArrowRight") {
        event.preventDefault();
        held[event.code === "ArrowLeft" ? "left" : "right"] = true;
        strafe();
        return;
      }
      if (event.code === "Backspace") {
        event.preventDefault();
        engine.backspace();
        return;
      }
      if (event.isComposing || event.repeat) return;
      if (/^[a-zA-Z]$/.test(event.key)) {
        engine.typeChar(event.key);
      }
    };

    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "ArrowLeft") held.left = false;
      else if (event.code === "ArrowRight") held.right = false;
      else return;
      strafe();
    };

    const onBlur = () => {
      held.left = false;
      held.right = false;
      engine.setStrafe(0);
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      engine.setStrafe(0);
    };
  }, [engine, onPause]);

  return (
    <div className="tt-hud">
      <div className="tt-hud-top">
        <OperatorCard />
        <MissionCard />
        <ScoreCard onPause={onPause} showFps={settings.showFps} />
      </div>

      <div />

      <div className="tt-hud-bottom">
        <WeaponCard />
        <TypingPanel
          target={target}
          altTargets={altTargets}
          errorPulse={errorPulse}
        />
        <SystemsCard />
      </div>

      <WaveBanner />
      <BossCinematic />
      <Notices notices={notices} />

      {hitPulse > 0 && <div key={`hit-${hitPulse}`} className="tt-hitflash" />}
      {lowHp && <div className="tt-lowhp" />}
      {slowMo && (
        <div className="tt-slowmo">
          <span>SLOW MOTION // FINISH</span>
        </div>
      )}
      {engine.phase === "victory" && <div className="tt-victory-mark" />}
    </div>
  );
}

/* ── Top left ──────────────────────────────────────────────────────────── */

function OperatorCard() {
  const hud = useTacticalStore((state) => state.hud);
  const hpRatio = hud.maxHp > 0 ? hud.hp / hud.maxHp : 0;

  return (
    <section className="tt-hud-card tt-operator" aria-label="Operator status">
      <div className="tt-operator-mark">
        <b>{String(hud.playerLevel).padStart(2, "0")}</b>
        <span>LVL</span>
      </div>
      <div className="tt-operator-body">
        <div className="tt-operator-head">
          <div style={{ minWidth: 0 }}>
            <p className="tt-label">OPERATOR</p>
            <h2 className="tt-callsign">{hud.callsign}</h2>
          </div>
          <span className="tt-chip">{hud.levelCodename}</span>
        </div>
        <div className="tt-hp-row">
          <HeartPulse size={13} />
          <div className="tt-hpbar">
            <i
              className={healthClass(hpRatio)}
              style={{ width: `${hpRatio * 100}%` }}
            />
          </div>
          <b>{hud.hp}</b>
          <small>/{hud.maxHp}</small>
        </div>
        <div className="tt-operator-sub">
          <span>
            WAVE {String(hud.wave).padStart(2, "0")}
            <em>/{String(hud.totalWaves).padStart(2, "0")}</em>
          </span>
          <span>{hud.waveName}</span>
          <span className="tt-xp-mini">
            XP {num(hud.xp)}/{num(hud.xpToNext)}
          </span>
        </div>
      </div>
    </section>
  );
}

/* ── Top centre ────────────────────────────────────────────────────────── */

function MissionCard() {
  const hud = useTacticalStore((state) => state.hud);
  const bossRatio =
    hud.bossMaxHealth > 0 ? hud.bossHealth / hud.bossMaxHealth : 0;

  return (
    <section className="tt-mission" aria-label="Mission status">
      <div className="tt-mission-head">
        <span>MISSION // {hud.levelName}</span>
        <b>{Math.round(hud.missionProgress)}%</b>
      </div>
      <h1 className="tt-mission-objective">{hud.objective}</h1>
      <div className="tt-mission-meta">
        <span>
          <Crosshair size={11} /> HOSTILES <b>{hud.remaining}</b>
        </span>
        <span>
          <Timer size={11} /> WAVE <b>{hud.wave}</b>/{hud.totalWaves}
        </span>
      </div>
      <div className="tt-progress">
        <i style={{ width: `${hud.missionProgress}%` }} />
      </div>

      {hud.bossActive && (
        <div className="tt-bossbar">
          <div className="tt-bossbar-head">
            <span>{hud.bossName}</span>
            <span className="tt-phase-pips">
              {Array.from({ length: hud.bossPhases }).map((_, index) => (
                <i
                  key={index}
                  className={index < hud.bossPhase ? "is-on" : ""}
                />
              ))}
            </span>
          </div>
          <div className="tt-bossbar-track">
            <i style={{ width: `${Math.max(0, bossRatio) * 100}%` }} />
          </div>
        </div>
      )}
    </section>
  );
}

/* ── Top right ─────────────────────────────────────────────────────────── */

function ScoreCard({ onPause, showFps }: { onPause: () => void; showFps: boolean }) {
  const hud = useTacticalStore((state) => state.hud);

  return (
    <section className="tt-hud-card tt-scorecard" aria-label="Run score">
      <div className="tt-score-top">
        <p className="tt-label">MISSION SCORE</p>
        <span className="tt-mult">x{hud.multiplier.toFixed(1)}</span>
      </div>
      <div className="tt-score-value">{num(hud.score)}</div>
      <div className="tt-score-grid">
        <div>
          <span>KILLS</span>
          <b>{hud.kills}</b>
        </div>
        <div>
          <span>WPM</span>
          <b>{hud.wpm}</b>
        </div>
        <div>
          <span>ACC</span>
          <b>{hud.accuracy.toFixed(1)}%</b>
        </div>
        <div>
          <span>COMBO</span>
          <b>{hud.combo}</b>
        </div>
      </div>
      <div className="tt-score-foot">
        <span className={hud.threat >= 70 ? "is-hot" : ""}>
          THREAT {hud.threat}%
        </span>
        {showFps && <span>FPS {hud.fps}</span>}
        <button
          type="button"
          className="tt-pause-btn"
          onClick={onPause}
          aria-label="Pause mission"
          style={{ pointerEvents: "auto" }}
        >
          <Pause size={9} /> ESC
        </button>
      </div>
    </section>
  );
}

/* ── Bottom left ───────────────────────────────────────────────────────── */

function WeaponCard() {
  const hud = useTacticalStore((state) => state.hud);
  const hpRatio = hud.maxHp > 0 ? hud.hp / hud.maxHp : 0;

  return (
    <section className="tt-hud-card tt-weapon" aria-label="Weapon and vitals">
      <div className="tt-weapon-head">
        <p className="tt-label">PRIMARY WEAPON</p>
        <span className={hud.reloading ? "is-reload" : ""}>
          {hud.reloading ? "RELOADING" : "READY"}
        </span>
      </div>
      <div className="tt-weapon-name">{hud.weaponName}</div>
      <div className="tt-ammo-row">
        <span className={`tt-ammo-mag ${hud.ammo <= 6 ? "is-low" : ""}`}>
          {String(hud.ammo).padStart(2, "0")}
        </span>
        <span className="tt-ammo-reserve">/ {hud.reserve} RESERVE</span>
      </div>
      <div className="tt-mag-ticks" aria-hidden>
        {Array.from({ length: hud.magSize }).map((_, index) => (
          <i key={index} className={index < hud.ammo ? "is-live" : ""} />
        ))}
      </div>
      {hud.reloading && (
        <div className="tt-reload">
          <i style={{ width: `${hud.reloadProgress * 100}%` }} />
          <span>MAGAZINE SWAP</span>
        </div>
      )}
      <div className="tt-vitals">
        <span>VITALS</span>
        <b>{hud.hp}</b>
        <em>/{hud.maxHp}</em>
        <div className="tt-hpbar tt-hpbar--sm">
          <i
            className={healthClass(hpRatio)}
            style={{ width: `${hpRatio * 100}%` }}
          />
        </div>
      </div>
    </section>
  );
}

/* ── Bottom centre ─────────────────────────────────────────────────────── */

function TypingPanel({
  target,
  altTargets,
  errorPulse,
}: {
  target: HudTarget | null;
  altTargets: AltTarget[];
  errorPulse: number;
}) {
  const timeRatio = target
    ? Math.max(0, Math.min(1, target.remaining / Math.max(0.01, target.total)))
    : 0;
  const timeClass =
    timeRatio <= 0.25 ? "is-danger" : timeRatio <= 0.5 ? "is-warn" : "";
  const timerClass =
    target && target.remaining <= 1.6
      ? "is-danger"
      : target && target.remaining <= 3.2
        ? "is-warn"
        : "";

  return (
    <section
      className={`tt-typebar ${target ? "" : "is-idle"} ${
        errorPulse > 0 ? "is-error" : ""
      }`}
      aria-label="Typing target"
    >
      {errorPulse > 0 && (
        <span key={`err-${errorPulse}`} className="tt-errorflash" />
      )}

      <div className="tt-type-head">
        <span className="tt-lock">
          <i /> {target ? "TARGET LOCKED" : "AWAITING TARGET"}
        </span>
        {target ? (
          <span className="tt-target-id">
            {target.name}
            {target.isBoss ? " // COMMANDER" : ""} ·{" "}
            {Math.round(target.distance)}M
            {target.isBoss ? ` · PHASE ${target.phase}/${target.phases}` : ""}
          </span>
        ) : (
          <span className="tt-target-id">TYPE THE FIRST LETTER TO LOCK ON</span>
        )}
        {target && <span className={`tt-timer ${timerClass}`}>{target.remaining.toFixed(1)}s</span>}
      </div>

      {target ? (
        <>
          <div className="tt-hp-pips" aria-hidden>
            {Array.from({ length: Math.min(MAX_PIPS, target.maxHp) }).map(
              (_, index) => (
                <i
                  key={index}
                  className={`${index < target.hp ? "is-on" : ""} ${
                    target.isBoss ? "is-boss" : ""
                  }`}
                />
              ),
            )}
          </div>

          <div className="tt-word" aria-label={target.word}>
            {target.word.split("").map((char, index) => {
              let state = "is-todo";
              if (index < target.typed) state = "is-done";
              else if (index === target.typed) state = "is-next";
              return (
                <span key={`${index}-${char}`} className={`tt-letter ${state}`}>
                  {char}
                </span>
              );
            })}
          </div>

          <div className={`tt-countdown ${timeClass}`} aria-hidden>
            <i style={{ width: `${timeRatio * 100}%` }} />
          </div>

          <div className="tt-type-foot">
            {target.wrongChar ? (
              <span className="is-error">KEY REJECTED // {target.wrongChar}</span>
            ) : (
              <span>CONTINUOUS FIRE // NO ENTER REQUIRED</span>
            )}
            <span>
              {target.typed}/{target.word.length} · SPACE ROLL
            </span>
          </div>
        </>
      ) : (
        <TypeIdle altTargets={altTargets} />
      )}
    </section>
  );
}

function TypeIdle({ altTargets }: { altTargets: AltTarget[] }) {
  return (
    <div className="tt-type-idle">
      <p className="tt-idle-title">NO TARGET LOCKED</p>
      <p className="tt-idle-sub">
        Type a hostile's first letter · Space to combat roll
      </p>
      {altTargets.length > 0 && (
        <div className="tt-alts">
          {altTargets.map((alt) => (
            <span key={alt.id} className="tt-alt">
              <b>{alt.char}</b>
              {alt.name}
              <em>{alt.threat}%</em>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Bottom right ──────────────────────────────────────────────────────── */

function SystemsCard() {
  const hud = useTacticalStore((state) => state.hud);
  const dodgeLabel =
    hud.dodge === "ready"
      ? "COMBAT ROLL"
      : hud.dodge === "rolling"
        ? "ROLLING"
        : "RECOVERING";
  const dodgeClass =
    hud.dodge === "ready"
      ? "is-ready"
      : hud.dodge === "rolling"
        ? "is-rolling"
        : "is-recovering";

  return (
    <section className="tt-systems" aria-label="Threat and radar">
      <div className="tt-systems-info">
        <div className="tt-threat">
          <span>THREAT</span>
          <b className={hud.threat >= 70 ? "is-hot" : ""}>
            {String(hud.threat).padStart(2, "0")}%
          </b>
          <div className="tt-meter">
            <i style={{ width: `${hud.threat}%` }} />
          </div>
        </div>
        <div className={`tt-dodge ${dodgeClass}`}>
          <span className="tt-key">SPACE</span>
          <span>{dodgeLabel}</span>
        </div>
        <div className={`tt-combo ${hud.combo >= 4 ? "is-hot" : ""}`}>
          <span>{hud.combo} HIT</span>
          <b>x{hud.multiplier.toFixed(1)}</b>
        </div>
      </div>

      <div className="tt-radar-wrap">
        <div className="tt-radar">
          <div className="tt-radar-sweep" />
          {hud.radar.map((blip) => (
            <span
              key={`${blip.kind}-${blip.id}`}
              className={`tt-blip tt-blip--${blip.kind}`}
              style={{
                left: `${50 + blip.rx * 42}%`,
                top: `${50 - blip.ry * 42}%`,
              }}
            />
          ))}
          <div className="tt-radar-self" />
        </div>
        <span className="tt-radar-label">SCAN</span>
      </div>
    </section>
  );
}

/* ── Overlays ──────────────────────────────────────────────────────────── */

function WaveBanner() {
  const banner = useTacticalStore((state) => state.waveBanner);
  const bossBanner = useTacticalStore((state) => state.bossBanner);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!banner || bossBanner) {
      setVisible(false);
      return;
    }
    setVisible(true);
    const hold = banner.tone === "crit" ? 4200 : 3200;
    const timer = window.setTimeout(() => setVisible(false), hold);
    return () => window.clearTimeout(timer);
  }, [banner, bossBanner]);

  if (!banner || !visible || bossBanner) return null;

  return (
    <div
      key={`${banner.title}-${banner.subtitle}`}
      className={`tt-wave-banner tt-wave-banner--${banner.tone}`}
    >
      <h2 className="tt-wave-title">{banner.title}</h2>
      <p className="tt-wave-sub">{banner.subtitle}</p>
    </div>
  );
}

function BossCinematic() {
  const boss = useTacticalStore((state) => state.bossBanner);
  if (!boss) return null;
  return (
    <div className="tt-boss-cinematic" aria-hidden>
      <span className="tt-boss-scan" />
      <p className="tt-boss-callsign">{boss.callsign}</p>
      <h2 className="tt-boss-name">{boss.name}</h2>
      <p className="tt-boss-warning">THREAT LEVEL EXTREME // ENGAGE</p>
    </div>
  );
}

function Notices({
  notices,
}: {
  notices: { id: number; title: string; detail?: string; tone: string }[];
}) {
  return (
    <div className="tt-notices" aria-live="polite">
      {notices.map((notice) => (
        <article
          key={notice.id}
          className={`tt-notice tt-notice--${notice.tone}`}
        >
          <span className="tt-notice-bar" />
          <div>
            <b>{notice.title}</b>
            {notice.detail && <p>{notice.detail}</p>}
          </div>
        </article>
      ))}
    </div>
  );
}

