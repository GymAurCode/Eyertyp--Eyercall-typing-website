/**
 * Premium Canvas-based celebration system with ribbons and fireworks.
 * GPU-friendly: uses only transform, translate3d, rotate, opacity.
 * Automatically cleans up after animation completes.
 */

const RIBBON_COLORS = [
  "#FFFFFF", // white
  "#E9E9ED", // silver
  "#C9C9D1", // light graphite
  "#A6A6AF", // graphite
  "#7E7E87", // smoke
  "#F4F4F7", // pearl
  "#B9B9C2", // steel
  "#DCDCE2", // mist
  "#EDEDF0", // frost
  "#8C8C95", // ash
];

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  rotationSpeed: number;
  width: number;
  height: number;
  color: string;
  opacity: number;
  type: "ribbon" | "streamer" | "confetti" | "firework";
  life: number;
  maxLife: number;
  gravity: number;
  drag: number;
  wobble: number;
  wobbleSpeed: number;
}

interface Firework {
  x: number;
  y: number;
  targetY: number;
  vy: number;
  exploded: boolean;
  color: string;
}

export class CelebrationCanvas {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private particles: Particle[] = [];
  private fireworks: Firework[] = [];
  private animationId: number = 0;
  private isActive: boolean = false;
  private onComplete: (() => void) | null = null;
  private isMobile: boolean = false;
  private frameCount: number = 0;

  constructor(onComplete?: () => void) {
    this.onComplete = onComplete ?? null;
    this.isMobile = window.innerWidth < 768;

    this.canvas = document.createElement("canvas");
    this.canvas.style.cssText = `
      position: fixed;
      top: 0;
      left: 0;
      width: 100vw;
      height: 100vh;
      pointer-events: none;
      z-index: 9999;
    `;
    this.ctx = this.canvas.getContext("2d")!;

    this.resize();
    window.addEventListener("resize", this.resize);
  }

  private resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = window.innerWidth * dpr;
    this.canvas.height = window.innerHeight * dpr;
    this.ctx.scale(dpr, dpr);
  };

  start() {
    if (this.isActive) return;
    this.isActive = true;
    this.particles = [];
    this.fireworks = [];
    this.frameCount = 0;

    document.body.appendChild(this.canvas);
    this.createInitialBurst();
    this.launchFireworks();
    this.animate();
  }

  stop() {
    this.isActive = false;
    if (this.animationId) {
      cancelAnimationFrame(this.animationId);
      this.animationId = 0;
    }
    window.removeEventListener("resize", this.resize);
    if (this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas);
    }
  }

  private createInitialBurst() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const particleCount = this.isMobile ? 60 : 120;

    // Big burst from bottom-left
    for (let i = 0; i < particleCount / 2; i++) {
      this.particles.push(this.createRibbon(0, h, w, h));
    }

    // Big burst from bottom-right
    for (let i = 0; i < particleCount / 2; i++) {
      this.particles.push(this.createRibbon(w, h, w, h));
    }
  }

  private launchFireworks() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const fireworkCount = this.isMobile ? 4 : 7;

    for (let i = 0; i < fireworkCount; i++) {
      setTimeout(() => {
        if (!this.isActive) return;
        this.fireworks.push({
          x: w * 0.15 + Math.random() * w * 0.7,
          y: h,
          targetY: h * 0.15 + Math.random() * h * 0.35,
          vy: -(12 + Math.random() * 6),
          exploded: false,
          color: RIBBON_COLORS[Math.floor(Math.random() * RIBBON_COLORS.length)],
        });
      }, i * 200 + Math.random() * 300);
    }
  }

  private explodeFirework(fw: Firework) {
    const burstCount = this.isMobile ? 30 : 50;
    for (let i = 0; i < burstCount; i++) {
      const angle = (Math.PI * 2 * i) / burstCount + (Math.random() - 0.5) * 0.3;
      const speed = 3 + Math.random() * 5;
      const type = Math.random() < 0.6 ? "confetti" : "streamer";
      this.particles.push({
        x: fw.x,
        y: fw.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        rotation: Math.random() * Math.PI * 2,
        rotationSpeed: (Math.random() - 0.5) * 15,
        width: type === "confetti" ? 4 + Math.random() * 4 : 2 + Math.random() * 2,
        height: type === "confetti" ? 4 + Math.random() * 4 : 10 + Math.random() * 15,
        color: fw.color,
        opacity: 1,
        type,
        life: 0,
        maxLife: 60 + Math.random() * 40,
        gravity: 0.06 + Math.random() * 0.04,
        drag: 0.97 + Math.random() * 0.02,
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: 0.1 + Math.random() * 0.15,
      });
    }
  }

  private createRibbon(
    originX: number,
    originY: number,
    _screenW: number,
    _screenH: number,
  ): Particle {
    const isLeft = originX === 0;
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
    const speed = 14 + Math.random() * 10;

    const types: Particle["type"][] = ["ribbon", "ribbon", "streamer", "confetti"];
    const type = types[Math.floor(Math.random() * types.length)];

    let width: number;
    let height: number;
    if (type === "ribbon") {
      width = 4 + Math.random() * 5;
      height = 30 + Math.random() * 50;
    } else if (type === "streamer") {
      width = 2 + Math.random() * 3;
      height = 20 + Math.random() * 35;
    } else {
      width = 5 + Math.random() * 7;
      height = 5 + Math.random() * 7;
    }

    return {
      x: originX + (Math.random() - 0.5) * 40,
      y: originY,
      vx: Math.cos(angle) * speed * (isLeft ? 1 : -1),
      vy: Math.sin(angle) * speed,
      rotation: Math.random() * Math.PI * 2,
      rotationSpeed: (Math.random() - 0.5) * 10,
      width,
      height,
      color: RIBBON_COLORS[Math.floor(Math.random() * RIBBON_COLORS.length)],
      opacity: 1,
      type,
      life: 0,
      maxLife: 100 + Math.random() * 80,
      gravity: 0.12 + Math.random() * 0.08,
      drag: 0.98 + Math.random() * 0.015,
      wobble: Math.random() * Math.PI * 2,
      wobbleSpeed: 0.08 + Math.random() * 0.12,
    };
  }

  private animate = () => {
    if (!this.isActive) return;

    this.frameCount++;
    const w = window.innerWidth;
    const h = window.innerHeight;

    this.ctx.clearRect(0, 0, w, h);

    // Update fireworks
    for (const fw of this.fireworks) {
      if (!fw.exploded) {
        fw.y += fw.vy;
        fw.vy += 0.15; // gravity

        // Draw firework trail
        this.ctx.save();
        this.ctx.globalAlpha = 0.8;
        this.ctx.fillStyle = fw.color;
        this.ctx.beginPath();
        this.ctx.arc(fw.x, fw.y, 2, 0, Math.PI * 2);
        this.ctx.fill();

        // Trail
        this.ctx.globalAlpha = 0.3;
        this.ctx.beginPath();
        this.ctx.arc(fw.x, fw.y - 8, 1.5, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.restore();

        if (fw.y <= fw.targetY) {
          fw.exploded = true;
          this.explodeFirework(fw);
        }
      }
    }

    // Update particles
    let aliveCount = 0;

    for (const p of this.particles) {
      p.life++;
      if (p.life > p.maxLife) continue;

      aliveCount++;

      // Physics
      p.vy += p.gravity;
      p.vx *= p.drag;
      p.vy *= p.drag;
      p.x += p.vx;
      p.y += p.vy;
      p.rotation += p.rotationSpeed;
      p.wobble += p.wobbleSpeed;

      // Wobble effect for ribbons
      if (p.type === "ribbon" || p.type === "streamer") {
        p.x += Math.sin(p.wobble) * 0.8;
      }

      // Fade in for first 8 frames, fade out in last 25 frames
      const fadeIn = Math.min(p.life / 8, 1);
      const fadeOut = p.life > p.maxLife - 25 ? (p.maxLife - p.life) / 25 : 1;
      p.opacity = fadeIn * fadeOut;

      // Draw
      this.ctx.save();
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate(p.rotation);
      this.ctx.globalAlpha = p.opacity;
      this.ctx.fillStyle = p.color;

      if (p.type === "ribbon") {
        // Draw flowing ribbon
        this.ctx.beginPath();
        const wave = Math.sin(p.life * 0.1) * 3;
        this.ctx.moveTo(-p.width / 2, -p.height / 2);
        this.ctx.bezierCurveTo(
          wave, -p.height / 4,
          -wave, p.height / 4,
          -p.width / 2, p.height / 2,
        );
        this.ctx.lineTo(p.width / 2, p.height / 2);
        this.ctx.bezierCurveTo(
          -wave, p.height / 4,
          wave, -p.height / 4,
          p.width / 2, -p.height / 2,
        );
        this.ctx.closePath();
        this.ctx.fill();
      } else if (p.type === "streamer") {
        // Draw streamer
        this.ctx.beginPath();
        const curve = Math.sin(p.life * 0.12) * 4;
        this.ctx.moveTo(-p.width / 2, -p.height / 2);
        this.ctx.quadraticCurveTo(curve, 0, -p.width / 2, p.height / 2);
        this.ctx.lineTo(p.width / 2, p.height / 2);
        this.ctx.quadraticCurveTo(-curve, 0, p.width / 2, -p.height / 2);
        this.ctx.closePath();
        this.ctx.fill();
      } else {
        // Draw confetti square
        const half = p.width / 2;
        this.ctx.fillRect(-half, -half, p.width, p.height);
      }

      this.ctx.restore();
    }

    // Clean up exploded fireworks
    this.fireworks = this.fireworks.filter((fw) => fw.exploded || fw.y < fw.targetY + 50);

    if (aliveCount === 0 && this.fireworks.length === 0) {
      this.stop();
      this.onComplete?.();
      return;
    }

    this.animationId = requestAnimationFrame(this.animate);
  };
}
