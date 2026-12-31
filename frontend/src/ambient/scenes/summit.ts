import type { SceneFactory } from "../engine";
import { shaderScene } from "../shader";

/* Survey-map terrain: two contour layers at different depths, every fifth line heavier. */
const SCENE = `
float terrain(vec2 q, float t) {
  vec2 drift = vec2(t * 0.011, -t * 0.007);
  float h = fbm(q + drift + 0.35 * vec2(noise(q * 0.8 + t * 0.018), noise(q * 0.8 - t * 0.015 + 9.0)));
  return h;
}
float contour(float h, float width) {
  float w = max(fwidth(h), 1e-5);
  float d = abs(fract(h - 0.5) - 0.5) / w;
  /* Fade where lines would crowd into a solid patch. */
  return (1.0 - smoothstep(width - 0.5, width + 0.9, d)) * (1.0 - smoothstep(0.18, 0.45, w * uRatio));
}
vec4 scene(vec2 px) {
  vec2 q = px / 520.0;
  float reach = distance(px, uPointer.xy);
  float lift = exp(-reach * reach / 52000.0) * uPointer.z;
  float ring = pulses(px);
  float h = terrain(q, uTime) + lift * 0.075 + ring * 0.012;

  float near = contour(h * 22.0, 0.7);
  float index = contour(h * 4.4, 1.15);
  float far = contour(terrain(q * 0.62 + 31.0, uTime * 0.6) * 15.0, 0.55);

  float relief = smoothstep(0.32, 0.72, h);
  vec3 col = mix(uAccent2, uAccent, relief);
  float a = near * mix(0.09, 0.24, relief) + index * mix(0.14, 0.34, relief) + far * 0.07;
  a += relief * relief * 0.055;
  a *= 1.0 + lift * 1.3 + ring * 2.2;
  a *= frameMask(px) * mix(1.0, 0.8, uLight);
  return vec4(col, a);
}`;

const summit: SceneFactory = (canvas) => shaderScene(canvas, SCENE, 1.5);
export default summit;
