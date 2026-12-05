import * as THREE_NS from "three-r128";
import { generateWords } from "../../lib/wordlists";

/**
 * Typing Cricket, ported from the single-file original.
 *
 * The rules, probabilities, timings, analytics and scene construction are the
 * original ones. What changed is ownership: the game is a class with `mount`
 * and `destroy`, it queries only inside its own root, it tracks every timer and
 * listener, and it disposes the r128 renderer on teardown.
 */

const THREE = THREE_NS as any;

/* A function rather than a captured reference, so a test can drive randomness.
   In the game it produces exactly the same sequence as `Math.random`. */
const R = () => Math.random();
const pick = <T>(a: T[]): T => a[((a.length * R()) | 0)];

const C: Record<string, string[]> = {
  W: ["Bowled him! The stumps are shattered!", "Big wicket! Back to the pavilion!"],
  6: ["That is out of the stadium! SIX!", "What a monster hit!"],
  4: ["Races away to the rope! FOUR!", "Beautiful boundary!"],
  0: ["Dot ball, no run."],
  1: ["Pushed for a single."],
  2: ["Good running, two runs!"],
  wd: ["Wide ball! One extra run."],
  nb: ["No ball! One extra run."],
};

const FP: Array<[number, number]> = [
  [-14, 8],
  [14, 6],
  [-24, -2],
  [24, -4],
  [0, 28],
  [-30, 22],
  [30, 20],
  [-6, -22],
];

const COL: Record<First, number> = { you: 0x10b981, bot: 0xf59e0b };

const TB: { bowl: Array<[number, number[]]>; bat: Array<[number, number[]]> } = {
  bowl: [
    [5, [20, 32, 24, 10, 9, 5]],
    [4, [11, 27, 29, 13, 13, 7]],
    [3, [6, 18, 29, 16, 18, 13]],
    [-9, [4, 10, 20, 14, 28, 24]],
  ],
  bat: [
    [5, [0, 10, 15, 15, 30, 30]],
    [4, [2, 14, 24, 18, 28, 14]],
    [3, [8, 22, 30, 18, 16, 6]],
    [2, [20, 40, 24, 10, 6, 0]],
    [-9, [40, 35, 25, 0, 0, 0]],
  ],
};

type First = "you" | "bot";
type View = "3d" | "2d";
type Outcome = "W" | "wd" | "nb" | 0 | 1 | 2 | 4 | 6;

interface LastBall {
  wpm: number;
  acc: number;
  bw: number;
}

interface BallLog {
  k: number;
  ov: number;
  o: Outcome;
  run: number;
  wpm?: number;
  acc?: number;
  bw?: number;
}

interface Match {
  k: number;
  bat: First;
  r: number;
  w: number;
  b: number;
  cl: number;
  log: BallLog[];
  word: string;
  err: number;
  t0: number;
  v: string;
  typing: boolean;
  last: LastBall | null;
  to?: number;
  tg?: number;
  ovs?: string;
}

interface Shot {
  x: number;
  z: number;
  h: number;
}

interface Anim {
  t0: number;
  o: Outcome;
  E: Shot;
  ty?: "c" | "b";
  fi?: number;
  wide: boolean;
  dur: number;
}

interface AnimState {
  x: number;
  y: number;
  z: number;
  bz: number;
  sw: number;
  st: number;
  f: number;
  t: number;
}

const TEMPLATE = `
<div id="tc-setup" class="scr">
  <div style="font-size:54px">🏏</div>
  <h1>Type <b>Cricket</b></h1>
  <p>Type fast and accurately: the faster you type, the better you play. Mistakes mean wides and no-balls!</p>
  <div class="lb">Overs</div>
  <div class="row"><button type="button" data-g="ov" data-v="1">1</button><button type="button" data-g="ov" data-v="2" class="on">2</button><button type="button" data-g="ov" data-v="3">3</button><button type="button" data-g="ov" data-v="5">5</button></div>
  <div class="lb">Bot skill</div>
  <div class="row"><button type="button" data-g="df" data-v="0">Easy</button><button type="button" data-g="df" data-v="1" class="on">Medium</button><button type="button" data-g="df" data-v="2">Hard</button></div>
  <div class="lb">View</div>
  <div class="row"><button type="button" data-g="view" data-v="3d" class="on">3D</button><button type="button" data-g="view" data-v="2d">2D</button></div>
  <button type="button" class="big" id="tc-go">Start Match</button>
</div>
<div id="tc-toss" class="scr hid">
  <h1>Toss</h1>
  <div class="coin" id="tc-coin">HEADS</div>
  <p id="tc-tmsg">Call it: Heads or Tails?</p>
  <div class="row" id="tc-tbtn"><button type="button" id="tc-hd">Heads</button><button type="button" id="tc-tl">Tails</button></div>
  <div class="row hid" id="tc-chs"><button type="button" id="tc-bt" class="on">Batting</button><button type="button" id="tc-bw" class="on">Bowling</button></div>
</div>
<div id="tc-game" class="hid">
  <div id="tc-hud"><div><div id="tc-sc">0/0</div><div id="tc-ov"></div></div><div id="tc-info"></div></div>
  <div id="tc-stage">
    <canvas id="tc-c2"></canvas>
    <div id="tc-c3"></div>
    <button type="button" id="tc-tg">2D / 3D</button>
    <div id="tc-pop"></div>
  </div>
  <div id="tc-pan">
    <div id="tc-cue" class="c2">Get ready</div>
    <div id="tc-wpm"></div>
    <div id="tc-st"></div>
    <div id="tc-word"></div>
    <div id="tc-tb"></div>
    <input id="tc-in" type="text" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Type here..." aria-label="Type the three words" />
    <div id="tc-com"></div>
    <div id="tc-chips"></div>
  </div>
</div>
<div id="tc-md" class="hid"><div><h2 id="tc-mt"></h2><div id="tc-mb" style="color:var(--mu)"></div><button type="button" class="big" id="tc-mbtn"></button></div></div>
`;

const D2 = Array.from({ length: 600 }, () => [
  53 + R() * 6,
  R() * 6.283,
  pick(["#808080", "#C1C1C1", "#43C0B1", "#FFFFFF", "#7B7B7B", "#898989"]),
] as [number, number, string]);

export class TypingCricketGame {
  private root!: HTMLElement;
  private S = { ov: 2, df: 1, view: "3d" as View };
  private G: Match = this.freshMatch("you");
  private A: Anim | null = null;
  private trail: Array<[number, number]> = [];
  private T: any = {};
  private timers = new Set<number>();
  private raf = 0;
  private abort: AbortController | null = null;
  private audio: AudioContext | null = null;
  private modalCb: (() => void) | null = null;
  private destroyed = false;

  /* ── Lifecycle ─────────────────────────────────────────────────── */

  mount(root: HTMLElement): void {
    if (this.root) this.destroy();

    this.root = root;
    this.destroyed = false;
    this.S = { ov: 2, df: 1, view: "3d" };
    this.G = this.freshMatch("you");
    this.A = null;
    this.trail = [];
    this.T = {};
    this.timers.clear();
    this.raf = 0;
    this.modalCb = null;

    root.innerHTML = TEMPLATE;

    const abort = new AbortController();
    this.abort = abort;
    const signal = abort.signal;

    this.root.querySelectorAll<HTMLButtonElement>("[data-g]").forEach((b) => {
      b.addEventListener("click", () => this.selectOption(b), { signal });
    });

    this.on("#tc-go", "click", () => this.openToss());
    this.on("#tc-hd", "click", () => this.toss(0));
    this.on("#tc-tl", "click", () => this.toss(1));
    this.on("#tc-bt", "click", () => this.begin("you"));
    this.on("#tc-bw", "click", () => this.begin("bot"));
    this.on("#tc-tg", "click", () => this.toggleView());
    this.on("#tc-mbtn", "click", () => this.closeModal());
    this.q<HTMLInputElement>("#tc-in").addEventListener("input", () => this.handleInput(), {
      signal,
    });

    window.addEventListener("resize", this.resize, { signal });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;

    this.clearTimers();
    this.abort?.abort();
    this.abort = null;
    this.modalCb = null;

    if (this.audio) {
      void this.audio.close().catch(() => {});
      this.audio = null;
    }

    this.dispose3();

    if (this.root) this.root.innerHTML = "";
    this.A = null;
    this.trail = [];
    this.G = this.freshMatch("you");
  }

  /* ── Setup and toss ────────────────────────────────────────────── */

  private freshMatch(bat: First): Match {
    return {
      k: 0,
      bat,
      r: 0,
      w: 0,
      b: 0,
      cl: -1,
      log: [],
      word: "",
      err: 0,
      t0: 0,
      v: "",
      typing: false,
      last: null,
    };
  }

  private selectOption(b: HTMLButtonElement): void {
    const g = b.dataset.g;
    const v = b.dataset.v;
    if (!g || v === undefined) return;

    if (g === "ov") this.S.ov = Number(v);
    else if (g === "df") this.S.df = Number(v);
    else if (g === "view") this.S.view = v === "2d" ? "2d" : "3d";

    this.root.querySelectorAll<HTMLElement>(`[data-g="${g}"]`).forEach((x) => {
      x.classList.toggle("on", x === b);
    });
  }

  private openToss(): void {
    this.q("#tc-tbtn").classList.remove("hid");
    this.q("#tc-chs").classList.add("hid");
    this.q("#tc-coin").classList.remove("spin");
    this.q("#tc-tmsg").textContent = "Call it: Heads or Tails?";
    this.q("#tc-coin").textContent = "HEADS";
    this.show("tc-toss");
  }

  private toss(call: number): void {
    const r = R() < 0.5 ? 0 : 1;
    const won = call === r;
    const coin = this.q("#tc-coin");
    const iv = this.setI(() => {
      coin.textContent = coin.textContent === "HEADS" ? "TAILS" : "HEADS";
    }, 120);

    coin.classList.add("spin");
    this.q("#tc-tbtn").classList.add("hid");

    this.setT(() => {
      this.clearI(iv);
      coin.textContent = r ? "TAILS" : "HEADS";
      this.q("#tc-tmsg").textContent =
        (r ? "Tails" : "Heads") +
        "! " +
        (won ? "You won the toss. Bat or bowl?" : "Bot won the toss.");

      if (won) {
        this.q("#tc-chs").classList.remove("hid");
      } else {
        const b = R() < 0.5;
        this.q("#tc-tmsg").textContent += " Bot chose to " + (b ? "bat" : "bowl") + ".";
        this.setT(() => this.begin(b ? "bot" : "you"), 1800);
      }
    }, 1000);
  }

  private begin(first: First): void {
    this.G = this.freshMatch(first);
    this.show("tc-game");
    this.q("#tc-chips").innerHTML = "";

    if (this.S.view === "3d" && !this.init3Safe()) this.fallback2d();
    this.buildP();
    this.setView();
    this.startLoop();
    this.nextBall();
  }

  /* ── HUD and typing panel ──────────────────────────────────────── */

  private hud(): void {
    this.q("#tc-sc").textContent = nm(this.G.bat) + " " + this.G.r + "/" + this.G.w;
    this.q("#tc-ov").textContent =
      "Overs " + ((this.G.b / 6) | 0) + "." + (this.G.b % 6) + " / " + this.S.ov;
    this.q("#tc-info").textContent = this.G.k
      ? "Target " + this.G.tg + " | Need " + ((this.G.tg ?? 0) - this.G.r) + " from " + (this.S.ov * 6 - this.G.b) + " balls"
      : this.G.bat === "you"
        ? "You are batting. Bot is bowling"
        : "You are bowling!";
  }

  private chip(t: string | number, c: string): void {
    const e = document.createElement("span");
    e.className = "ch " + c;
    e.textContent = String(t);
    this.q("#tc-chips").appendChild(e);
  }

  private cue(n: number, t: string): void {
    const e = this.q("#tc-cue");
    e.className = "c" + n;
    e.textContent = t;
    this.q<HTMLInputElement>("#tc-in").classList.toggle("rdy", n === 1);
  }

  private beep(f: number): void {
    try {
      const Ctor = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctor) return;
      if (!this.audio || this.audio.state === "closed") this.audio = new Ctor() as AudioContext;
      const a = this.audio;
      void a.resume().catch(() => {});
      const o = a.createOscillator();
      const g = a.createGain();
      o.frequency.value = f;
      g.gain.value = 0.08;
      o.connect(g);
      g.connect(a.destination);
      o.start();
      o.stop(a.currentTime + 0.12);
    } catch {
      /* Audio is a cue, never a requirement. */
    }
  }

  private renderWord(): void {
    const el = this.q("#tc-word");
    if (!this.G.typing) {
      el.innerHTML = "<i>• • • •</i>";
      return;
    }
    const n = this.G.v.length;
    el.innerHTML = [...this.G.word]
      .map(
        (c, i) =>
          `<i class="${i < n ? "ok" : i === n ? "cur" : ""}">${c === " " ? "\u00a0" : escapeHtml(c)}</i>`,
      )
      .join("");
  }

  private nextBall(): void {
    this.hud();

    if (
      this.G.b >= this.S.ov * 6 ||
      this.G.w >= 5 ||
      (this.G.k && this.G.r >= (this.G.tg ?? Infinity))
    ) {
      this.endInn();
      return;
    }

    if (this.G.b % 6 === 0 && this.G.cl !== this.G.b) {
      this.G.cl = this.G.b;
      this.q("#tc-chips").innerHTML = "";
    }

    this.A = null;
    this.trail = [];
    this.G.word = generateWords({ wordList: "en_1k", count: 3, language: "en" });
    this.G.err = 0;
    this.G.t0 = 0;
    this.G.v = "";
    this.q<HTMLInputElement>("#tc-in").value = "";
    this.G.typing = false;
    this.G.last = null;
    this.q("#tc-wpm").textContent = "";
    this.renderWord();
    this.q<HTMLElement>("#tc-tb").style.visibility = "hidden";

    if (this.G.bat === "you") {
      const r = R();
      if (r < 0.07) return this.deliver("wd");
      if (r < 0.11) return this.deliver("nb");
      this.cue(0, "🔴 Bot is running up... wait");
    } else {
      this.cue(0, "🔴 Get ready...");
    }

    this.setT(() => this.go(), 1400);
  }

  private go(): void {
    this.G.typing = true;
    this.q<HTMLInputElement>("#tc-in").focus();
    this.cue(1, "🟢 TYPE NOW!");
    this.q("#tc-st").textContent =
      this.G.bat === "you" ? "Type the 3 words, you have 12 seconds!" : "Type the 3 words fast and clean!";
    this.renderWord();
    this.beep(880);

    if (this.G.bat === "you") {
      const b = this.q<HTMLElement>("#tc-tb");
      b.style.visibility = "visible";
      b.style.transition = "none";
      b.style.width = "100%";
      void b.offsetWidth;
      b.style.transition = "width 12s linear";
      b.style.width = "0";
      this.G.to = this.setT(() => this.finish(1), 12000);
    }
  }

  private handleInput(): void {
    const inp = this.q<HTMLInputElement>("#tc-in");
    if (!this.G.typing) {
      inp.value = "";
      return;
    }

    const v = inp.value.toLowerCase();
    if (!this.G.t0) this.G.t0 = performance.now();

    if (v.length > this.G.v.length) {
      if (this.G.word.startsWith(v)) {
        this.G.v = v;
      } else {
        this.G.err++;
        inp.value = this.G.v;
        const w = this.q("#tc-word");
        w.classList.add("shake");
        this.setT(() => w.classList.remove("shake"), 200);
        this.q("#tc-st").textContent = "Mistakes: " + this.G.err;
      }
    } else {
      this.G.v = v;
    }

    this.renderWord();

    const el = (performance.now() - this.G.t0) / 1000;
    if (el > 0.6) {
      this.q("#tc-wpm").textContent = Math.round((this.G.v.length / el) * 12) + " WPM";
    }

    if (this.G.v === this.G.word) this.finish(0);
  }

  private finish(to: number): void {
    this.G.typing = false;
    this.clearT(this.G.to);
    this.G.to = undefined;

    const t = Math.max((performance.now() - (this.G.t0 || performance.now())) / 1000, 0.4);
    const cps = this.G.word.length / t;
    const bowl = this.G.bat === "bot";
    const bw = [30, 45, 60][this.S.df] + (R() - 0.5) * 20;
    const bc = bw / 12;
    const wpm = Math.round(cps * 12);
    const acc = Math.round((100 * this.G.word.length) / (this.G.word.length + this.G.err));
    this.G.last = { wpm: to ? 0 : wpm, acc, bw: Math.round(bw) };

    const s = to ? 0 : cps - this.G.err * 0.5 - (bc - 3.5) * 0.6;
    let o: Outcome;

    if (bowl && this.G.err >= 4) {
      o = "nb";
    } else if (bowl && this.G.err >= 2) {
      o = "wd";
    } else {
      const table = bowl ? TB.bowl : TB.bat;
      const w = table.find((x) => s >= x[0])![1];
      let q = R() * 100;
      let i = 0;
      while (i < 5 && q >= w[i]) {
        q -= w[i];
        i++;
      }
      if (to) i = R() < 0.5 ? 0 : 1;
      o = (["W", 0, 1, 2, 4, 6] as Outcome[])[i];
    }

    this.q("#tc-wpm").textContent =
      (to ? "Time up" : "You: " + wpm + " WPM") + "  •  Bot: " + Math.round(bw) + " WPM";
    this.q("#tc-st").textContent = acc + "% accuracy, " + this.G.err + " mistakes";

    this.deliver(o);
  }

  /* ── Outcomes and scoring ──────────────────────────────────────── */

  private deliver(o: Outcome): void {
    const wd = o === "wd" || o === "nb";
    let E: Shot;
    let ty: "c" | "b" | undefined;
    let afi: number | undefined;

    if (wd) {
      E = { x: 3.4, z: 14, h: 0.3 };
    } else if (o === "W") {
      const c = R() < 0.5;
      const fi = ((R() * FP.length) | 0);
      ty = c ? "c" : "b";
      afi = fi;
      E = c ? { x: FP[fi][0], z: FP[fi][1], h: 13 } : { x: 0, z: 11.6, h: 0.3 };
    } else {
      const th = (R() - 0.5) * 2.6;
      const radius: Record<number, number> = { 0: 5, 1: 18, 2: 30, 4: 49, 6: 53 };
      const height: Record<number, number> = { 0: 0.4, 1: 1.5, 2: 2.5, 4: 0.8, 6: 16 };
      const r = radius[o];
      E = { x: r * Math.sin(th), z: r * Math.cos(th), h: height[o] };
    }

    this.cue(2, "⚪ Ball in play...");
    const A: Anim = {
      t0: performance.now(),
      o,
      E,
      ty,
      fi: afi,
      wide: wd,
      dur: wd ? 0.5 : o === "W" ? (ty === "c" ? 1.5 : 0.4) : o === 6 ? 1.6 : o === 4 ? 1.1 : 0.9,
    };
    this.A = A;

    this.setT(() => {
      const ovn = (this.G.b / 6) | 0;
      this.G.log.push({
        k: this.G.k,
        ov: ovn,
        o,
        run: wd ? 1 : o === "W" ? 0 : o,
        ...(this.G.last || {}),
      });

      if (wd) {
        this.G.r++;
        this.chip(o === "wd" ? "Wd" : "Nb", "x");
      } else {
        this.G.b++;
        if (o === "W") {
          this.G.w++;
          this.chip("W", "w");
        } else {
          this.G.r += o;
          this.chip(o, o >= 4 ? "b" : "");
        }
      }

      const boundary = typeof o === "number" && o >= 4;
      this.T.ex = o === "W" || boundary ? 1 : 0.3;
      this.T.sig = [o, performance.now() + 1700];

      const p = this.q("#tc-pop");
      p.textContent =
        o === "W"
          ? A.ty === "c"
            ? "CATCH OUT! 🙌"
            : "BOWLED! 💥"
          : ({ 6: "SIX! 🚀", 4: "FOUR! 🔥", 0: "DOT", 1: "1 RUN", 2: "2 RUNS", wd: "WIDE +1", nb: "NO BALL +1" } as Record<string, string>)[String(o)];
      p.style.color = o === "W" ? "var(--rd)" : boundary ? "var(--ye)" : "#FFFFFF";
      p.className = "";
      void p.offsetWidth;
      p.className = "pp";

      this.q("#tc-com").textContent = pick(
        o === "W" && A.ty === "c"
          ? [
              "Skied high... and CAUGHT! The fielder takes it!",
              "Up in the air... safe hands! Caught!",
            ]
          : C[String(o)],
      );

      this.hud();
    }, 1400 + A.dur * 1000);

    this.setT(() => {
      if (this.G.b > 0 && this.G.b % 6 === 0 && this.G.ovs !== this.G.k + "." + this.G.b) {
        this.G.ovs = this.G.k + "." + this.G.b;
        this.overStats(this.G.b / 6 - 1, () => this.nextBall());
      } else {
        this.nextBall();
      }
    }, 3300 + A.dur * 1000);
  }

  private overStats(n: number, cb: () => void): void {
    const L = this.G.log.filter((r) => r.k === this.G.k && r.ov === n);
    const runs = L.reduce((a, r) => a + r.run, 0);
    const wk = L.filter((r) => r.o === "W").length;
    const Y = L.filter((r) => r.wpm);
    const B = L.filter((r) => r.bw);
    const av = (a: BallLog[], f: "wpm" | "acc" | "bw"): number =>
      a.length ? Math.round(a.reduce((s, r) => s + (r[f] || 0), 0) / a.length) : 0;
    const mx = Math.max(60, ...L.map((r) => Math.max(r.wpm || 0, r.bw || 0)));
    const ac = av(Y, "acc");
    const wp = av(Y, "wpm");
    const tip =
      ac < 90
        ? "💡 Mistakes are costing you wides and no-balls. Slow down slightly."
        : wp < 40
          ? "💡 Type faster to hit more boundaries."
          : "🔥 Great typing, keep it up!";

    const bars = L.map(
      (r) =>
        `<div style='text-align:center;font-size:11px'><div style='display:flex;gap:2px;align-items:flex-end;height:70px;justify-content:center'><div style='width:9px;border-radius:3px 3px 0 0;background:var(--ac);height:${((r.wpm || 0) / mx) * 70}px'></div><div style='width:9px;border-radius:3px 3px 0 0;background:#A6A6A6;height:${((r.bw || 0) / mx) * 70}px'></div></div><b>${r.o === "wd" ? "Wd" : r.o === "nb" ? "Nb" : r.o}</b></div>`,
    ).join("");

    this.modal(
      "Over " + (n + 1) + " Analytics",
      `<div style='display:flex;gap:10px;justify-content:center;margin:8px 0'>${bars}</div><div style='font-size:12px'>🟩 You &nbsp; 🟧 Bot &nbsp; (WPM per ball)</div><p style='color:var(--tx)'>Runs <b>${runs}</b> &bull; Wickets <b>${wk}</b> &bull; Score <b>${this.G.r}/${this.G.w}</b><br>Your avg <b>${wp} WPM</b> (best ${Math.max(0, ...Y.map((r) => r.wpm || 0))}) &bull; Accuracy <b>${ac}%</b><br>Bot avg <b>${av(B, "bw")} WPM</b></p><p>${tip}</p>`,
      "Next Over",
      cb,
    );
  }

  private endInn(): void {
    this.q("#tc-st").textContent = "";

    if (!this.G.k) {
      this.G.tg = this.G.r + 1;
      this.modal(
        "Innings Break",
        nm(this.G.bat) + " scored <b>" + this.G.r + "/" + this.G.w + "</b>.<br>Target: <b>" + this.G.tg + "</b>",
        "Start Chase",
        () => {
          this.G.k = 1;
          this.G.bat = this.G.bat === "you" ? "bot" : "you";
          this.G.r = 0;
          this.G.w = 0;
          this.G.b = 0;
          this.buildP();
          this.q("#tc-chips").innerHTML = "";
          this.nextBall();
        },
      );
    } else {
      const tg = this.G.tg ?? 0;
      const ch = this.G.r >= tg;
      const tie = this.G.r === tg - 1;
      const wn = ch ? this.G.bat : this.G.bat === "you" ? "bot" : "you";
      this.modal(
        tie ? "Match Tied! 🤝" : wn === "you" ? "🏆 You Win!" : "Bot Wins 🤖",
        tie
          ? "Scores are level."
          : ch
            ? nm(wn) + " won by " + (5 - this.G.w) + " wickets."
            : nm(wn) + " won by " + (tg - 1 - this.G.r) + " runs.",
        "Play Again",
        () => this.show("tc-setup"),
      );
    }
  }

  /* ── Modal ─────────────────────────────────────────────────────── */

  private modal(t: string, b: string, btn: string, cb: () => void): void {
    this.q("#tc-mt").textContent = t;
    this.q("#tc-mb").innerHTML = b;
    this.q("#tc-mbtn").textContent = btn;
    this.modalCb = cb;
    this.q("#tc-md").classList.remove("hid");
  }

  private closeModal(): void {
    this.q("#tc-md").classList.add("hid");
    const cb = this.modalCb;
    this.modalCb = null;
    cb?.();
  }

  /* ── 2D / 3D plumbing ──────────────────────────────────────────── */

  private init3Safe(): boolean {
    if (this.T.r) return true;
    try {
      this.init3();
      return true;
    } catch (err) {
      console.warn("Typing Cricket: WebGL unavailable, using the 2D view.", err);
      this.dispose3();
      return false;
    }
  }

  private fallback2d(): void {
    this.S.view = "2d";
    this.root.querySelectorAll<HTMLElement>('[data-g="view"]').forEach((x) => {
      x.classList.toggle("on", x.dataset.v === "2d");
    });
  }

  private setView(): void {
    const use3 = this.S.view === "3d" && !!this.T.r;
    this.q<HTMLElement>("#tc-c2").style.display = use3 ? "none" : "block";
    this.q<HTMLElement>("#tc-c3").style.display = use3 ? "block" : "none";
    this.resize();
  }

  private toggleView(): void {
    if (this.S.view === "3d") {
      this.S.view = "2d";
    } else {
      const had = !!this.T.r;
      if (!this.init3Safe()) {
        this.fallback2d();
        this.setView();
        return;
      }
      if (!had) this.buildP();
      this.S.view = "3d";
    }
    this.setView();
  }

  private resize = (): void => {
    if (this.destroyed) return;
    const e = this.q<HTMLElement>("#tc-stage");
    const w = e.clientWidth;
    const h = e.clientHeight;
    if (!w) return;

    const c = this.q<HTMLCanvasElement>("#tc-c2");
    c.width = w * (window.devicePixelRatio || 1);
    c.height = h * (window.devicePixelRatio || 1);

    if (this.T.r) {
      this.T.r.setPixelRatio(window.devicePixelRatio || 1);
      this.T.r.setSize(w, h);
      this.T.c.aspect = w / h;
      this.T.c.updateProjectionMatrix();
    }
  };

  private startLoop(): void {
    if (this.raf) return;
    this.raf = requestAnimationFrame(this.loop);
  }

  private loop = (): void => {
    if (this.destroyed) return;
    this.T.ex = (this.T.ex || 0) * 0.985;
    if (this.G.bat) {
      const s = this.state(performance.now());
      if (this.S.view === "3d" && this.T.r) this.draw3(s);
      else this.draw2(s);
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  /* ── Ball animation state ──────────────────────────────────────── */

  private state(now: number): AnimState {
    const s: AnimState = { x: 0.8, y: 1.4, z: -16.6, bz: -17, sw: 0, st: 0, f: 0, t: 0 };
    if (!this.A) return s;

    const A = this.A;
    const t = (now - A.t0) / 1000;
    s.t = t;
    s.bz = -17 + Math.min(t / 0.7, 1) * 5;

    if (t < 0.7) {
      s.z = s.bz + 0.4;
    } else if (t < 1.4) {
      const u = (t - 0.7) / 0.7;
      s.x = A.wide ? 0.8 + u * 2.6 : 0.8 * (1 - u);
      s.z = -11.6 + u * 21.1;
      s.y = 0.2 + 1.6 * Math.abs(Math.cos(u * 2.2)) * (1 - u * 0.45);
    } else {
      const u = Math.min((t - 1.4) / A.dur, 1);
      const e = A.E;
      const x0 = A.wide ? 3.4 : 0;
      s.x = x0 + (e.x - x0) * u;
      s.z = 9.5 + (e.z - 9.5) * u;
      s.y = 0.15 + 0.65 * (1 - u) + e.h * 4 * u * (1 - u) + (A.ty === "c" ? 1.25 * u : 0);
      s.f = u;
    }

    s.sw = A.wide ? 0 : Math.min(1, Math.max(0, (t - 1.25) / 0.3));
    if (A.o === "W" && A.ty === "b" && t > 1.4) s.st = 1;
    return s;
  }

  /* ── three.js scene (r128) ─────────────────────────────────────── */

  private init3(): void {
    if (this.T.r) return;

    const W = THREE;
    const M = (c: number) => new W.MeshStandardMaterial({ color: c, roughness: 0.9 });

    this.T.r = new W.WebGLRenderer({ antialias: true });
    this.T.r.shadowMap.enabled = true;
    this.q("#tc-c3").appendChild(this.T.r.domElement);

    const sc = new W.Scene();
    this.T.s = sc;
    sc.background = new W.Color(0x8ec5ff);
    sc.fog = new W.Fog(0x8ec5ff, 70, 160);

    this.T.c = new W.PerspectiveCamera(50, 1.7, 0.1, 300);
    sc.add(new W.HemisphereLight(0xffffff, 0x3a6b35, 0.85));

    const d = new W.DirectionalLight(0xffffff, 0.8);
    d.position.set(-30, 50, -20);
    d.castShadow = true;
    Object.assign(d.shadow.camera, { left: -30, right: 30, top: 40, bottom: -30, far: 150 });
    d.shadow.mapSize.set(2048, 2048);
    sc.add(d);

    const pl = (geo: any, c: number, y: number) => {
      const m = new W.Mesh(geo, M(c));
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      m.receiveShadow = true;
      sc.add(m);
    };

    for (let i = 0; i < 5; i++) {
      pl(new W.RingGeometry(i ? i * 11 : 0, i * 11 + 11, 64), i % 2 ? 0x3d8a3a : 0x46a043, 0);
    }
    pl(new W.RingGeometry(47.6, 48.3, 64), 0xffffff, 0.03);
    pl(new W.PlaneGeometry(3.2, 22), 0xd9c08a, 0.02);

    const wall = new W.Mesh(
      new W.CylinderGeometry(72, 52, 12, 64, 1, true),
      new W.MeshStandardMaterial({ color: 0x2a3a66, side: W.DoubleSide }),
    );
    wall.position.y = 6;
    sc.add(wall);

    const bd = new W.Mesh(
      new W.CylinderGeometry(50, 50, 1.2, 64, 1, true),
      new W.MeshStandardMaterial({ color: 0xd23b4a, side: W.BackSide }),
    );
    bd.position.y = 0.6;
    sc.add(bd);

    {
      const N = 1100;
      const b = new W.InstancedMesh(
        new W.CylinderGeometry(0.32, 0.38, 0.9, 6),
        new W.MeshStandardMaterial({ roughness: 0.9 }),
        N,
      );
      const h = new W.InstancedMesh(
        new W.SphereGeometry(0.25, 8, 6),
        new W.MeshStandardMaterial({ roughness: 0.8 }),
        N,
      );
      const d2: Array<[number, number, number]> = [];
      for (let i = 0; i < N; i++) {
        const t = i % 6;
        d2.push([54 + t * 3.4 + R() * 0.9, R() * 6.283, 1.3 + t * 2.15]);
        b.setColorAt(
          i,
          new W.Color(pick([0xff5c6c, 0xfbbf24, 0x22d3a0, 0xffffff, 0x3b82f6, 0xf97316, 0x10b981])),
        );
        h.setColorAt(i, new W.Color(pick([0xc68642, 0x8d5524, 0xe0ac69, 0x6f4524])));
      }
      sc.add(b, h);
      this.T.cw = { b, h, d: d2 };
    }

    this.T.st = [];
    [-10, 10].forEach((z) => {
      [-0.12, 0, 0.12].forEach((x) => {
        const m = new W.Mesh(new W.CylinderGeometry(0.025, 0.025, 0.72, 6), M(0xf5e9c8));
        m.position.set(x, 0.36, z);
        m.castShadow = true;
        sc.add(m);
        if (z > 0) this.T.st.push(m);
      });
    });

    this.T.bl = [-0.06, 0.06].map((x) => {
      const m = new W.Mesh(new W.CylinderGeometry(0.015, 0.015, 0.11, 6), M(0xf5e9c8));
      m.rotation.z = 1.57;
      m.position.set(x, 0.74, 10);
      sc.add(m);
      return m;
    });

    this.T.ball = new W.Mesh(new W.SphereGeometry(0.12, 12, 10), M(0xc0262d));
    this.T.ball.castShadow = true;
    sc.add(this.T.ball);
    this.T.pg = new W.Group();
    sc.add(this.T.pg);
  }

  private mk(col: number, role?: number): any {
    const W = THREE;
    const g = new W.Group();
    const M = (c: number, r?: number) => new W.MeshStandardMaterial({ color: c, roughness: r || 0.7 });
    const sk = pick([0xc68642, 0x8d5524, 0xe0ac69, 0x6f4524]);
    const add = (p: any, geo: any, c: number, x: number, y: number, z: number) => {
      const m = new W.Mesh(geo, M(c));
      m.position.set(x, y, z);
      m.castShadow = true;
      p.add(m);
      return m;
    };
    const cy = (a: number, b: number, h: number, s?: number) =>
      new W.CylinderGeometry(a, b, h, s || 10);

    [-0.13, 0.13].forEach((x) => {
      add(g, cy(0.1, 0.075, 0.85), 0xf2f2f2, x, 0.5, 0);
      add(g, new W.BoxGeometry(0.14, 0.08, 0.3), 0x222222, x, 0.05, 0.05);
      if (role === 1 || role === 3) add(g, new W.BoxGeometry(0.17, 0.45, 0.09), 0xffffff, x, 0.32, 0.1);
    });

    add(g, new W.BoxGeometry(0.5, 0.16, 0.3), 0xf2f2f2, 0, 0.95, 0);
    add(g, cy(0.27, 0.22, 0.7, 12), col, 0, 1.3, 0);
    const sh = add(g, new W.SphereGeometry(0.27, 12, 8), col, 0, 1.62, 0);
    sh.scale.set(1.2, 0.55, 0.8);
    add(g, cy(0.07, 0.07, 0.1, 8), sk, 0, 1.74, 0);

    g.userData.arms = [-1, 1].map((s) => {
      const a = new W.Group();
      a.position.set(s * 0.34, 1.6, 0);
      add(a, cy(0.065, 0.055, 0.34, 8), col, 0, -0.17, 0);
      add(a, cy(0.05, 0.04, 0.3, 8), sk, 0, -0.45, 0);
      add(a, new W.SphereGeometry(0.07, 8, 6), role === 1 || role === 3 ? 0xffffff : sk, 0, -0.62, 0);
      if (role === 0 || role === 3) a.rotation.x = -0.35;
      g.add(a);
      return a;
    });

    add(g, new W.SphereGeometry(0.17, 14, 12), sk, 0, 1.93, 0);

    if (role === 1) {
      add(g, new W.SphereGeometry(0.21, 14, 8, 0, 6.3, 0, 1.6), 0x1a2a5a, 0, 1.95, 0);
      add(g, new W.BoxGeometry(0.24, 0.13, 0.02), 0x999999, 0, 1.86, 0.2);
      const b = new W.Group();
      add(b, new W.BoxGeometry(0.13, 0.65, 0.045), 0xe3c27d, 0, -0.42, 0);
      add(b, cy(0.02, 0.02, 0.3, 6), 0x333333, 0, -0.05, 0);
      b.position.set(0.3, 1.15, 0.35);
      g.add(b);
      g.userData.bat = b;
    } else {
      add(g, new W.SphereGeometry(0.19, 14, 8, 0, 6.3, 0, 1.45), col, 0, 1.99, 0);
      add(g, new W.BoxGeometry(0.2, 0.02, 0.16), col, 0, 1.97, 0.17);
    }

    return g;
  }

  private buildP(): void {
    const T = this.T;
    if (!T.pg) return;
    while (T.pg.children.length) T.pg.remove(T.pg.children[0]);

    const cb = COL[this.G.bat];
    const cf = COL[this.G.bat === "you" ? "bot" : "you"];

    T.batter = this.mk(cb, 1);
    T.batter.position.set(-0.7, 0, 9.7);
    T.batter.rotation.y = Math.PI;

    T.bowler = this.mk(cf, 2);
    const kp = this.mk(cf, 3);
    kp.position.set(0.3, 0, 13.5);
    kp.rotation.y = Math.PI;
    T.pg.add(T.batter, T.bowler, kp);

    T.fl = [];
    FP.forEach(([x, z]) => {
      const f = this.mk(cf);
      f.position.set(x, 0, z);
      f.lookAt(0, 0, 10);
      T.pg.add(f);
      T.fl.push(f);
    });

    const um = this.mk(0xd62839, 5);
    um.position.set(-1.7, 0, -11.6);
    um.lookAt(0, 0, 9);
    T.ump = um;
    T.pg.add(um);
  }

  private crowdUpd(now: number, amp: number): void {
    const c = this.T.cw;
    if (!c) return;
    const o = new THREE.Object3D();
    const tm = now / 1000;
    c.d.forEach(([r, a, y]: [number, number, number], i: number) => {
      const j = Math.max(0, Math.sin(tm * 6 + a * 5)) * amp;
      o.position.set(Math.sin(a) * r, y + 0.45 + j, Math.cos(a) * r);
      o.updateMatrix();
      c.b.setMatrixAt(i, o.matrix);
      o.position.y = y + 1.1 + j;
      o.updateMatrix();
      c.h.setMatrixAt(i, o.matrix);
    });
    c.b.instanceMatrix.needsUpdate = true;
    c.h.instanceMatrix.needsUpdate = true;
  }

  private draw3(s: AnimState): void {
    const T = this.T;
    if (!T.r || !T.batter || !T.bowler || !T.ump) return;

    this.crowdUpd(performance.now(), 0.06 + (T.ex || 0) * 0.8);
    T.bowler.position.set(0.5, 0, s.bz);

    const ar = T.bowler.userData.arms;
    const tt = s.t || 0;
    ar[0].rotation.x = tt < 0.7 ? Math.sin(tt * 16) * 0.8 : -Math.min(3.1, Math.max(0, (tt - 0.55) * 20));
    ar[1].rotation.x = tt < 0.7 ? -Math.sin(tt * 16) * 0.8 : 0;

    T.batter.userData.bat.rotation.x = -1.1 + 2.5 * s.sw;

    const ht = s.st ? Math.min(0.9, Math.max(0, s.t - 1.4)) : 0;
    T.st.forEach((m: any, i: number) => {
      const d = i - 1;
      m.position.set(d * 0.12 + d * ht * 2.5, Math.max(0.05, 0.36 + ht * 4.5 - ht * ht * 9), 10 + ht * (2 + i) * 1.6);
      m.rotation.set(ht * (6 + i * 2), 0, d * ht * 5);
    });

    T.bl.forEach((m: any, i: number) => {
      const d = i ? 1 : -1;
      m.position.set(d * 0.06 + d * ht * 3, Math.max(0.05, 0.74 + ht * 6 - ht * ht * 10), 10 + ht * 4);
      m.rotation.set(ht * 9, 0, 1.57 + ht * 5);
    });

    const u = T.ump.userData.arms;
    const sg = T.sig && performance.now() < T.sig[1] ? T.sig[0] : null;
    u[0].rotation.set(0, 0, 0);
    u[1].rotation.set(0, 0, 0);
    if (sg === "W") u[1].rotation.x = -3.1;
    else if (sg === 6) u[0].rotation.x = u[1].rotation.x = -3.1;
    else if (sg === 4) {
      u[1].rotation.x = -1.5;
      u[1].rotation.z = Math.sin(performance.now() / 90) * 0.6;
    } else if (sg === "wd" || sg === "nb") {
      u[0].rotation.z = -1.5;
      u[1].rotation.z = 1.5;
    }

    T.fl.forEach((f: any, i: number) => {
      f.userData.arms.forEach((a: any) => {
        a.rotation.x = this.A && this.A.ty === "c" && this.A.fi === i && s.f > 0.6 ? -2.3 : -0.35;
      });
    });

    T.ball.position.set(s.x, s.y, s.z);

    T.c.position.set(3, 4.8, -21);
    T.c.lookAt(s.x * 0.3 * s.f, 1.5, 6 + (s.z - 6) * 0.35 * (s.f > 0 ? 1 : 0));
    T.r.render(T.s, T.c);
  }

  /* ── 2D scene ──────────────────────────────────────────────────── */

  private draw2(s: AnimState): void {
    const c = this.q<HTMLCanvasElement>("#tc-c2");
    const x_ = c.getContext("2d");
    if (!x_) return;

    const w = c.width;
    const h = c.height;
    const k = h / 118;
    const X = (a: number) => w / 2 + a * k;
    const Z = (b: number) => h / 2 + b * k;

    const person = (Xf: (n: number) => number, Zf: (n: number) => number, px: number, pz: number, col: string) => {
      x_.fillStyle = "#000000";
      x_.beginPath();
      x_.ellipse(Xf(px) + 2, Zf(pz) + 2, 1.7 * k, 1.2 * k, 0, 0, 7);
      x_.fill();
      x_.fillStyle = col;
      x_.beginPath();
      x_.ellipse(Xf(px), Zf(pz), 1.5 * k, 1 * k, 0, 0, 7);
      x_.fill();
      x_.fillStyle = "#8F8F8F";
      x_.beginPath();
      x_.arc(Xf(px), Zf(pz), 0.75 * k, 0, 7);
      x_.fill();
      x_.fillStyle = col;
      x_.beginPath();
      x_.arc(Xf(px), Zf(pz), 0.75 * k, 3.4, 6.1);
      x_.fill();
    };

    x_.fillStyle = "#212121";
    x_.fillRect(0, 0, w, h);
    x_.fillStyle = "#3A3A3A";
    x_.beginPath();
    x_.arc(X(0), Z(0), 60 * k, 0, 7);
    x_.fill();

    const tm = performance.now() / 90;
    D2.forEach(([r, a, color]) => {
      x_.fillStyle = color;
      x_.beginPath();
      x_.arc(
        X(Math.sin(a) * r),
        Z(Math.cos(a) * r) - Math.max(0, Math.sin(tm + a * 7)) * (this.T.ex || 0) * k,
        0.9 * k,
        0,
        7,
      );
      x_.fill();
    });

    for (let i = 5; i >= 1; i--) {
      x_.fillStyle = i % 2 ? "#868686" : "#747474";
      x_.beginPath();
      x_.arc(X(0), Z(0), i * 11 * k, 0, 7);
      x_.fill();
    }

    x_.strokeStyle = "#FFFFFF";
    x_.lineWidth = 2;
    x_.beginPath();
    x_.arc(X(0), Z(0), 48 * k, 0, 7);
    x_.stroke();
    x_.setLineDash([5, 6]);
    x_.globalAlpha = 0.4;
    x_.beginPath();
    x_.arc(X(0), Z(0), 27 * k, 0, 7);
    x_.stroke();
    x_.setLineDash([]);
    x_.globalAlpha = 1;

    x_.fillStyle = "#C1C1C1";
    x_.fillRect(X(-1.6), Z(-11), 3.2 * k, 22 * k);
    x_.fillStyle = "#FFFFFF";
    [-9, 9].forEach((z) => x_.fillRect(X(-1.6), Z(z), 3.2 * k, 0.12 * k));

    x_.fillStyle = "#E9E9E9";
    [-10, 10].forEach((z) => {
      const b = z > 0 && s.st;
      [-0.12, 0, 0.12].forEach((a, i) => {
        x_.fillRect(
          X(a + (b ? i * 0.6 - 0.3 : 0)),
          Z(z + (b ? i * 0.5 : 0)),
          0.1 * k,
          0.1 * k,
        );
      });
    });

    const hx = (n: First) => "#" + COL[n].toString(16).padStart(6, "0");
    const cb = hx(this.G.bat);
    const cf = hx(this.G.bat === "you" ? "bot" : "you");

    FP.forEach(([a, b]) => person(X, Z, a, b, cf));
    person(X, Z, 0.3, 13.5, cf);
    person(X, Z, 0.5, s.bz, cf);
    person(X, Z, -0.7, 9.7, cb);
    person(X, Z, -1.7, -11.6, "#4E4E4E");

    x_.strokeStyle = "#C4C4C4";
    x_.lineWidth = 0.35 * k;
    x_.beginPath();
    x_.moveTo(X(-0.3), Z(9.7));
    x_.lineTo(X(-0.3 + Math.sin(s.sw * 3) * 1.2), Z(8.1 + s.sw * 2));
    x_.stroke();

    if (this.A) {
      const l = this.trail[this.trail.length - 1];
      if (!l || l[0] !== s.x || l[1] !== s.z) this.trail.push([s.x, s.z]);
    }
    x_.strokeStyle = "#FFFFFF";
    x_.lineWidth = 2;
    x_.beginPath();
    this.trail.forEach((p, i) => {
      if (i) x_.lineTo(X(p[0]), Z(p[1]));
      else x_.moveTo(X(p[0]), Z(p[1]));
    });
    x_.stroke();

    x_.fillStyle = "#000000";
    x_.beginPath();
    x_.arc(X(s.x), Z(s.z), 0.45 * k, 0, 7);
    x_.fill();
    x_.fillStyle = "#5F5F5F";
    x_.beginPath();
    x_.arc(X(s.x), Z(s.z) - s.y * k * 0.6, 0.55 * k, 0, 7);
    x_.fill();
  }

  /* ── Teardown helpers ──────────────────────────────────────────── */

  private dispose3(): void {
    const T = this.T;
    if (!T || !T.r) {
      this.T = {};
      return;
    }

    if (T.s) {
      T.s.traverse((obj: any) => {
        if (obj.geometry) obj.geometry.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (!m) continue;
          for (const key of Object.keys(m)) {
            const value = m[key];
            if (value && value.isTexture) value.dispose();
          }
          m.dispose();
        }
      });
      T.s.clear();
    }

    const r = T.r;
    const canvas = r.domElement as HTMLCanvasElement | undefined;
    r.dispose();
    r.forceContextLoss?.();
    canvas?.parentNode?.removeChild(canvas);

    this.T = {};
  }

  /* ── Small utilities ───────────────────────────────────────────── */

  private q<T extends HTMLElement = HTMLElement>(sel: string): T {
    const el = this.root.querySelector<T>(sel);
    if (!el) throw new Error(`Typing Cricket: missing ${sel}`);
    return el;
  }

  private on(sel: string, type: string, fn: () => void): void {
    this.q(sel).addEventListener(type, fn, { signal: this.abort!.signal });
  }

  private show(id: "tc-setup" | "tc-toss" | "tc-game"): void {
    (["tc-setup", "tc-toss", "tc-game"] as const).forEach((s) => {
      this.q("#" + s).classList.toggle("hid", s !== id);
    });
  }

  private setT(fn: () => void, ms: number): number {
    const id = window.setTimeout(() => {
      this.timers.delete(id);
      if (!this.destroyed) fn();
    }, ms);
    this.timers.add(id);
    return id;
  }

  private setI(fn: () => void, ms: number): number {
    const id = window.setInterval(fn, ms);
    this.timers.add(id);
    return id;
  }

  private clearT(id: number | undefined): void {
    if (id === undefined) return;
    clearTimeout(id);
    this.timers.delete(id);
  }

  private clearI(id: number): void {
    clearInterval(id);
    this.timers.delete(id);
  }

  private clearTimers(): void {
    this.timers.forEach((id) => {
      clearTimeout(id);
      clearInterval(id);
    });
    this.timers.clear();
  }
}

function nm(b: First): string {
  return b === "you" ? "YOU" : "BOT";
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>]/g, (c) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : "&gt;"));
}
