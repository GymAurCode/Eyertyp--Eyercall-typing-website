import * as THREE from "three";
import type { EnemyState } from "./types";

/*
 * Animation controller for the Quaternius rig.
 *
 * The source pack has 43 clips but no rifle set, so the shooter is built from
 * the pistol clips plus a two-layer stance:
 *
 *   lower body  Sprint_Loop, masked to the legs
 *   upper body  Pistol_Aim_Neutral / Pistol_Shoot / Pistol_Reload, masked to
 *               the spine, neck, arms and fingers
 *
 * Those two clips animate disjoint bones, so both can play at weight 1 and the
 * soldier genuinely runs and aims at the same time. Dodge, death and the menu
 * idle are full-body clips and take over both layers.
 */

const UPPER_PREFIXES = [
  "spine_01",
  "spine_02",
  "spine_03",
  "neck_01",
  "Head",
  "clavicle_l",
  "clavicle_r",
  "upperarm_l",
  "upperarm_r",
  "lowerarm_l",
  "lowerarm_r",
  "hand_l",
  "hand_r",
  "index_",
  "middle_",
  "pinky_",
  "ring_",
  "thumb_",
];

const LOWER_PREFIXES = [
  "root",
  "pelvis",
  "thigh_l",
  "thigh_r",
  "calf_l",
  "calf_r",
  "foot_l",
  "foot_r",
  "ball_l",
  "ball_r",
  "ball_leaf_l",
  "ball_leaf_r",
];

function trackNode(trackName: string): string {
  const dot = trackName.indexOf(".");
  return dot === -1 ? trackName : trackName.slice(0, dot);
}

function maskClip(clip: THREE.AnimationClip, prefixes: string[]): THREE.AnimationClip {
  const tracks = clip.tracks.filter((track) => {
    const node = trackNode(track.name);
    return prefixes.some((prefix) => node === prefix || node.startsWith(prefix));
  });
  const masked = new THREE.AnimationClip(`${clip.name}__masked`, clip.duration, tracks);
  masked.resetDuration();
  return masked;
}

type PlayerMode =
  | "idle"
  | "run"
  | "layered"
  | "roll"
  | "dead";

type UpperMode = "aim" | "shoot" | "reload" | "hit" | "none";

export interface PlayerAnimState {
  moving: boolean;
  aim: boolean;
  shoot: boolean;
  reload: boolean;
  hit: boolean;
  roll: boolean;
  dead: boolean;
}

export class CharacterAnimator {
  private mixer: THREE.AnimationMixer;
  private fullActions = new Map<string, THREE.AnimationAction>();
  private upperActions = new Map<string, THREE.AnimationAction>();
  private lowerActions = new Map<string, THREE.AnimationAction>();
  private isPlayer: boolean;

  private mode: PlayerMode = "idle";
  private upperMode: UpperMode = "none";
  private currentEnemyAction = "";
  private currentFull = "";

  private weightState = new Map<string, number>();
  private weightTarget = new Map<string, number>();

  constructor(root: THREE.Object3D, clips: THREE.AnimationClip[], player: boolean) {
    this.mixer = new THREE.AnimationMixer(root);
    this.isPlayer = player;
    const byName = new Map(clips.map((clip) => [clip.name, clip]));

    const addFull = (name: string, once = false) => {
      const clip = byName.get(name);
      if (!clip) return;
      const action = this.mixer.clipAction(clip);
      action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = once;
      action.enabled = true;
      action.setEffectiveWeight(0);
      this.fullActions.set(name, action);
      this.weightState.set(`f:${name}`, 0);
      this.weightTarget.set(`f:${name}`, 0);
    };

    const addLayer = (
      target: Map<string, THREE.AnimationAction>,
      key: string,
      clip: THREE.AnimationClip | undefined,
      once = false,
    ) => {
      if (!clip) return;
      const action = this.mixer.clipAction(clip);
      action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity);
      action.clampWhenFinished = once;
      action.enabled = true;
      action.setEffectiveWeight(0);
      target.set(key, action);
      this.weightState.set(key, 0);
      this.weightTarget.set(key, 0);
    };

    if (player) {
      addFull("Sprint_Loop");
      addFull("Idle_Loop");
      addFull("Roll", true);
      addFull("Death01", true);
      addLayer(this.lowerActions, "lower:sprint", maskClip(byName.get("Sprint_Loop")!, LOWER_PREFIXES));
      addLayer(this.lowerActions, "lower:idle", maskClip(byName.get("Idle_Loop")!, LOWER_PREFIXES));
      addLayer(this.upperActions, "upper:aim", maskClip(byName.get("Pistol_Aim_Neutral")!, UPPER_PREFIXES));
      addLayer(this.upperActions, "upper:shoot", maskClip(byName.get("Pistol_Shoot")!, UPPER_PREFIXES), true);
      addLayer(this.upperActions, "upper:reload", maskClip(byName.get("Pistol_Reload")!, UPPER_PREFIXES), true);
      addLayer(this.upperActions, "upper:hit", maskClip(byName.get("Hit_Chest")!, UPPER_PREFIXES), true);
      this.fullActions.get("Death01")?.setLoop(THREE.LoopOnce, 1);
    } else {
      addFull("Idle_Loop");
      addFull("Jog_Fwd_Loop");
      addFull("Pistol_Aim_Neutral");
      addFull("Pistol_Shoot", true);
      addFull("Hit_Chest", true);
      addFull("Death01", true);
      addFull("Crouch_Idle_Loop");
      this.currentEnemyAction = "Idle_Loop";
      this.playFull("Idle_Loop", 0);
    }
  }

  private playFull(name: string, fade = 0.18, restart = true): void {
    const action = this.fullActions.get(name);
    if (!action) return;
    if (this.currentFull === name && !restart) return;
    const previous = this.fullActions.get(this.currentFull);
    if (previous && previous !== action) {
      previous.fadeOut(fade);
    }
    if (restart) {
      action.reset();
      action.setEffectiveTimeScale(1);
      action.setEffectiveWeight(1);
    }
    action.play();
    action.fadeIn(fade);
    this.currentFull = name;
    this.weightState.set(`f:${name}`, 1);
    this.weightTarget.set(`f:${name}`, 1);
  }

  setPlayer(state: PlayerAnimState): void {
    if (!this.isPlayer) return;
    const fullName = state.dead ? "Death01" : state.roll ? "Roll" : state.aim ? "" : state.moving ? "Sprint_Loop" : "Idle_Loop";
    const mode: PlayerMode = state.dead
      ? "dead"
      : state.roll
        ? "roll"
        : state.aim
          ? "layered"
          : "run";
    const upper: UpperMode = state.hit
      ? "hit"
      : state.reload
        ? "reload"
        : state.shoot
          ? "shoot"
          : state.aim
            ? "aim"
            : "none";

    const modeChanged = mode !== this.mode;
    const upperChanged = upper !== this.upperMode;

    this.mode = mode;
    this.upperMode = upper;

    if (mode === "dead" || mode === "roll") {
      const name = mode === "dead" ? "Death01" : "Roll";
      if (modeChanged) {
        this.playFull(name, mode === "roll" ? 0.06 : 0.12);
        if (mode === "roll") {
          const action = this.fullActions.get("Roll");
          if (action) action.setEffectiveTimeScale(1.35);
        }
      }
    } else if (mode === "layered") {
      const lowerSprint = this.lowerActions.get("lower:sprint");
      const lowerIdle = this.lowerActions.get("lower:idle");
      if (lowerSprint && !lowerSprint.isRunning()) lowerSprint.reset().play();
      if (lowerIdle && !lowerIdle.isRunning()) lowerIdle.reset().play();
      this.weightTarget.set("lower:sprint", state.moving ? 1 : 0);
      this.weightTarget.set("lower:idle", state.moving ? 0 : 1);
      const upperMap: Record<UpperMode, THREE.AnimationAction | undefined> = {
        aim: this.upperActions.get("upper:aim"),
        shoot: this.upperActions.get("upper:shoot"),
        reload: this.upperActions.get("upper:reload"),
        hit: this.upperActions.get("upper:hit"),
        none: undefined,
      };
      if (upper !== "none" && upperChanged) {
        const chosen = upperMap[upper];
        if (chosen) {
          chosen.reset().play();
          if (upper === "shoot") chosen.setEffectiveTimeScale(1.2);
        }
      }
      for (const [key, action] of this.upperActions) {
        const keyUpper = key.slice(6) as UpperMode;
        const target = keyUpper === upper ? 1 : 0;
        this.weightTarget.set(key, target);
        if (target === 1 && !action.isRunning()) action.reset().play();
      }
      const aimAction = this.upperActions.get("upper:aim");
      if (upper === "aim" && aimAction) aimAction.play();
    } else if (mode === "run") {
      if (modeChanged) this.playFull(fullName, 0.18);
    }

    if (mode !== "layered") {
      for (const key of this.upperActions.keys()) {
        this.weightTarget.set(key, 0);
      }
      for (const key of this.lowerActions.keys()) {
        this.weightTarget.set(key, 0);
      }
    }

    // Full-body actions own every bone in roll/death/menu idle.
    for (const [name] of this.fullActions) {
      const shouldPlay =
        (mode === "dead" && name === "Death01") ||
        (mode === "roll" && name === "Roll") ||
        (mode === "run" && name === fullName);
      this.weightTarget.set(`f:${name}`, shouldPlay ? 1 : 0);
      if (shouldPlay && !this.fullActions.get(name)?.isRunning()) {
        this.fullActions.get(name)?.reset().play();
      }
    }
  }

  setEnemy(state: EnemyState): void {
    if (this.isPlayer) return;
    const name =
      state === "entering" || state === "reposition"
        ? "Jog_Fwd_Loop"
        : state === "firing"
          ? "Pistol_Shoot"
          : state === "staggered"
            ? "Hit_Chest"
            : state === "dying" || state === "dead"
              ? "Death01"
              : "Pistol_Aim_Neutral";
    if (name === this.currentEnemyAction) return;
    this.playFull(name, name === "Pistol_Shoot" || name === "Hit_Chest" ? 0.08 : 0.2);
    this.currentEnemyAction = name;
  }

  update(dt: number): void {
    if (!this.isPlayer) {
      this.mixer.update(dt);
      return;
    }
    const k = 1 - Math.exp(-18 * dt);
    for (const [key, action] of this.fullActions) {
      const current = this.weightState.get(`f:${key}`) ?? 0;
      const target = this.weightTarget.get(`f:${key}`) ?? 0;
      const next = current + (target - current) * k;
      this.weightState.set(`f:${key}`, next);
      action.setEffectiveWeight(next);
      if (next < 0.002 && target === 0) action.stop();
    }
    for (const map of [this.upperActions, this.lowerActions]) {
      for (const [key, action] of map) {
        const current = this.weightState.get(key) ?? 0;
        const target = this.weightTarget.get(key) ?? 0;
        const next = current + (target - current) * k;
        this.weightState.set(key, next);
        action.setEffectiveWeight(next);
        if (next < 0.002 && target === 0) action.stop();
      }
    }
    this.mixer.update(dt);
  }

  dispose(): void {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.mixer.getRoot() as THREE.Object3D);
  }
}

export function clipNames(clips: THREE.AnimationClip[]): string[] {
  return clips.map((c) => c.name);
}
