/**
 * Typing Bubble Trouble — the picture.
 *
 * The original game's drawing code, moved off the page's one global `ctx` and
 * onto a context that is handed in. Every gradient, colour, radius and
 * position is the original's.
 *
 * The renderer works in the game's own 900 × 520 logical units. The caller
 * sets up the transform that maps those units onto the canvas's real pixels,
 * so the same code draws correctly on a phone, on a 4K monitor and on a
 * high-DPI screen without a single magic number changing.
 */

import type { BubbleTroubleEngine } from "./engine";
import { FLOOR, PLAY_HEIGHT, PLAY_WIDTH, PRACTICE_LIMIT } from "./engine";
import { BUBBLE_COLORS } from "./types";

/**
 * Draw one frame.
 *
 * The order is the original's: sky, flash, the spiky ceiling, the chain, the
 * bubbles, the player, the hint, the floating numbers, the banner, and finally
 * the HUD.
 */
export function renderBubbleTrouble(
  ctx: CanvasRenderingContext2D,
  game: BubbleTroubleEngine,
): void {
  const W = PLAY_WIDTH;
  const H = PLAY_HEIGHT;

  const sky = ctx.createLinearGradient(0, 0, W, H);
  sky.addColorStop(0, "#1F1F1F");
  sky.addColorStop(0.3, "#222222");
  sky.addColorStop(0.6, "#3F3F3F");
  sky.addColorStop(1, "#8E8E8E");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  if (game.flash > 0) {
    ctx.fillStyle = "rgba(255,255,255,.12)";
    ctx.fillRect(0, 0, W, H);
  }

  /* The spiky ceiling the bubbles bounce off. */
  ctx.fillStyle = "#DDDDDD";
  for (let x = 0; x < W; x += 8) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + 4, 12);
    ctx.lineTo(x + 8, 0);
    ctx.fill();
  }

  if (game.rope) drawChain(ctx, game);

  for (const b of game.bubbles) {
    /*
     * Every bubble is painted in its own neutral or teal step. The sphere,
     * highlight, bright target ring and letters keep the original layout —
     * only the paint changes.
     */
    const color = BUBBLE_COLORS[b.color % BUBBLE_COLORS.length];
    const rg = ctx.createRadialGradient(
      b.x - b.r * 0.35,
      b.y - b.r * 0.35,
      b.r * 0.1,
      b.x,
      b.y,
      b.r,
    );
    rg.addColorStop(0, color.light);
    rg.addColorStop(1, color.dark);
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.r, 0, 7);
    ctx.fill();

    /* The targeted bubble wears a bright ring. */
    if (b === game.target) {
      ctx.strokeStyle = "#DBDBDB";
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.font = "bold " + Math.max(13, b.r * 0.6) + "px monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    const w = ctx.measureText(b.word).width;
    let x = b.x - w / 2;
    for (let i = 0; i < b.word.length; i++) {
      ctx.fillStyle = b === game.target && i < b.typed ? "#DBDBDB" : "#FFFFFF";
      ctx.strokeStyle = "rgba(0,0,0,.6)";
      ctx.lineWidth = 3;
      ctx.strokeText(b.word[i], x, b.y);
      ctx.fillText(b.word[i], x, b.y);
      x += w / b.word.length;
    }
  }

  /* The player blinks while invulnerable. */
  if (!(game.inv > 0 && game.frame % 8 < 4)) {
    drawPlayer(ctx, game.player.x);
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  /* The opening hint, until the first point is scored. */
  if (game.phase === "play" && game.score === 0 && game.level === 1) {
    ctx.font = "bold 20px system-ui";
    ctx.fillStyle = "#FFFFFF";
    ctx.fillText(
      game.target
        ? "Now type the rest: → " +
            game.target.word.slice(game.target.typed).toUpperCase()
        : "Type the first letter of any bubble",
      W / 2,
      H / 2 - 120,
    );
  }

  /* The score and damage numbers drifting upwards. */
  for (const f of game.floats) {
    ctx.globalAlpha = 1 - f.t / 50;
    ctx.font = "bold 24px system-ui";
    ctx.fillStyle = f.c;
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 3;
    ctx.strokeText(f.s, f.x, f.y - f.t);
    ctx.fillText(f.s, f.x, f.y - f.t);
    ctx.globalAlpha = 1;
  }

  /* The thousand-point banner. */
  if (game.banner > 0) {
    ctx.font = "bold 44px system-ui";
    ctx.fillStyle = "#DBDBDB";
    ctx.strokeStyle = "#000000";
    ctx.lineWidth = 5;
    ctx.strokeText("REAL GAME START!", W / 2, H / 2 - 60);
    ctx.fillText("REAL GAME START!", W / 2, H / 2 - 60);
  }

  drawHud(ctx, game);
}

/** The chain, climbing from the player towards the bubble. */
function drawChain(ctx: CanvasRenderingContext2D, game: BubbleTroubleEngine): void {
  const rope = game.rope;
  if (!rope) return;

  const x = rope.x;
  ctx.save();
  ctx.lineWidth = 2.5;
  let i = 0;
  for (let y = FLOOR - 34; y > rope.top; y -= 9, i++) {
    ctx.strokeStyle = i % 2 ? "#8D93A3" : "#F0F0F0";
    ctx.beginPath();
    ctx.ellipse(x, y, i % 2 ? 2 : 5, 6, 0, 0, 7);
    ctx.stroke();
  }
  ctx.fillStyle = "#D1D1D1";
  ctx.strokeStyle = "#5E5E5E";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, rope.top - 13);
  ctx.lineTo(x - 7, rope.top + 3);
  ctx.lineTo(x + 7, rope.top + 3);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/**
 * The player.
 *
 * The original game draws two characters and calls this one — the blue-shirted
 * figure with the round head. The second character, the dark one with the
 * pointed ears, was drawn by a function the original never calls; it is kept
 * here as `drawAlternatePlayer` so nothing from the source is lost.
 */
function drawPlayer(ctx: CanvasRenderingContext2D, p: number): void {
  const y = FLOOR;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath();
  ctx.ellipse(p, y, 20, 5, 0, 0, 7);
  ctx.fill();

  ctx.strokeStyle = "#343434";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(p - 5, y - 20);
  ctx.lineTo(p - 6, y - 7);
  ctx.moveTo(p + 5, y - 20);
  ctx.lineTo(p + 6, y - 7);
  ctx.stroke();

  ctx.fillStyle = "#F4F4F4";
  ctx.strokeStyle = "#333333";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(p - 7, y - 3, 8, 4, 0, 0, 7);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(p + 7, y - 3, 8, 4, 0, 0, 7);
  ctx.fill();
  ctx.stroke();

  const body = ctx.createLinearGradient(0, y - 42, 0, y - 18);
  body.addColorStop(0, "#979797");
  body.addColorStop(1, "#5A5A5A");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(p - 9, y - 42);
  ctx.lineTo(p + 9, y - 42);
  ctx.quadraticCurveTo(p + 14, y - 30, p + 11, y - 18);
  ctx.lineTo(p - 11, y - 18);
  ctx.quadraticCurveTo(p - 14, y - 30, p - 9, y - 42);
  ctx.fill();

  ctx.fillStyle = "#C2C2C2";
  ctx.fillRect(p - 11, y - 21, 22, 3);

  ctx.strokeStyle = "#717171";
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(p - 9, y - 38);
  ctx.lineTo(p - 15, y - 50);
  ctx.moveTo(p + 9, y - 38);
  ctx.lineTo(p + 15, y - 50);
  ctx.stroke();

  ctx.fillStyle = "#C9C9C9";
  ctx.strokeStyle = "#626262";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(p - 16, y - 53, 4.5, 0, 7);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(p + 16, y - 53, 4.5, 0, 7);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(p, y - 52, 13, 0, 7);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#313131";
  ctx.beginPath();
  ctx.arc(p, y - 54, 13.5, Math.PI, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(p - 5, y - 51, 3.6, 0, 7);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(p + 5, y - 51, 3.6, 0, 7);
  ctx.fill();

  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.arc(p - 5, y - 52.5, 1.8, 0, 7);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(p + 5, y - 52.5, 1.8, 0, 7);
  ctx.fill();

  ctx.strokeStyle = "#434343";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(p, y - 47, 4, 0.2, Math.PI - 0.2);
  ctx.stroke();

  ctx.restore();
}

/**
 * The original's second character, kept for completeness.
 *
 * The source draws this one and never calls it — `drawPlayer2` is the figure
 * on screen — so it is exported rather than deleted: the source is preserved,
 * but nothing depends on it.
 */
export function drawAlternatePlayer(
  ctx: CanvasRenderingContext2D,
  p: number,
): void {
  const y = FLOOR;
  ctx.save();
  ctx.lineCap = "round";

  ctx.fillStyle = "rgba(0,0,0,.35)";
  ctx.beginPath();
  ctx.ellipse(p, y, 20, 5, 0, 0, 7);
  ctx.fill();

  ctx.strokeStyle = "#1A1A1A";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(p + 10, y - 14);
  ctx.quadraticCurveTo(p + 30, y - 10, p + 25, y - 28);
  ctx.stroke();

  ctx.fillStyle = "#1A1A1A";
  ctx.beginPath();
  ctx.moveTo(p + 25, y - 27);
  ctx.lineTo(p + 19, y - 34);
  ctx.lineTo(p + 31, y - 34);
  ctx.fill();

  ctx.fillStyle = "#B3B3B3";
  ctx.beginPath();
  ctx.ellipse(p - 8, y - 3, 9, 4, 0, 0, 7);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(p + 8, y - 3, 9, 4, 0, 0, 7);
  ctx.fill();

  const body = ctx.createLinearGradient(p - 17, 0, p + 17, 0);
  body.addColorStop(0, "#0E0E0E");
  body.addColorStop(0.5, "#4A4A52");
  body.addColorStop(1, "#0E0E0E");
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(p - 8, y - 38);
  ctx.lineTo(p + 8, y - 38);
  ctx.lineTo(p + 17, y - 6);
  ctx.quadraticCurveTo(p, y - 1, p - 17, y - 6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#373737";
  ctx.fillRect(p - 9, y - 41, 18, 5);

  ctx.strokeStyle = "#8A8A8A";
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(p - 8, y - 34);
  ctx.lineTo(p - 14, y - 47);
  ctx.moveTo(p + 8, y - 34);
  ctx.lineTo(p + 14, y - 47);
  ctx.stroke();

  ctx.fillStyle = "#111111";
  ctx.beginPath();
  ctx.moveTo(p - 11, y - 59);
  ctx.lineTo(p - 15, y - 73);
  ctx.lineTo(p - 3, y - 63);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(p + 11, y - 59);
  ctx.lineTo(p + 15, y - 73);
  ctx.lineTo(p + 3, y - 63);
  ctx.fill();

  const head = ctx.createRadialGradient(p - 4, y - 55, 2, p, y - 50, 15);
  head.addColorStop(0, "#B9B9B9");
  head.addColorStop(1, "#6D6D6D");
  ctx.fillStyle = head;
  ctx.beginPath();
  ctx.arc(p, y - 50, 14, 0, 7);
  ctx.fill();
  ctx.strokeStyle = "#333333";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = "#FFFFFF";
  ctx.beginPath();
  ctx.arc(p - 5, y - 51, 4, 0, 7);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(p + 5, y - 51, 4, 0, 7);
  ctx.fill();

  ctx.fillStyle = "#000000";
  ctx.beginPath();
  ctx.arc(p - 5, y - 53, 2, 0, 7);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(p + 5, y - 53, 2, 0, 7);
  ctx.fill();

  ctx.strokeStyle = "#212121";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(p, y - 46, 4, 0.2, Math.PI - 0.2);
  ctx.stroke();

  ctx.restore();
}

/** Score, level, lives, mode, and the pause button in the corner. */
function drawHud(ctx: CanvasRenderingContext2D, game: BubbleTroubleEngine): void {
  const W = PLAY_WIDTH;

  ctx.textBaseline = "top";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = "bold 18px system-ui";
  ctx.textAlign = "left";

  ctx.fillText("Score: " + game.score, 14, 22);
  ctx.fillText("Level: " + game.level, 14, 46);
  ctx.fillText(
    "Lives: " + "♥".repeat(Math.max(game.lives, 0)),
    14,
    70,
  );

  ctx.font = "bold 14px system-ui";
  ctx.fillStyle = !game.real ? "#6BDDD0" : "#DBDBDB";
  ctx.fillText(
    !game.real
      ? "Practice (slow) — " + (PRACTICE_LIMIT - game.score) + " points to go"
      : "REAL MODE",
    14,
    94,
  );

  /* The pause button, drawn in the top-right corner. */
  ctx.fillStyle = "#575757";
  ctx.beginPath();
  ctx.arc(W - 45, 50, 26, 0, 7);
  ctx.fill();
  ctx.fillStyle = "#C9C9C9";
  ctx.fillRect(W - 55, 38, 7, 24);
  ctx.fillRect(W - 42, 38, 7, 24);
}
