/** The feed shows photos whole between these shapes (width ÷ height). Anything longer is cut to the nearest one. */
const TALLEST = 3 / 4;
const WIDEST = 2;

export const frameRatio = (w: number, h: number) => Math.min(WIDEST, Math.max(TALLEST, w / h));
export const isCropped = (w: number, h: number) => Math.abs(frameRatio(w, h) - w / h) > 0.02;
