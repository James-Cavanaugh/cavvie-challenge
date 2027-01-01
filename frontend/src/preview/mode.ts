/**
 * The public preview: the whole app as Sam, in a made-up group, with no account.
 *
 * It never talks to the server. lib/api.ts hands every request to preview/server.ts,
 * which answers from bundled sample data plus whatever this visitor changed, kept in
 * their own browser. The flag belongs to one tab, so a preview tab and a signed-in
 * tab can sit side by side. Entering and leaving are full page loads: no state from
 * one can survive into the other.
 *
 * public/boot.js reads the same flag and path before first paint. Keep them in step.
 */

export const PREVIEW_PATH = "/preview";
const FLAG = "cavvie:preview-tab";
const SETUP = "cavvie:preview-setup";

function detect(): boolean {
  if (typeof window === "undefined" || !window.location) return false; // unit tests
  const asked = window.location.pathname.replace(/\/$/, "") === PREVIEW_PATH;
  try {
    if (asked) {
      sessionStorage.setItem(FLAG, "1");
      sessionStorage.setItem(SETUP, "1"); // each visit starts with the setup questions, as sign-up does
    }
    // An invite link leaves the preview: sign-up needs the real server.
    if (window.location.pathname.startsWith("/join")) sessionStorage.removeItem(FLAG);
    if (sessionStorage.getItem(FLAG) !== "1") return false;
  } catch {
    // Storage is blocked: the preview still works, and ends when the tab reloads.
    if (!asked) return false;
  }
  if (asked) window.history.replaceState(null, "", "/");
  return true;
}

export const PREVIEW = detect();

let setupDue: boolean | null = null; // for when storage is blocked

/** Whether the setup questions are still ahead of this visitor. */
export function previewSetupDue(): boolean {
  try {
    return sessionStorage.getItem(SETUP) === "1";
  } catch {
    return setupDue ?? PREVIEW;
  }
}

export function setPreviewSetupDue(due: boolean) {
  setupDue = due;
  try {
    if (due) sessionStorage.setItem(SETUP, "1");
    else sessionStorage.removeItem(SETUP);
  } catch {
    /* kept in memory */
  }
}

/** Browser storage used by the app. Preview gets its own names, so it can't touch a member's settings. */
export const storageKey = (name: string) => (PREVIEW ? `cavvie:preview:${name}` : `cavvie:${name}`);

/** Back to the sign-in page (or the signed-in app, if this browser has a session). Changes are kept. */
export function leavePreview() {
  try {
    sessionStorage.removeItem(FLAG);
  } catch {
    /* nothing was stored */
  }
  window.location.replace("/");
}

/** Forgets everything this visitor changed and starts the sample group over. */
export async function resetPreview() {
  const { clearSaved } = await import("./storage");
  await clearSaved();
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith("cavvie:preview:")) localStorage.removeItem(key);
  } catch {
    /* nothing was stored */
  }
  window.location.replace(PREVIEW_PATH);
}

/** Stands in for the live socket: preview/server.ts sends the events the real server would. */
export const previewEvents = new EventTarget();

/* ---------- Photos ----------
 * Photos stay in this browser and are shown through blob: addresses. Their URL carries the photo's key after "#",
 * so a post can be saved with the key, and a draft can find its photo after a reload. */

const photoUrls = new Map<string, string>();

export function addPhotoUrl(key: string, blob: Blob): string {
  const url = `${URL.createObjectURL(blob)}#${key}`;
  photoUrls.set(key, url);
  return url;
}

export const photoUrl = (key: string): string | null => photoUrls.get(key) ?? null;

export function photoKeyFromUrl(url: string): string | null {
  return url.match(/^blob:[^#]*#(pv-[\w-]+)$/)?.[1] ?? null;
}

/** Blob addresses die with the page: points saved text (a draft) at this page's copies. */
export function revivePhotos(json: string): string {
  return json.replace(/"blob:[^"#]*#(pv-[\w-]+)"/g, (_m, key: string) => JSON.stringify(photoUrl(key)));
}
