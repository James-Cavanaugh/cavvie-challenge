/** Set in vite.config.ts. Constant false in a production build unless VITE_THEME_LAB=1, so lab code is dropped. */
declare global {
  const __THEME_LAB__: boolean;
}

export const LAB_FRAME = "cavvie-theme-lab";
export const LAB_EVENT = "cavvie:lab";

/** True inside a Theme Lab preview: the look is neither stored nor synced there. */
export const IN_LAB = __THEME_LAB__ && window.name === LAB_FRAME;

/** Bench-only controls that people never see in Appearance. */
export interface LabKnobs {
  opacity: number;
  cursor: number;
  /** Extra lightness between the ground and surfaces, in percent. */
  separation: number;
}

export const knobs: LabKnobs = { opacity: 1, cursor: 1, separation: 0 };
