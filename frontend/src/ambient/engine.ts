import type { Rgb } from "../theme/color";
import { knobs } from "../theme/lab";

/**
 * The one frame loop behind the app. It owns pointer smoothing, pulses, pixel-ratio limits,
 * adaptive quality and pausing. Scenes only draw. Nothing here touches React state.
 */

export interface SceneColors {
  ground: Rgb;
  accent: Rgb;
  accent2: Rgb;
}

export interface Settings {
  colors: SceneColors;
  light: boolean;
  /** 0 to about 1.7, where 1 is the default strength. */
  intensity: number;
  /** 0 to 2. */
  speed: number;
  cursor: boolean;
  animate: boolean;
}

export interface Pulse {
  x: number;
  y: number;
  age: number;
}

export interface Frame {
  /** Scene seconds, scaled by the speed setting. */
  time: number;
  /** Real seconds since the last drawn frame. */
  dt: number;
  width: number;
  height: number;
  /** CSS pixels from the top left. */
  pointer: { x: number; y: number; /** 0 to 1 presence, eased. */ on: number };
  pulses: Pulse[];
  colors: SceneColors;
  light: boolean;
  intensity: number;
}

export interface Scene {
  /** Highest device pixel ratio worth paying for. Soft scenes can go below 1. */
  maxRatio: number;
  resize(width: number, height: number, ratio: number): void;
  draw(frame: Frame): void;
  dispose(): void;
}

export type SceneFactory = (canvas: HTMLCanvasElement) => Scene | null;

const PULSE_LIFE = 3.2;
const PULSE_EVENT = "cavvie:pulse";

/** Sends a soft ring through the background, for real group activity. Defaults to the content area. */
export function pulseAmbient(at?: { x: number; y: number }) {
  window.dispatchEvent(new CustomEvent(PULSE_EVENT, { detail: at }));
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mixRgb = (a: Rgb, b: Rgb, k: number): Rgb => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k)];

export class AmbientEngine {
  private raf = 0;
  private last = 0;
  private time = 40; // start mid-flow: some scenes look sparse near zero
  private quality: number;
  private slowFrames = 0;
  /** Too slow even at the lowest resolution: the scene stays, as a still picture. */
  private resting = false;
  private busyUntil = 0;
  private target = { x: 0, y: 0, on: 0 };
  private pointer = { x: 0, y: 0, on: 0 };
  private pulses: Pulse[] = [];
  private colors: SceneColors;
  private width = 0;
  private height = 0;
  private disposed = false;

  constructor(
    private canvas: HTMLCanvasElement,
    private scene: Scene,
    private settings: Settings,
  ) {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const modest = (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 4;
    this.quality = modest ? 0.75 : 1;
    this.colors = settings.colors;
    window.addEventListener("resize", this.onResize, { passive: true });
    window.addEventListener("pointermove", this.onPointer, { passive: true });
    window.addEventListener("touchstart", this.onTouch, { passive: true });
    window.addEventListener("touchmove", this.onTouch, { passive: true });
    window.addEventListener("touchend", this.onLeave, { passive: true });
    window.addEventListener("touchcancel", this.onLeave, { passive: true });
    document.documentElement.addEventListener("pointerleave", this.onLeave);
    document.addEventListener("visibilitychange", this.onVisibility);
    window.addEventListener(PULSE_EVENT, this.onPulse);
    this.onResize();
  }

  update(settings: Settings) {
    this.settings = settings;
    if (!settings.cursor) this.target.on = 0;
    if (settings.animate && !this.resting) this.busyUntil = performance.now() + 900; // palette change eases across
    else {
      this.colors = settings.colors;
      this.pulses = [];
      this.pointer.on = 0;
    }
    this.start();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("pointermove", this.onPointer);
    window.removeEventListener("touchstart", this.onTouch);
    window.removeEventListener("touchmove", this.onTouch);
    window.removeEventListener("touchend", this.onLeave);
    window.removeEventListener("touchcancel", this.onLeave);
    document.documentElement.removeEventListener("pointerleave", this.onLeave);
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener(PULSE_EVENT, this.onPulse);
    this.scene.dispose();
  }

  private onResize = () => {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    const ratio = Math.min(window.devicePixelRatio || 1, this.scene.maxRatio) * this.quality;
    this.canvas.width = Math.max(1, Math.round(this.width * ratio));
    this.canvas.height = Math.max(1, Math.round(this.height * ratio));
    this.scene.resize(this.width, this.height, ratio);
    this.start(); // resizing clears the canvas
  };

  private onPointer = (e: PointerEvent) => {
    if (e.pointerType !== "touch") this.follow(e.clientX, e.clientY, true);
  };

  /** Touch events, because pointer events stop as soon as a finger starts to scroll. */
  private onTouch = (e: TouchEvent) => {
    const finger = e.touches[0];
    // At the quiet frame rate: the phone is usually scrolling at the same time.
    if (finger) this.follow(finger.clientX, finger.clientY, this.settings.speed === 0);
  };

  private follow(x: number, y: number, fullRate: boolean) {
    if (!this.settings.cursor || !this.settings.animate || this.resting) return;
    if (this.target.on === 0 && this.pointer.on < 0.02) Object.assign(this.pointer, { x, y });
    this.target = { x, y, on: knobs.cursor };
    if (fullRate) this.busyUntil = performance.now() + 1200;
    this.start();
  }

  private onLeave = () => {
    this.target.on = 0;
  };

  private onVisibility = () => {
    if (document.hidden) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    } else this.start();
  };

  private onPulse = (e: Event) => {
    if (!this.settings.animate || this.resting || document.hidden) return;
    const at = (e as CustomEvent<{ x: number; y: number } | undefined>).detail;
    this.pulses = [...this.pulses.slice(-3), { x: at?.x ?? this.width * 0.58, y: at?.y ?? this.height * 0.35, age: 0 }];
    this.busyUntil = performance.now() + PULSE_LIFE * 1000;
  };

  private start() {
    if (this.raf || this.disposed || document.hidden) return;
    this.last = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  private tick = (now: number) => {
    this.raf = 0;
    const { speed, colors } = this.settings;
    const animate = this.settings.animate && !this.resting;
    const busy = now < this.busyUntil;
    // Quiet drift needs 30 fps at most. Pointer, pulses and palette changes get the full rate.
    if (animate && !busy && this.last && now - this.last < 31) {
      this.raf = requestAnimationFrame(this.tick);
      return;
    }
    const gap = this.last ? now - this.last : 16;
    const dt = Math.min(0.1, gap / 1000);
    this.last = now;
    if (animate) {
      this.watchSpeed(gap, busy);
      this.time += dt * speed;
      const k = 1 - Math.exp(-dt * 6);
      this.pointer.x = mix(this.pointer.x, this.target.x, k);
      this.pointer.y = mix(this.pointer.y, this.target.y, k);
      this.pointer.on = mix(this.pointer.on, this.target.on, k * 0.6);
      this.pulses = this.pulses.map((p) => ({ ...p, age: p.age + dt })).filter((p) => p.age < PULSE_LIFE);
      this.colors = {
        ground: mixRgb(this.colors.ground, colors.ground, k),
        accent: mixRgb(this.colors.accent, colors.accent, k),
        accent2: mixRgb(this.colors.accent2, colors.accent2, k),
      };
    }
    this.scene.draw({
      time: this.time,
      dt,
      width: this.width,
      height: this.height,
      pointer: this.pointer,
      pulses: this.pulses,
      colors: this.colors,
      light: this.settings.light,
      intensity: this.settings.intensity,
    });
    // At speed 0 the scene rests, but it still answers the pointer and pulses.
    if (animate && !this.resting && (speed > 0 || busy)) this.raf = requestAnimationFrame(this.tick);
  };

  /** Steps resolution down when frames keep arriving late, then rests. Never steps back up mid-visit. */
  private watchSpeed(gap: number, busy: boolean) {
    if (gap > 250) return;
    this.slowFrames = gap > (busy ? 26 : 46) ? this.slowFrames + 1 : Math.max(0, this.slowFrames - 1);
    if (this.slowFrames <= 40) return;
    this.slowFrames = 0;
    if (this.quality > 0.5) this.quality = Math.max(0.5, this.quality - 0.25);
    else {
      this.resting = true;
      this.quality = 1; // one sharp frame costs little
      this.pulses = [];
      this.pointer.on = 0;
      this.colors = this.settings.colors;
    }
    this.onResize();
  }
}
