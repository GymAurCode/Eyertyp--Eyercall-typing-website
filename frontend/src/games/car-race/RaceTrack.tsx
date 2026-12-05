/**
 * The race track.
 *
 * ## A world, and a camera looking at it
 *
 * The old track put every car on a strip of screen and moved the cars along
 * it, which meant a car that reached the end simply stopped being drawn. That
 * is not a race, it is a progress bar with pictures on it.
 *
 * So the track is now a *world*:
 *
 *   - the passage has a length, and a racer's progress is a **distance** along
 *     it — not a percentage of the screen;
 *   - the camera has a position in that world, and the road, the scenery, the
 *     start line and the finish line are drawn at their world coordinates;
 *   - the camera follows the player, so the player drives into a moving world
 *     and the opponents move relative to them — exactly the way Nitro Type
 *     reads;
 *   - when somebody pulls ahead, the camera drifts toward them, and when they
 *     drop behind they leave the screen and come back when they catch up.
 *
 * Nothing is ever removed from the world because it went off the edge of the
 * viewport. A car that is behind the camera is simply not visible yet.
 *
 * ## The finish line
 *
 * The finish line sits at the *end of the passage* in world coordinates. It is
 * not pinned to the right of the screen, and the race is over when a racer's
 * distance reaches it.
 *
 * ## How it is drawn
 *
 * One `requestAnimationFrame` loop owns the camera and each car's smoothed
 * position, and writes them as CSS custom properties. React does not
 * re-render for movement at all — the loop touches two custom properties on
 * the track and one on each car.
 */

import { memo, useEffect, useMemo, useRef, useState } from "react";
import { CarImage } from "./CarImage";
import { getSkin } from "./carSkins";
import {
  CAR_CAMERA_ANCHOR,
  CAR_CAMERA_FOLLOW_FULL,
  CAR_CAMERA_FOLLOW_GAP,
  CAR_CAMERA_TAU,
  CAR_FINISH_CLEARANCE,
  CAR_LANE_FILL,
  CAR_MOVE_CATCHUP,
  CAR_MOVE_EASE,
  CAR_MOVE_MAX_LEAD,
  CAR_MOVE_MAX_SPEED,
  CAR_MOVE_TAU_ACCEL,
  CAR_MOVE_TAU_RATE,
  CAR_ROAD_SHARE,
  CAR_SCENERY_PERIOD,
  CAR_WORLD_PX_PER_CHAR,
} from "./raceConfig";
import type { CarPlayer } from "./types";

export interface RaceTrackProps {
  /** Everyone in the race, in the order they should be drawn. */
  players: CarPlayer[];
  /** The local player's id, for the accent outline and the foreground lane. */
  selfId: string;
  /** Right-to-left races drive the other way. */
  isRtl?: boolean;
  /** How long the passage is, in characters, for the aria figures. */
  totalChars?: number;
  /**
   * The player's car speed, in world pixels per second.
   *
   * Reported a few times a second, from the animation loop, so the engine
   * sound can follow the movement without React re-rendering for it.
   */
  onSpeed?: (pxPerSecond: number) => void;
  /**
   * A racer has just reached the end of the passage.
   *
   * Fired once per racer, at the moment they cross — not when they get
   * close to it.
   */
  onFinishCrossed?: (racerId: string, isSelf: boolean) => void;
}

/**
 * Where a car sits vertically on the track.
 *
 * The player's own car is in the foreground — the near lane, the largest — and
 * everybody else is stacked behind it. That is the composition a player reads
 * without thinking: "my car is the one at the bottom, and the others are
 * behind me".
 */
function laneFor(index: number, selfIndex: number, count: number): number {
  if (index === selfIndex) return count - 1;
  /* Everyone else keeps their order, shifted up by the player's lane. */
  return index < selfIndex ? index : index - 1;
}

/**
 * The track's geometry, for a given height and a number of lanes.
 *
 * The road is the larger share of the track and the cars fill their lanes, so
 * the cars are big enough to read and the field stays legible.
 */
export interface TrackLayout {
  /** Where the road starts, from the top of the track. */
  roadTop: number;
  /** How thick the road is. */
  roadHeight: number;
  /** How much of the road one lane is. */
  laneHeight: number;
  /** How tall a car is drawn. */
  carHeight: number;
}

export function trackLayout(trackHeight: number, lanes: number): TrackLayout {
  const roadHeight = trackHeight * CAR_ROAD_SHARE;
  const laneHeight = roadHeight / Math.max(1, lanes);
  return {
    roadTop: trackHeight * ((1 - CAR_ROAD_SHARE) / 2),
    roadHeight,
    laneHeight,
    carHeight: clamp(laneHeight * CAR_LANE_FILL, 18, 150),
  };
}

function clamp01(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return n < 0 ? 0 : n > 1 ? 1 : n;
}

function clamp(n: number, lo: number, hi: number): number {
  return n < lo ? lo : n > hi ? hi : n;
}

/**
 * A deterministic pseudo-random number from an index.
 *
 * The scenery is generated rather than stored, so it has to be the same every
 * time: the same track, every race, with nothing to save.
 */
function noise(index: number, seed: number): number {
  const x = Math.sin(index * 12.9898 + seed * 78.233) * 43758.5453;
  return x - Math.floor(x);
}

interface SceneryItem {
  id: number;
  x: number;
  kind: "stand" | "tree" | "light";
  side: "top" | "bottom";
}

/**
 * The particles of the finish-line burst.
 *
 * A fixed table rather than random numbers, so the same burst looks the same
 * every time and the animation does not restart on a re-render.
 */
const FIREWORK_PARTICLES: Array<{
  x: number;
  y: number;
  delay: number;
  size: number;
  hue: number;
}> = Array.from({ length: 30 }, (_, i) => {
  const angle = (i / 30) * Math.PI * 2 + (i % 3) * 0.21;
  const reach = 60 + ((i * 37) % 150);
  return {
    x: Math.round(Math.cos(angle) * reach),
    y: Math.round(Math.sin(angle) * reach * 0.66),
    delay: ((i * 13) % 9) * 0.04,
    size: 6 + ((i * 7) % 6),
    hue: (i * 47) % 360,
  };
});

function RaceTrackBase({
  players,
  selfId,
  isRtl = false,
  totalChars = 0,
  onSpeed,
  onFinishCrossed,
}: RaceTrackProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const carRefs = useRef(new Map<string, HTMLDivElement>());

  /*
   * The callbacks are read through refs, so the animation loop never has to
   * be torn down and rebuilt when the parent hands it a new function.
   */
  const onSpeedRef = useRef(onSpeed);
  onSpeedRef.current = onSpeed;
  const onFinishCrossedRef = useRef(onFinishCrossed);
  onFinishCrossedRef.current = onFinishCrossed;

  /*
   * A stable ref callback per racer.
   *
   * An inline arrow would be called with `null` and then with the element on
   * every render — ten times a second — which churns the map for nothing.
   */
  const refCallbacks = useRef(new Map<string, (el: HTMLDivElement | null) => void>());
  const refFor = (id: string) => {
    const cache = refCallbacks.current;
    let callback = cache.get(id);
    if (!callback) {
      callback = (el) => {
        if (el) carRefs.current.set(id, el);
        else carRefs.current.delete(id);
      };
      cache.set(id, callback);
    }
    return callback;
  };

  /*
   * The live values the animation loop reads.
   *
   * The loop runs outside React's render cycle, so it reads them through refs
   * rather than closing over them — otherwise the loop would have to be torn
   * down and rebuilt every time a racer's progress changed.
   */
  const playersRef = useRef(players);
  playersRef.current = players;
  const selfIdRef = useRef(selfId);
  selfIdRef.current = selfId;

  /* ── The world's geometry ──────────────────────────────────── */

  const lanes = Math.max(1, players.length);

  /** The length of the track, in world pixels. */
  const trackLength = Math.max(
    1600,
    Math.round(totalChars * CAR_WORLD_PX_PER_CHAR),
  );
  const trackLengthRef = useRef(trackLength);
  trackLengthRef.current = trackLength;

  /* ── The layout, in pixels ─────────────────────────────────── */

  const [trackHeight, setTrackHeight] = useState(0);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const measure = () => setTrackHeight(el.clientHeight);
    measure();

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }

    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /* The road band, and the verges above and below it. */
  const layout = trackLayout(trackHeight, lanes);
  const { roadTop, roadHeight, laneHeight, carHeight } = layout;

  /* ── The scenery ──────────────────────────────────────────── */

  const scenery = useMemo<SceneryItem[]>(() => {
    const count = Math.ceil(trackLength / CAR_SCENERY_PERIOD) + 3;
    const items: SceneryItem[] = [];
    for (let i = 0; i < count; i += 1) {
      const kind = noise(i, 1);
      items.push({
        id: i,
        x: i * CAR_SCENERY_PERIOD,
        kind: kind < 0.34 ? "stand" : kind < 0.68 ? "tree" : "light",
        side: noise(i, 2) < 0.5 ? "top" : "bottom",
      });
    }
    return items;
  }, [trackLength]);

  /* ── The camera ────────────────────────────────────────────── */

  const cameraRef = useRef(0);

  /**
   * The motion of every car.
   *
   * A car has a *speed*, and its position is that speed integrated over
   * time — not its progress read straight off the typing. That is the whole
   * difference between a car that moves in steps and a car that moves like a
   * car: the typing says where the car is going, and the speed says how it
   * gets there.
   */
  const motionRef = useRef(
    new Map<string, { x: number; v: number; rate: number; lastTarget: number }>(),
  );

  /**
   * The finish.
   *
   * A racer that reaches the end of the passage is celebrated once, and only
   * once: the ids that have been are remembered, so a re-render cannot fire
   * the celebration again.
   */
  const finishedRef = useRef(new Set<string>());
  const [celebration, setCelebration] = useState<{
    id: string;
    key: number;
  } | null>(null);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    /**
     * The track's height, as last measured.
     *
     * The layout is read every frame rather than only when the observer
     * fires, because the track's height depends on the typing panel's, and
     * the panel's own height is decided by the text renderer after the first
     * paint. A stale number here would leave the road in the wrong place,
     * so the loop keeps an eye on it and corrects it the moment it changes.
     */
    let measuredHeight = 0;

    /**
     * How often the engine is told the car's speed.
     *
     * Every frame would be wasteful — the sound ramps over tenths of a
     * second — so it is told a few times a second and the audio does the
     * smoothing.
     */
    let lastSpeedReport = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);

      /* A long frame — a backgrounded tab — must not teleport the camera. */
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const list = playersRef.current;
      const length = trackLengthRef.current;
      const motion = motionRef.current;

      const viewport = viewportRef.current;
      const viewWidth = viewport?.clientWidth || 1200;

      /* The height of the track, and therefore of the road on it. */
      if (viewport) {
        const height = viewport.clientHeight;
        if (height && height !== measuredHeight) {
          measuredHeight = height;
          setTrackHeight(height);
        }
      }

      /* ── Where every car is, and how fast it is going ─────────── */
      let leaderX = 0;
      let selfX = 0;
      let selfSpeed = 0;

      for (const p of list) {
        /* Where the typing has put the car. This is the truth. */
        const target = clamp01(p.progress) * length;

        let m = motion.get(p.id);
        if (!m) {
          m = { x: target, v: 0, rate: 0, lastTarget: target };
          motion.set(p.id, m);
        }

        /*
         * How fast the typing is advancing, smoothed.
         *
         * The typing arrives one keystroke at a time, so the raw rate is a
         * spike train; averaged over a few tenths of a second it is the
         * speed the player is really going. This is the car's *target
         * movement speed* — the speed the typing says the car should be
         * doing.
         */
        if (dt > 0) {
          const instant = (target - m.lastTarget) / dt;
          m.rate += (instant - m.rate) * (1 - Math.exp(-dt / CAR_MOVE_TAU_RATE));
        }
        m.lastTarget = target;

        /*
         * How far the car is from where the typing has put it.
         *
         * Positive means the car is behind. The car is never *ahead* by
         * more than the momentum it is allowed, and it is never behind by
         * more than it can catch up.
         */
        const error = target - m.x;
        const behind = Math.max(0, error);
        const ahead = Math.max(0, -error);

        /*
         * The car's speed.
         *
         * The typing's rate is what the car is doing; the correction is what
         * keeps the car honest. A car that has fallen behind closes the
         * distance, and a car that is running ahead of the typing eases off
         * so the typing catches up with it. The easing is gentler than the
         * catching up, which is what lets the car carry a little momentum
         * without letting it run away.
         */
        const desired = Math.max(
          0,
          Math.min(
            CAR_MOVE_MAX_SPEED,
            m.rate +
              behind * CAR_MOVE_CATCHUP -
              ahead * CAR_MOVE_EASE,
          ),
        );
        m.v += (desired - m.v) * (1 - Math.exp(-dt / CAR_MOVE_TAU_ACCEL));

        /* And the car moves at its own speed, over the frame's own time. */
        let next = m.x + m.v * dt;

        /*
         * The momentum is bounded.
         *
         * A car that has been driven keeps rolling for a moment after the
         * player stops, and that is allowed — but it may never use the roll
         * to close the last of the distance, so the finish line is only ever
         * crossed by the typing itself. It never runs backwards either.
         */
        const room = Math.max(0, (length - target) * CAR_FINISH_CLEARANCE);
        const maxLead = Math.min(CAR_MOVE_MAX_LEAD, room);
        if (next - target > maxLead) next = target + maxLead;
        if (next < m.x) next = m.x;
        m.x = next;

        if (next > leaderX) leaderX = next;
        if (p.id === selfIdRef.current) {
          selfX = next;
          selfSpeed = m.v;
        }
      }

      /* ── Where the camera looks ─────────────────────────────── */

      /*
       * The player's own car is the anchor: it sits at a fixed point on the
       * screen and the world moves past it. That is what makes the road's
       * scroll speed read as the player's typing speed.
       */
      const anchorPlayer = selfX - CAR_CAMERA_ANCHOR * viewWidth;

      /*
       * When somebody pulls away, the view drifts toward them so the race
       * stays catchable on the screen — and so the player can see what they
       * have to catch.
       */
      const gap = leaderX - selfX;
      const drift =
        Math.min(
          Math.max(0, gap - CAR_CAMERA_FOLLOW_GAP * viewWidth),
          CAR_CAMERA_FOLLOW_FULL * viewWidth,
        ) * 0.5;

      let target = anchorPlayer + drift;

      /*
       * The player's own car stays on the screen. A race you cannot see
       * yourself in is not a race, and the leader can be a whole screen
       * away — in which case the gap is what the position figure and the
       * progress strip are for.
       */
      target = Math.min(target, selfX - 0.03 * viewWidth);

      /*
       * The camera never goes behind the start line by more than the anchor
       * itself — the cars sit *on* the start line, so at the beginning of the
       * race the camera is a little behind it and the field is a little way
       * into the screen, not half off the left of it.
       */
      target = Math.max(-CAR_CAMERA_ANCHOR * viewWidth, target);
      target = Math.min(target, Math.max(0, length - viewWidth * 0.12));

      const camera =
        cameraRef.current +
        (target - cameraRef.current) * (1 - Math.exp(-dt / CAR_CAMERA_TAU));
      cameraRef.current = camera;

      /* ── To the screen ──────────────────────────────────────── */
      if (viewport) {
        viewport.style.setProperty("--crk-cam", `${camera}px`);
      }

      for (const p of list) {
        const el = carRefs.current.get(p.id);
        if (!el) continue;
        el.style.setProperty("--crk-x", `${motion.get(p.id)?.x ?? 0}px`);
      }

      /* ── The finish ─────────────────────────────────────────── */

      /*
       * A racer that has just reached the end of the passage.
       *
       * The crossing is detected from the racer's own state and only ever
       * once, so the celebration and the drift sound cannot fire twice for
       * the same car.
       */
      for (const p of list) {
        if (!p.finished || finishedRef.current.has(p.id)) continue;
        finishedRef.current.add(p.id);
        setCelebration({ id: p.id, key: Date.now() });
        onFinishCrossedRef.current?.(p.id, p.id === selfIdRef.current);
      }

      /* ── The engine ──────────────────────────────────────────── */
      if (now - lastSpeedReport > 60) {
        lastSpeedReport = now;
        onSpeedRef.current?.(selfSpeed);
      }
    };

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);

  const selfIndex = Math.max(
    0,
    players.findIndex((p) => p.id === selfId),
  );

  return (
    <div className="crk-track-wrap">
      <div
        className="crk-track"
        ref={viewportRef}
        data-rtl={isRtl ? "true" : undefined}
        style={
          {
            "--crk-lanes": lanes,
            "--crk-road-top": `${roadTop}px`,
            "--crk-road-h": `${roadHeight}px`,
            "--crk-lane-h": `${laneHeight}px`,
            "--crk-car-h": `${carHeight}px`,
            "--crk-finish-x": `${trackLength}px`,
          } as React.CSSProperties
        }
        /*
         * The picture is decorative: every number on it is in the HUD above and
         * in the table below, and a screen reader should not have to describe a
         * road.
         */
        aria-hidden="true"
      >
        {/* The asphalt, its verges, and the lane markings. */}
        <div className="crk-track-road" />
        <div className="crk-track-verge crk-track-verge-top" />
        <div className="crk-track-verge crk-track-verge-bottom" />

        {/* The roadside: grandstands, trees and light poles. */}
        <div className="crk-scenery">
          {scenery.map((s) => (
            <span
              key={s.id}
              className="crk-scenery-item"
              data-kind={s.kind}
              data-side={s.side}
              style={{ "--crk-x": `${s.x}px` } as React.CSSProperties}
            />
          ))}
        </div>

        {/*
          The run-off past the finish.

          It is painted *before* the finish line, so the line is drawn on top
          of it rather than under it.
        */}
        <div
          className="crk-track-runoff"
          style={{ "--crk-x": `${trackLength}px` } as React.CSSProperties}
        />

        {/* Start line and chequered finish, both at world coordinates. */}
        <div className="crk-track-start" />
        <div
          className="crk-track-finish"
          style={{ "--crk-x": `${trackLength}px` } as React.CSSProperties}
        >
          <span className="crk-track-finish-banner">FINISH</span>
        </div>

        {/*
          The celebration.

          A burst of particles at the finish line, behind the cars, fired
          once when a racer actually crosses. The `key` makes it a new
          element, so the animation replays for the next winner.
        */}
        {celebration && (
          <div
            key={celebration.key}
            className="crk-fireworks"
            style={{ "--crk-x": `${trackLength}px` } as React.CSSProperties}
          >
            {FIREWORK_PARTICLES.map((p, i) => (
              <span
                key={i}
                className="crk-firework"
                style={
                  {
                    "--fx": `${p.x}px`,
                    "--fy": `${p.y}px`,
                    "--fd": `${p.delay}s`,
                    "--fr": `${p.size}px`,
                    "--fh": p.hue,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>
        )}

        {/*
          The run: the stretch of road the cars actually drive on.
        */}
        <div className="crk-track-run">
          {/*
            The lane markings.

            They are dashed *along* the road, which is what makes the scroll
            speed readable: the dashes are separated in the direction of
            travel, so the road's motion is visible in them.
          */}
          {Array.from({ length: Math.max(0, lanes - 1) }, (_, i) => (
            <span
              key={i}
              className="crk-track-divider"
              style={{ "--crk-divider": i } as React.CSSProperties}
            />
          ))}

          {players.map((p, i) => {
            const lane = laneFor(i, selfIndex, players.length);
            const skin = getSkin(p.skin);

            /*
             * The car's place in the world.
             *
             * A racer's progress is a *distance* along the passage, so this is
             * where the car is, not where it is drawn. The drawing follows the
             * camera; this is the truth the camera looks at.
             */
            const world = Math.max(0, Math.min(1, p.progress)) * trackLength;

            return (
              <div
                key={p.id}
                className="crk-racer"
                ref={refFor(p.id)}
                data-self={p.id === selfId ? "true" : undefined}
                data-bot={p.isBot ? "true" : undefined}
                data-finished={p.finished ? "true" : undefined}
                data-skidding={p.skidding ? "true" : undefined}
                data-progress={p.progress}
                data-world={Math.round(world)}
                style={
                  {
                    "--crk-lane": lane,
                    "--crk-car-accent": skin.accent,
                  } as React.CSSProperties
                }
              >
                <span className="crk-racer-car">
                  <CarImage
                    skin={skin}
                    heading={isRtl ? "left" : "right"}
                    size={Math.round(carHeight / (skin.width / skin.height))}
                    premium={skin.tier === "premium"}
                    className="crk-racer-img"
                  />
                </span>
                <span className="crk-racer-name">
                  {p.nickname}
                  {p.isBot && <span className="crk-racer-bot">BOT</span>}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/*
        The track's numbers, for a screen reader.

        The picture is `aria-hidden`, so without this the position of every
        racer would be unavailable to anyone not looking at the screen — which
        includes the progress the HUD shows, but the *order* of the field is
        only in the picture.
      */}
      <ol className="sr-only">
        {players.map((p) => (
          <li key={p.id}>
            {p.nickname}
            {p.isBot ? " (bot)" : ""}: {Math.round(p.progress * 100)}% of{" "}
            {totalChars} characters, {Math.round(p.wpm)} words per minute,{" "}
            {Math.round(p.accuracy)}% accuracy
            {p.finished ? ", finished" : ""}
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * Memoised with an explicit comparator.
 *
 * The parent rebuilds every player object on each progress batch, so a shallow
 * compare would re-render the whole track ten times a second for nothing.
 */
const MemoRaceTrack = memo(
  RaceTrackBase,
  (prev, next) => {
    if (prev.players.length !== next.players.length) return false;
    if (prev.selfId !== next.selfId) return false;
    if (prev.isRtl !== next.isRtl) return false;
    if (prev.totalChars !== next.totalChars) return false;

    for (let i = 0; i < prev.players.length; i += 1) {
      const a = prev.players[i];
      const b = next.players[i];
      if (
        a.id !== b.id ||
        a.nickname !== b.nickname ||
        a.skin !== b.skin ||
        a.isBot !== b.isBot ||
        a.connected !== b.connected ||
        a.progress !== b.progress ||
        a.wpm !== b.wpm ||
        a.accuracy !== b.accuracy ||
        a.finished !== b.finished ||
        a.skidding !== b.skidding ||
        a.nitro !== b.nitro
      ) {
        return false;
      }
    }
    return true;
  },
);

export { MemoRaceTrack };
export default MemoRaceTrack;
