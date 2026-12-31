import type { Frame, Scene } from "./engine";

const VERTEX = `#version 300 es
in vec2 p;
void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

/** Shared inputs and noise. Scenes define vec4 scene(vec2 px): rgb color, a coverage over the ground. */
const HEADER = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uRatio, uTime, uIntensity, uLight, uHour;
uniform vec3 uGround, uAccent, uAccent2, uPointer;
uniform vec3 uPulse[4];
out vec4 outColor;

float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; }
  return v;
}
/* Expanding rings from group activity: brightness at px, already faded with age. */
float pulses(vec2 px) {
  float v = 0.0;
  for (int i = 0; i < 4; i++) {
    float age = uPulse[i].z;
    if (age < 0.0) continue;
    float d = distance(px, uPulse[i].xy) - age * 420.0;
    v += exp(-d * d / 9000.0) * (1.0 - smoothstep(0.4, 3.2, age));
  }
  return v;
}
/* Quieter behind the reading column, fuller toward the outer edges. */
float frameMask(vec2 px) {
  if (uSize.x < 1024.0) return 0.55;
  float center = (uSize.x + 248.0) * 0.5;
  return mix(0.34, 1.0, smoothstep(300.0, 760.0, abs(px.x - center)));
}
`;

const FOOTER = `
void main() {
  vec2 px = vec2(gl_FragCoord.x, uSize.y * uRatio - gl_FragCoord.y) / uRatio;
  vec4 c = scene(px);
  vec3 col = mix(uGround, c.rgb, clamp(c.a * uIntensity, 0.0, 1.0));
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0 * 1.5; /* dither: dark gradients band without it */
  outColor = vec4(col, 1.0);
}`;

const UNIFORMS = ["uSize", "uRatio", "uTime", "uIntensity", "uLight", "uHour", "uGround", "uAccent", "uAccent2", "uPointer", "uPulse"] as const;

/** A full-screen fragment shader. Returns null when WebGL2 is missing, so the CSS fallback shows. */
export function shaderScene(canvas: HTMLCanvasElement, body: string, maxRatio: number): Scene | null {
  const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, powerPreference: "low-power" });
  if (!gl) return null;

  const at = {} as Record<(typeof UNIFORMS)[number], WebGLUniformLocation | null>;
  const build = (): boolean => {
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, HEADER + body + FOOTER]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) {
        console.error("Ambient shader failed:", gl.getShaderInfoLog(shader));
        return false;
      }
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.bindAttribLocation(program, 0, "p");
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (const name of UNIFORMS) at[name] = gl.getUniformLocation(program, name);
    return true;
  };
  if (!build()) return null;

  let ready = true;
  let ratio = 1;
  const pulse = new Float32Array(12);
  const onLost = (e: Event) => {
    e.preventDefault();
    ready = false;
  };
  const onRestored = () => {
    ready = build();
    gl.viewport(0, 0, canvas.width, canvas.height);
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);

  return {
    maxRatio,
    resize(_w, _h, r) {
      ratio = r;
      gl.viewport(0, 0, canvas.width, canvas.height);
    },
    draw(f: Frame) {
      if (!ready) return;
      for (let i = 0; i < 4; i++) {
        const p = f.pulses[i];
        pulse.set(p ? [p.x, p.y, p.age] : [0, 0, -1], i * 3);
      }
      const now = new Date();
      gl.uniform2f(at.uSize, f.width, f.height);
      gl.uniform1f(at.uRatio, ratio);
      gl.uniform1f(at.uTime, f.time);
      gl.uniform1f(at.uIntensity, f.intensity);
      gl.uniform1f(at.uLight, f.light ? 1 : 0);
      gl.uniform1f(at.uHour, now.getHours() + now.getMinutes() / 60);
      gl.uniform3fv(at.uGround, f.colors.ground);
      gl.uniform3fv(at.uAccent, f.colors.accent);
      gl.uniform3fv(at.uAccent2, f.colors.accent2);
      gl.uniform3f(at.uPointer, f.pointer.x, f.pointer.y, f.pointer.on);
      gl.uniform3fv(at.uPulse, pulse);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose() {
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
