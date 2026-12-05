/**
 * Car-race tuning constants.
 *
 * Kept in one file because the same numbers have to agree across three places:
 * the client countdown, the server room timer, and the bot speed model. A
 * mismatch would show a player a "Go!" while the server was still counting down,
 * and every keystroke in that gap would be rejected by the anti-cheat.
 */

/**
 * Seconds before the race opens.
 *
 * The countdown is `3 → 2 → 1 → GO!` in every path — a solo race and a room
 * alike — and the server runs the same one, so a client and the room it is
 * in never disagree about when the typing opens.
 */
export const CAR_COUNTDOWN_MS = 3000;

/** Default words per race. */
export const CAR_WORD_COUNT = 40;

/** Progress broadcasts per room per second. */
export const CAR_PROGRESS_BATCH_MS = 100;

/** Ceiling on reported WPM, matching the multiplayer anti-cheat. */
export const CAR_MAX_WPM = 300;

/** WPM at or above which the car shows speed lines. */
export const CAR_SPEED_LINE_WPM = 55;

/** How long a single mistake skids the car. */
export const CAR_SKID_MS = 380;

/** How long a rejected key flashes its character red in "letter" mode. */
export const CAR_ERROR_FLASH_MS = 320;

/** Visible lines in the race text box. Longer text scrolls vertically. */
export const CAR_TEXT_VISIBLE_LINES = 4;

/**
 * The smallest the race text is drawn at.
 *
 * The passage is the thing the player is looking at, so it does not shrink
 * below this even if the app's own font size is set smaller — the setting is
 * respected when it is larger.
 */
export const CAR_TEXT_MIN_FONT_SIZE = 26;

/** Consecutive correct words that light the nitro. */
export const CAR_NITRO_STREAK = 10;

/**
 * The track's lane geometry.
 *
 * The track is one road with every car on it, rather than a road per racer —
 * which is the only way a single track can show who is *ahead* of whom. The
 * height is a fixed multiple of the lane height so the road grows with the field
 * instead of squashing the cars together.
 */
export const CAR_TRACK_LANE_H = 60;

/** The road's own thickness, above and below the lanes. */
export const CAR_TRACK_PADDING = 30;

/**
 * How far in from the edges the cars travel, as a percentage of the road.
 *
 * The car is drawn centred on its progress point, so a car sitting at 0% would
 * be half off the left of the screen and a car at 100% would be half off the
 * right. The inset keeps the whole car on the road at both ends.
 */
export const CAR_TRACK_INSET = 3;

/**
 * How many racers the track can show before the lanes get thin.
 *
 * Past this the track scrolls: the cars stay the same size, because a car that
 * shrinks is a car nobody can see.
 */
export const CAR_TRACK_MAX_LANES = 6;

/* ── The world ────────────────────────────────────────────────────
   The track is a world with a distance, and the camera looks at a part of
   it. These are the numbers that turn a racer's progress into a place in that
   world. */

/**
 * World pixels per character of the passage.
 *
 * The track's length is derived from the passage rather than fixed, so the
 * finish line is always at the end of the *actual* race: a forty-word race is
 * a short track and a hundred-word race is a long one, and the car covers the
 * same fraction of the track for the same fraction of the typing.
 */
export const CAR_WORLD_PX_PER_CHAR = 60;

/** Where the player's own car sits on screen, as a fraction of the width. */
export const CAR_CAMERA_ANCHOR = 0.28;

/**
 * The gap, in screen widths, at which the camera starts to drift toward a
 * leader that is pulling away.
 */
export const CAR_CAMERA_FOLLOW_GAP = 0.4;

/**
 * The largest drift the camera will make toward a leader, in screen widths.
 *
 * The drift is a *drift*: the view moves toward the leader so the race stays
 * catchable, but the player's own car is never allowed off the screen.
 */
export const CAR_CAMERA_FOLLOW_FULL = 0.6;

/** How quickly the camera catches up, in seconds. */
export const CAR_CAMERA_TAU = 0.16;

/** How quickly a car catches up with its racer's progress, in seconds. */
export const CAR_CAR_TAU = 0.08;

/** How far apart the roadside scenery sits, in world pixels. */
export const CAR_SCENERY_PERIOD = 260;

/**
 * How long the finish is held on the screen before the results take over.
 *
 * Long enough to see the car cross the line, the fireworks and the crowd —
 * and short enough that the results are not late.
 */
export const CAR_RESULTS_DELAY_MS = 1500;

/* ── The track's shape ───────────────────────────────────────────── */

/**
 * The road's share of the track's height.
 *
 * The rest is the verge: the grandstands, the trees and the crowd. The road
 * is the thing the player is looking at, so it gets the larger share.
 */
export const CAR_ROAD_SHARE = 0.74;

/**
 * How much of its lane a car fills.
 *
 * Just over one, so the cars sit close together on the grid — the way a
 * racing field does — without one lane's car covering the next.
 */
export const CAR_LANE_FILL = 1.05;

/* ── The movement model ────────────────────────────────────────────
   A car does not teleport to the place its typing has reached. It has a
   speed, and the speed is what moves it. */

/**
 * How quickly the estimate of "how fast is the player typing" settles.
 *
 * The typing arrives one keystroke at a time, so its raw rate is a spike
 * train; averaged over a few tenths of a second it is the speed the player
 * is really going. This is the car's target movement speed.
 */
export const CAR_MOVE_TAU_RATE = 0.25;

/**
 * How quickly the car's speed follows that target.
 *
 * This is the acceleration and the deceleration: when the typing speeds up
 * the car picks up, and when it stops the car coasts down over roughly this
 * long instead of stopping dead.
 */
export const CAR_MOVE_TAU_ACCEL = 0.3;

/** The fastest a car may go, in world pixels per second. */
export const CAR_MOVE_MAX_SPEED = 3600;

/**
 * How hard a car that has fallen behind the typing closes the distance.
 *
 * Per pixel of distance, per second. The car catches up at this extra speed
 * on top of the speed the typing is going at.
 */
export const CAR_MOVE_CATCHUP = 1.5;

/**
 * How hard a car that is running ahead of the typing eases off.
 *
 * Gentler than the catch-up, which is what allows a car to carry a little
 * momentum — the thing that makes it coast when the typing stops — without
 * letting it run away from the truth.
 */
export const CAR_MOVE_EASE = 0.5;

/**
 * How far ahead of the typing a car may run, in world pixels.
 *
 * The momentum is real — a car that has been driven does not stop dead — but
 * it is bounded, so a car can never be somewhere the typing has not put it.
 * The race itself is always decided by the typing, never by this.
 */
export const CAR_MOVE_MAX_LEAD = 140;

/**
 * The share of the distance left that the momentum may not eat into.
 *
 * A car that is coasting may not use its momentum to close the last of the
 * distance: the finish line is only ever crossed by the typing itself.
 */
export const CAR_FINISH_CLEARANCE = 0.5;
