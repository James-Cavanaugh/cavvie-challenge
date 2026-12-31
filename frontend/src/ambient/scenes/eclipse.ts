import type { SceneFactory } from "../engine";
import { shaderScene } from "../shader";

/* A dark disc off the top right with a thin corona, long beams, and one soft key light. */
const SCENE = `
vec4 scene(vec2 px) {
  bool wide = uSize.x >= 1024.0;
  float radius = wide ? 250.0 : 150.0;
  vec2 lean = (uPointer.xy / uSize - 0.5) * uPointer.z * vec2(26.0, 16.0);
  vec2 sun = vec2(uSize.x - (wide ? 90.0 : 30.0), wide ? 40.0 : -10.0) + lean;
  vec2 d = px - sun;
  float r = length(d), angle = atan(d.y, d.x);
  float edge = r - radius;

  float outside = smoothstep(-1.5, 1.5, edge);
  float bright = 0.45 + 0.55 * smoothstep(-0.2, 1.0, cos(angle - 2.45));
  float rim = exp(-max(edge, 0.0) / 9.0) * outside * bright;
  float halo = exp(-max(edge, 0.0) / 190.0) * outside * bright;

  float rays = noise(vec2(angle * 7.0, uTime * 0.05)) * 0.6 + noise(vec2(angle * 19.0 + 5.0, uTime * 0.08)) * 0.4;
  float beam = pow(smoothstep(0.38, 0.95, rays), 1.6) * outside * exp(-max(edge, 0.0) / (uSize.y * 0.95));

  vec2 k = (px - vec2(uSize.x * (wide ? 0.13 : 0.0), uSize.y * 1.05)) / uSize.y;
  float key = exp(-dot(k, k) * 3.2) * (0.85 + 0.15 * sin(uTime * 0.2));

  float reach = distance(px, uPointer.xy);
  float follow = exp(-reach * reach / 70000.0) * uPointer.z;

  float a = rim * 0.8 + halo * 0.22 + beam * 0.26 + key * 0.13 + follow * 0.05 + pulses(px) * 0.10;
  vec3 col = mix(uAccent2, uAccent, clamp(rim + halo + beam * 0.6, 0.0, 1.0));
  col = mix(col, vec3(1.0), rim * 0.45 * (1.0 - uLight));
  return vec4(col, a * mix(0.6, 1.0, frameMask(px)));
}`;

const eclipse: SceneFactory = (canvas) => shaderScene(canvas, SCENE, 1.25);
export default eclipse;
