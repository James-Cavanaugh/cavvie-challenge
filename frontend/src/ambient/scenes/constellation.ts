import type { Frame, SceneFactory } from "../engine";
import type { Rgb } from "../../theme/color";

interface Star {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** 0.25 (far) to 1 (near): sets size, brightness and parallax. */
  z: number;
  phase: number;
}

const LINK = 185;
const rgba = (c: Rgb, a: number) => `rgba(${c.map((x) => Math.round(x * 255)).join(",")},${a.toFixed(3)})`;

const constellation: SceneFactory = (canvas) => {
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return null;
  let stars: Star[] = [];
  let ratio = 1;
  let size = { w: 0, h: 0 };
  let lastTime: number | null = null;

  const seed = (w: number, h: number) => {
    const count = Math.min(190, Math.round((w * h) / (w < 768 ? 8000 : 10500)));
    stars = Array.from({ length: count }, () => {
      const angle = Math.random() * Math.PI * 2;
      const z = 0.3 + Math.random() ** 1.2 * 0.7;
      return { x: Math.random() * w, y: Math.random() * h, vx: Math.cos(angle) * 6 * z, vy: Math.sin(angle) * 6 * z, z, phase: Math.random() * 6.3 };
    });
  };

  return {
    maxRatio: 1.5,
    resize(w, h, r) {
      ratio = r;
      // Phone browser bars change the height while scrolling: keep the same sky for small changes.
      if (w !== size.w || Math.abs(h - size.h) > 160) {
        seed(w, h);
        size = { w, h };
      }
    },
    draw(f: Frame) {
      const { width: w, height: h, pointer, colors, intensity } = f;
      const step = lastTime === null ? 0 : Math.min(0.2, f.time - lastTime);
      lastTime = f.time;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.fillStyle = rgba(colors.ground, 1);
      ctx.fillRect(0, 0, w, h);

      const center = (w + 248) / 2;
      const px = ((pointer.x - w / 2) / w) * pointer.on;
      const py = ((pointer.y - h / 2) / h) * pointer.on;
      const seen = stars.map((s) => {
        s.x = (s.x + s.vx * step + w + 40) % (w + 40);
        s.y = (s.y + s.vy * step + h + 40) % (h + 40);
        const x = s.x - 20 - px * 34 * s.z;
        const y = s.y - 20 - py * 24 * s.z;
        const side = w < 1024 ? 0.6 : 0.4 + 0.6 * Math.min(1, Math.max(0, (Math.abs(x - center) - 300) / 460));
        let lit = 0;
        for (const p of f.pulses) {
          const d = Math.hypot(x - p.x, y - p.y) - p.age * 420;
          lit += Math.exp((-d * d) / 9000) * Math.max(0, 1 - p.age / 3.2);
        }
        return { x, y, z: s.z, a: side * intensity * (0.75 + 0.25 * Math.sin(f.time * 0.8 + s.phase)), lit };
      });

      ctx.lineWidth = 1;
      for (let i = 0; i < seen.length; i++) {
        const a = seen[i];
        for (let j = i + 1; j < seen.length; j++) {
          const b = seen[j];
          if (Math.abs(a.z - b.z) > 0.3) continue; // links stay within a depth layer
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const d2 = dx * dx + dy * dy;
          if (d2 > LINK * LINK) continue;
          const alpha = (1 - Math.sqrt(d2) / LINK) * 0.85 * Math.min(a.z, b.z) * Math.min(a.a, b.a) * (1 + (a.lit + b.lit) * 2);
          if (alpha < 0.012) continue;
          ctx.strokeStyle = rgba(colors.accent2, Math.min(0.8, alpha));
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        const near = Math.hypot(a.x - pointer.x, a.y - pointer.y);
        if (pointer.on > 0.05 && near < 170) {
          ctx.strokeStyle = rgba(colors.accent, (1 - near / 170) * 0.4 * pointer.on * intensity);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(pointer.x, pointer.y);
          ctx.stroke();
        }
      }
      for (const s of seen) {
        const radius = 0.6 + s.z * 1.7 + s.lit * 1.4;
        if (s.z > 0.6 || s.lit > 0.2) {
          ctx.fillStyle = rgba(colors.accent, Math.min(0.3, 0.09 * s.a + s.lit * 0.15));
          ctx.beginPath();
          ctx.arc(s.x, s.y, radius * 4, 0, 6.2832);
          ctx.fill();
        }
        ctx.fillStyle = rgba(s.z > 0.5 ? colors.accent : colors.accent2, Math.min(1, s.a * (0.25 + s.z * 0.7) + s.lit * 0.5));
        ctx.beginPath();
        ctx.arc(s.x, s.y, radius, 0, 6.2832);
        ctx.fill();
      }
    },
    dispose() {
      stars = [];
    },
  };
};
export default constellation;
