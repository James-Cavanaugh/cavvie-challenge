import type { SceneFactory } from "../engine";
import { shaderScene } from "../shader";

/* Track-timing grid: hairlines, a few lit cells, and pulses that travel along the lines. */
const SCENE = `
const float CELL = 56.0;
float line(float v, float w) { float d = abs(fract(v - 0.5) - 0.5) * CELL; return 1.0 - smoothstep(w, w + 1.0, d); }
/* One runner per line on average, with a bright head and a fading tail. */
float runner(float along, float lane, float seed) {
  float r = hash(vec2(lane, seed));
  if (r < 0.62) return 0.0;
  float span = 2600.0;
  float head = fract(uTime * (0.035 + r * 0.035) + r * 17.0) * span - 300.0;
  float d = head - along;
  return step(0.0, d) * exp(-d / 110.0);
}
vec4 scene(vec2 px) {
  vec2 g = px / CELL;
  vec2 id = floor(g), nearest = floor(g + 0.5);
  float vx = line(g.x, 0.35), hy = line(g.y, 0.35);
  float grid = max(vx, hy);

  float n = hash(id);
  float beat = 0.5 + 0.5 * sin(uTime * (0.35 + n * 0.5) + n * 40.0);
  vec2 inner = abs(fract(g) - 0.5);
  float cell = (1.0 - smoothstep(0.40, 0.43, max(inner.x, inner.y))) * step(0.93, n) * beat * beat;

  float run = hy * runner(px.x, nearest.y, 3.0) + vx * runner(px.y, nearest.x, 8.0);
  float node = (1.0 - smoothstep(1.2, 2.4, length((g - nearest) * CELL))) * 0.5;

  float reach = distance(px, uPointer.xy);
  float ripple = exp(-reach * reach / 26000.0) * uPointer.z;
  float ring = pulses(px);
  float sweep = smoothstep(0.35, 0.8, noise(px / 620.0 + uTime * 0.02));

  float a = grid * (0.075 + 0.10 * sweep) + node * 0.35 * sweep + cell * 0.15 + run * 0.85;
  a += grid * (ripple * 0.32 + ring * 0.55) + ring * 0.04;
  vec3 col = mix(uAccent2, uAccent, clamp(run + ripple + ring + cell + sweep * 0.5, 0.0, 1.0));
  return vec4(col, a * frameMask(px));
}`;

const signal: SceneFactory = (canvas) => shaderScene(canvas, SCENE, 1.5);
export default signal;
