import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { GameEngine } from "../game/GameEngine";
import type { EnemyRuntime, FloatingText } from "../game/types";
import { runtimeView } from "./runtimeView";

/*
 * DOM projection layer.
 *
 * Enemy words float over the battlefield in crisp text rather than as textures
 * in the 3D scene, so they stay readable at any distance and cost nothing on the
 * GPU. Everything is written imperatively from one rAF loop — no React render
 * happens while the player types.
 */

interface Label {
  root: HTMLDivElement;
  name: HTMLSpanElement;
  meta: HTMLSpanElement;
  pip: HTMLDivElement;
  health: HTMLDivElement;
  word: HTMLDivElement;
  bar: HTMLDivElement;
  barWrap: HTMLDivElement;
  hpCount: number;
  lastWord: string;
  lastTyped: number;
  lastWrong: string;
  lastLocked: boolean;
}

const FONT = '"Barlow Condensed", "Arial Narrow", ui-sans-serif, system-ui, sans-serif';
const MONO = 'ui-monospace, "Cascadia Mono", "SFMono-Regular", Consolas, monospace';

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  style: Partial<CSSStyleDeclaration>,
  parent?: HTMLElement,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node.style, style);
  if (parent) parent.appendChild(node);
  return node;
}

function createLabel(container: HTMLDivElement): Label {
  const root = el(
    "div",
    {
      position: "absolute",
      left: "0px",
      top: "0px",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      gap: "3px",
      transform: "translate(-50%, -100%)",
      transformOrigin: "50% 100%",
      willChange: "transform, opacity, left, top",
      pointerEvents: "none",
      whiteSpace: "nowrap",
      zIndex: "3",
    },
    container,
  );

  const head = el(
    "div",
    {
      display: "flex",
      alignItems: "center",
      gap: "6px",
      padding: "2px 8px 2px 5px",
      background: "linear-gradient(100deg, rgba(47, 156, 144, 0.82), rgba(47, 156, 144, 0.42))",
      border: "1px solid rgba(150,170,150,0.22)",
      borderRadius: "2px",
      backdropFilter: "blur(3px)",
      fontFamily: FONT,
    },
    root,
  );

  const pip = el(
    "div",
    {
      width: "3px",
      height: "12px",
      background: "#43C0B1",
      boxShadow: "0 0 6px currentColor",
      transform: "skewX(-14deg)",
    },
    head,
  );

  const name = el(
    "span",
    {
      fontSize: "10px",
      fontWeight: "700",
      letterSpacing: "1.3px",
      color: "rgba(239, 239, 239, 0.92)",
      textShadow: "0 1px 2px rgba(0,0,0,0.8)",
    },
    head,
  );

  const health = el("div", { display: "flex", gap: "2px", alignItems: "center" }, head);
  const meta = el(
    "span",
    {
      fontSize: "9px",
      letterSpacing: "0.6px",
      color: "rgba(201, 201, 201, 0.62)",
      fontVariantNumeric: "tabular-nums",
    },
    head,
  );

  const wordWrap = el(
    "div",
    {
      padding: "3px 10px 4px",
      background: "rgba(47, 156, 144, 0.66)",
      border: "1px solid rgba(150,170,150,0.16)",
      borderRadius: "2px",
      fontFamily: MONO,
      lineHeight: "1",
    },
    root,
  );

  const word = el(
    "div",
    {
      fontSize: "16px",
      fontWeight: "700",
      letterSpacing: "2.4px",
      color: "rgba(235, 235, 235, 0.85)",
      textShadow: "0 1px 3px rgba(0,0,0,0.9)",
    },
    wordWrap,
  );

  const barWrap = el(
    "div",
    {
      width: "100%",
      height: "2px",
      background: "rgba(255,255,255,0.12)",
      overflow: "hidden",
      borderRadius: "1px",
    },
    wordWrap,
  );

  const bar = el(
    "div",
    {
      width: "100%",
      height: "100%",
      background: "#43C0B1",
      transformOrigin: "left center",
      transition: "background-color 0.2s linear",
    },
    barWrap,
  );

  return {
    root,
    name,
    meta,
    pip,
    health,
    word,
    bar,
    barWrap,
    hpCount: -1,
    lastWord: "",
    lastTyped: -1,
    lastWrong: "",
    lastLocked: false,
  };
}

function buildWord(
  enemy: EnemyRuntime,
  locked: boolean,
  wrong: string,
  accent: string,
): string {
  let html = "";
  for (let i = 0; i < enemy.word.length; i += 1) {
    const raw = enemy.word[i];
    const ch = /^[A-Z]$/.test(raw) ? raw : "•";
    if (i < enemy.typed) {
      html += `<span style="color:${accent};opacity:0.95;text-shadow:0 0 8px ${accent}66">${ch}</span>`;
    } else if (i === enemy.typed && locked) {
      if (wrong) {
        html += `<span style="color:#7C7C7C;border-bottom:2px solid #7C7C7C;text-shadow:0 0 10px #7C7C7C">${ch}</span>`;
      } else {
        html += `<span style="color:#FFFFFF;border-bottom:2px solid ${accent};text-shadow:0 0 9px ${accent}aa">${ch}</span>`;
      }
    } else {
      html += `<span style="color:rgba(224, 224, 224, 0.66)">${ch}</span>`;
    }
  }
  return html;
}

function visibilityOpacity(distance: number): number {
  if (distance > 95) return 0;
  if (distance < 55) return 1;
  return Math.max(0, 1 - (distance - 55) / 40);
}

export function WorldOverlay({ engine }: { engine: GameEngine }) {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = host.current;
    if (!container) return;

    const labels = new Map<number, Label>();
    const texts: HTMLDivElement[] = [];
    for (let i = 0; i < 26; i += 1) {
      texts.push(
        el(
          "div",
          {
            position: "absolute",
            left: "0px",
            top: "0px",
            fontFamily: FONT,
            fontWeight: "700",
            letterSpacing: "0.6px",
            transform: "translate(-50%, -100%)",
            willChange: "transform, opacity, left, top",
            textShadow: "0 2px 8px rgba(0,0,0,0.9)",
            pointerEvents: "none",
            display: "none",
            zIndex: "4",
          },
          container,
        ),
      );
    }

    const bracket = el(
      "div",
      {
        position: "absolute",
        left: "0px",
        top: "0px",
        display: "none",
        pointerEvents: "none",
        zIndex: "5",
        transform: "translate(-50%, -50%)",
      },
      container,
    );
    const corners: HTMLDivElement[] = [];
    for (let i = 0; i < 4; i += 1) {
      corners.push(
        el(
          "div",
          {
            position: "absolute",
            width: "13px",
            height: "13px",
            borderColor: "rgba(207, 207, 207, 0.9)",
            borderStyle: "solid",
            borderWidth: "0",
            filter: "drop-shadow(0 0 4px rgba(207, 207, 207, 0.6))",
          },
          bracket,
        ),
      );
    }
    corners[0].style.left = "0";
    corners[0].style.top = "0";
    corners[0].style.borderLeftWidth = "2px";
    corners[0].style.borderTopWidth = "2px";
    corners[1].style.right = "0";
    corners[1].style.top = "0";
    corners[1].style.borderRightWidth = "2px";
    corners[1].style.borderTopWidth = "2px";
    corners[2].style.left = "0";
    corners[2].style.bottom = "0";
    corners[2].style.borderLeftWidth = "2px";
    corners[2].style.borderBottomWidth = "2px";
    corners[3].style.right = "0";
    corners[3].style.bottom = "0";
    corners[3].style.borderRightWidth = "2px";
    corners[3].style.borderBottomWidth = "2px";

    const vec = new THREE.Vector3();
    let raf = 0;

    const project = (x: number, y: number, z: number): { x: number; y: number; behind: boolean } | null => {
      const camera = runtimeView.camera;
      if (!camera) return null;
      vec.set(x, y, z).project(camera);
      return {
        x: (vec.x * 0.5 + 0.5) * container.clientWidth,
        y: (-vec.y * 0.5 + 0.5) * container.clientHeight,
        behind: vec.z > 1,
      };
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const camera = runtimeView.camera;
      if (!camera) return;
      const width = container.clientWidth;
      const height = container.clientHeight;
      if (width === 0 || height === 0) return;

      const accent = engine.level.theme.uiAccent;
      const lockedId = engine.typing.lockedId;
      const wrong = engine.typing.recentWrong();
      const live = new Set<number>();
      const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];

      // The locked hostile keeps its true anchor; everyone else in the same
      // screen neighbourhood stacks upward so clustered words stay readable.
      const ordered = [...engine.enemies].sort(
        (a, b) =>
          (a.id === lockedId ? 0 : 1) - (b.id === lockedId ? 0 : 1) || a.id - b.id,
      );

      for (const enemy of ordered) {
        if (enemy.killed || enemy.hp <= 0 || !enemy.word) continue;
        if (enemy.state === "dying" || enemy.state === "dead") continue;
        if (enemy.state === "entering" && enemy.entrance < 0.35) continue;
        live.add(enemy.id);

        let label = labels.get(enemy.id);
        if (!label) {
          label = createLabel(container);
          labels.set(enemy.id, label);
        }

        const dist = Math.hypot(enemy.x - engine.player.x, enemy.z - engine.player.z);
        const anchor = project(enemy.x, 2.12 * enemy.scale + 0.35, enemy.z);
        const opacity = visibilityOpacity(dist) * Math.min(1, enemy.entrance + 0.1);
        if (!anchor || anchor.behind || opacity <= 0.02) {
          label.root.style.opacity = "0";
          continue;
        }
        if (anchor.x < -160 || anchor.x > width + 160 || anchor.y < -80 || anchor.y > height + 80) {
          label.root.style.opacity = "0";
          continue;
        }

        const locked = lockedId === enemy.id;
        const scale = Math.min(1.14, Math.max(0.78, 34 / Math.max(8, dist)));
        const boxW = Math.max(120, enemy.word.length * 15 + 26) * scale;
        const boxH = 56 * scale;
        let topY = anchor.y;
        for (let guard = 0; guard < 5; guard += 1) {
          const hit = placed.some(
            (box) =>
              anchor.x + boxW / 2 > box.x0 &&
              anchor.x - boxW / 2 < box.x1 &&
              topY > box.y0 &&
              topY - boxH < box.y1,
          );
          if (!hit) break;
          topY = Math.max(70, topY - boxH - 4);
        }
        placed.push({
          x0: anchor.x - boxW / 2,
          x1: anchor.x + boxW / 2,
          y0: topY - boxH,
          y1: topY,
        });
        label.root.style.left = `${anchor.x}px`;
        label.root.style.top = `${topY}px`;
        label.root.style.transform = `translate(-50%, -100%) scale(${scale.toFixed(3)})`;
        label.root.style.opacity = opacity.toFixed(3);
        label.root.style.zIndex = locked ? "6" : "3";

        const accentColor = enemy.arch.accent;
        label.pip.style.background = accentColor;
        label.pip.style.color = accentColor;
        label.name.textContent = enemy.isBoss
          ? enemy.bossName ?? enemy.arch.name
          : enemy.arch.name;
        label.name.style.color = locked ? "#FFFFFF" : "rgba(239, 239, 239, 0.88)";

        if (label.hpCount !== enemy.maxHp) {
          label.health.replaceChildren();
          for (let i = 0; i < Math.min(12, enemy.maxHp); i += 1) {
            el(
              "div",
              {
                width: "5px",
                height: "5px",
                background: "rgba(255,255,255,0.18)",
                transform: "skewX(-14deg)",
              },
              label.health,
            );
          }
          label.hpCount = enemy.maxHp;
        }
        for (let i = 0; i < label.health.children.length; i += 1) {
          const seg = label.health.children[i] as HTMLDivElement;
          seg.style.background =
            i < enemy.hp ? accentColor : "rgba(255,255,255,0.14)";
        }

        const urgency = 1 - Math.min(1, enemy.timer / Math.max(0.01, enemy.timerTotal));
        label.meta.textContent = `${Math.round(dist)}M · ${Math.max(0, enemy.timer).toFixed(1)}s`;
        label.meta.style.color =
          urgency > 0.82 ? "#A2A2A2" : urgency > 0.6 ? "#CACACA" : "rgba(201, 201, 201, 0.62)";

        if (
          label.lastWord !== enemy.word ||
          label.lastTyped !== enemy.typed ||
          label.lastWrong !== wrong ||
          label.lastLocked !== locked
        ) {
          label.word.innerHTML = buildWord(enemy, locked, wrong, accentColor);
          label.lastWord = enemy.word;
          label.lastTyped = enemy.typed;
          label.lastWrong = wrong;
          label.lastLocked = locked;
        }

        const ratio = Math.max(0, Math.min(1, enemy.timer / Math.max(0.01, enemy.timerTotal)));
        label.bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
        label.bar.style.background =
          enemy.state === "firing"
            ? "#FFFFFF"
            : urgency > 0.82
              ? "#656565"
              : urgency > 0.6
                ? "#BBBBBB"
                : accentColor;

        label.root.style.filter = locked ? "none" : "saturate(0.82)";
        label.word.parentElement!.style.borderColor = locked
          ? `${accentColor}88`
          : "rgba(150,170,150,0.16)";
        label.word.parentElement!.style.boxShadow = locked
          ? `0 0 18px ${accentColor}33, inset 0 0 12px rgba(0,0,0,0.4)`
          : "inset 0 0 12px rgba(0,0,0,0.35)";
      }

      for (const [id, label] of labels) {
        if (!live.has(id)) {
          label.root.remove();
          labels.delete(id);
        }
      }

      /* ── Target bracket ──────────────────────────────────────────────── */
      const lockedEnemy =
        lockedId !== null ? engine.enemyById(lockedId) : null;
      if (lockedEnemy && !lockedEnemy.killed && lockedEnemy.word) {
        const head = project(lockedEnemy.x, 2.0 * lockedEnemy.scale, lockedEnemy.z);
        const feet = project(lockedEnemy.x, 0, lockedEnemy.z);
        if (head && feet && !head.behind && !feet.behind) {
          const h = Math.abs(feet.y - head.y);
          const w = Math.max(34, h * 0.56);
          bracket.style.display = "block";
          bracket.style.left = `${(head.x + feet.x) / 2}px`;
          bracket.style.top = `${(head.y + feet.y) / 2}px`;
          bracket.style.width = `${w.toFixed(1)}px`;
          bracket.style.height = `${h.toFixed(1)}px`;
          for (const corner of corners) {
            corner.style.borderColor = accent;
            corner.style.filter = `drop-shadow(0 0 5px ${accent}aa)`;
          }
        } else {
          bracket.style.display = "none";
        }
      } else {
        bracket.style.display = "none";
      }

      /* ── Floating combat text ────────────────────────────────────────── */
      const floating = engine.effects.fx.texts;
      for (let i = 0; i < texts.length; i += 1) {
        const node = texts[i];
        const text: FloatingText | undefined = floating[i];
        if (!text) {
          node.style.display = "none";
          continue;
        }
        const p = project(text.x, text.y, text.z);
        if (!p || p.behind) {
          node.style.display = "none";
          continue;
        }
        const t = text.life / text.ttl;
        const dist = camera.position.distanceTo(
          vec.set(text.x, text.y, text.z),
        );
        const scale = Math.min(1.5, Math.max(0.75, 26 / Math.max(8, dist))) * text.scale;
        node.style.display = "block";
        node.style.left = `${p.x}px`;
        node.style.top = `${p.y - t * 44}px`;
        node.style.transform = `translate(-50%, -100%) scale(${scale.toFixed(3)})`;
        node.style.opacity = String(Math.pow(1 - t, 1.1));
        node.style.color = text.color;
        node.style.fontSize = "17px";
        if (node.textContent !== text.text) node.textContent = text.text;
      }
    };

    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      for (const label of labels.values()) label.root.remove();
      labels.clear();
      bracket.remove();
      for (const t of texts) t.remove();
    };
  }, [engine]);

  return (
    <div
      ref={host}
      aria-hidden
      className="tactical-world-overlay"
      style={{
        position: "absolute",
        inset: 0,
        overflow: "hidden",
        pointerEvents: "none",
        zIndex: 10,
      }}
    />
  );
}
