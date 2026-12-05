import { create } from "zustand";
import type {
  Checkpoint,
  HudRuntime,
  HudTarget,
  Notice,
  Profile,
  RadarBlip,
  RunSummary,
  Screen,
  Settings,
} from "../game/types";
import {
  loadCheckpoint,
  loadProfile,
  loadSettings,
  playerLevelForXp,
  saveSettings,
  xpProgress,
} from "../game/persistence";

export interface AltTarget {
  id: number;
  name: string;
  char: string;
  threat: number;
}

export interface WaveBanner {
  title: string;
  subtitle: string;
  tone: "info" | "good" | "warn" | "crit";
}

const initialProfile = loadProfile();
const initialSettings = loadSettings();
const xp = xpProgress(initialProfile.xp);

export const EMPTY_HUD: HudRuntime = {
  callsign: initialProfile.callsign,
  playerLevel: playerLevelForXp(initialProfile.xp),
  xp: xp.into,
  xpToNext: xp.need,
  hp: 100,
  maxHp: 100,
  levelId: 1,
  levelName: "TRAINING GROUND",
  levelCodename: "KESTREL RANGE",
  wave: 1,
  totalWaves: 5,
  waveName: "STANDBY",
  objective: "AWAITING DEPLOYMENT",
  remaining: 0,
  kills: 0,
  score: 0,
  wpm: 0,
  accuracy: 100,
  combo: 0,
  multiplier: 1,
  ammo: 30,
  magSize: 30,
  reserve: 120,
  reloading: false,
  reloadProgress: 0,
  weaponName: "MK4 CARBINE // VANGUARD",
  threat: 0,
  dodge: "ready",
  slowMo: false,
  bossActive: false,
  bossName: "",
  bossHealth: 0,
  bossMaxHealth: 0,
  bossPhase: 1,
  bossPhases: 1,
  activeEnemyCount: 0,
  missionProgress: 0,
  radar: [],
  fps: 60,
};

interface TacticalStore {
  screen: Screen;
  settings: Settings;
  profile: Profile;
  checkpoint: Checkpoint | null;
  hud: HudRuntime;
  target: HudTarget | null;
  altTargets: AltTarget[];
  notices: Notice[];
  result: RunSummary | null;
  waveBanner: WaveBanner | null;
  bossBanner: { name: string; callsign: string } | null;
  slowMo: boolean;
  hitPulse: number;
  killPulse: number;
  errorPulse: number;
  levelUpPulse: number;
  audioReady: boolean;
  fps: number;

  setScreen: (screen: Screen) => void;
  setSettings: (settings: Settings) => void;
  setProfile: (profile: Profile) => void;
  setCheckpoint: (checkpoint: Checkpoint | null) => void;
  syncHud: (patch: Partial<HudRuntime>) => void;
  setTarget: (target: HudTarget | null) => void;
  setAltTargets: (targets: AltTarget[]) => void;
  notify: (notice: Omit<Notice, "id">) => void;
  dismissNotice: (id: number) => void;
  setResult: (result: RunSummary | null) => void;
  setWaveBanner: (banner: WaveBanner | null) => void;
  setBossBanner: (banner: { name: string; callsign: string } | null) => void;
  setSlowMo: (slowMo: boolean) => void;
  pulseHit: () => void;
  pulseKill: () => void;
  pulseError: () => void;
  pulseLevel: () => void;
  setAudioReady: (ready: boolean) => void;
  setFps: (fps: number) => void;
  setRadar: (radar: RadarBlip[]) => void;
  resetSession: () => void;
}

let noticeId = 1;

export const useTacticalStore = create<TacticalStore>((set) => ({
  screen: "menu",
  settings: initialSettings,
  profile: initialProfile,
  checkpoint: loadCheckpoint(),
  hud: EMPTY_HUD,
  target: null,
  altTargets: [],
  notices: [],
  result: null,
  waveBanner: null,
  bossBanner: null,
  slowMo: false,
  hitPulse: 0,
  killPulse: 0,
  errorPulse: 0,
  levelUpPulse: 0,
  audioReady: false,
  fps: 60,

  setScreen: (screen) => set({ screen }),
  setSettings: (settings) => {
    saveSettings(settings);
    set({ settings });
  },
  setProfile: (profile) => set({ profile }),
  setCheckpoint: (checkpoint) => set({ checkpoint }),
  syncHud: (patch) => set((state) => ({ hud: { ...state.hud, ...patch } })),
  setTarget: (target) => set({ target }),
  setAltTargets: (targets) => set({ altTargets: targets }),
  notify: (notice) =>
    set((state) => {
      const id = noticeId++;
      window.setTimeout(() => {
        useTacticalStore.getState().dismissNotice(id);
      }, 4200);
      return { notices: [...state.notices.slice(-4), { ...notice, id }] };
    }),
  dismissNotice: (id) =>
    set((state) => ({ notices: state.notices.filter((n) => n.id !== id) })),
  setResult: (result) => set({ result }),
  setWaveBanner: (waveBanner) => set({ waveBanner }),
  setBossBanner: (bossBanner) => set({ bossBanner }),
  setSlowMo: (slowMo) => set({ slowMo }),
  pulseHit: () => set((state) => ({ hitPulse: state.hitPulse + 1 })),
  pulseKill: () => set((state) => ({ killPulse: state.killPulse + 1 })),
  pulseError: () => set((state) => ({ errorPulse: state.errorPulse + 1 })),
  pulseLevel: () => set((state) => ({ levelUpPulse: state.levelUpPulse + 1 })),
  setAudioReady: (audioReady) => set({ audioReady }),
  setFps: (fps) => set({ fps }),
  setRadar: (radar) => set((state) => ({ hud: { ...state.hud, radar } })),
  resetSession: () =>
    set((state) => {
      const xp = xpProgress(state.profile.xp);
      return {
        target: null,
        altTargets: [],
        notices: [],
        result: null,
        waveBanner: null,
        bossBanner: null,
        slowMo: false,
        hitPulse: 0,
        killPulse: 0,
        errorPulse: 0,
        levelUpPulse: 0,
        hud: {
          ...EMPTY_HUD,
          callsign: state.profile.callsign,
          playerLevel: playerLevelForXp(state.profile.xp),
          xp: xp.into,
          xpToNext: xp.need,
        },
      };
    }),
}));
