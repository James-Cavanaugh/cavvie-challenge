import type { SceneFactory } from "../engine";
import { shaderScene } from "../shader";

/* Silk under slow light. The light sits higher around midday and lower at night. */
const SCENE = `
vec4 scene(vec2 px) {
  vec2 uv = px / uSize.y;
  float t = uTime * 0.045;
  vec2 toward = (uPointer.xy - px) / uSize.y;
  uv += toward * exp(-dot(toward, toward) * 7.0) * 0.10 * uPointer.z;

  vec2 q = vec2(fbm(uv * 1.1 + t), fbm(uv * 1.1 - t * 0.8 + 4.2));
  float folds = fbm(uv * vec2(1.0, 1.7) + q * 1.7 + vec2(t * 0.6, 0.0));
  float silk = 0.5 + 0.5 * sin((uv.x * 1.3 + uv.y * 2.1 + folds * 5.2) * 2.6 + t * 3.0);
  silk = pow(silk, 2.4);

  float day = cos((uHour - 13.0) / 24.0 * 6.2832);
  float light = exp(-pow((uv.y - mix(0.78, 0.22, day * 0.5 + 0.5) + (q.x - 0.5) * 0.7) * 1.5, 2.0));

  vec3 col = mix(uAccent2, uAccent, smoothstep(0.25, 0.75, folds + silk * 0.18));
  float a = light * (0.07 + 0.22 * silk) + 0.035 * folds + pulses(px) * 0.12;
  a *= 0.94 + 0.12 * hash(floor(px * 1.5)); /* cloth grain */
  return vec4(col, a * mix(0.55, 1.0, frameMask(px)));
}`;

const flow: SceneFactory = (canvas) => shaderScene(canvas, SCENE, 1);
export default flow;
