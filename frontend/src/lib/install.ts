import { useSyncExternalStore } from "react";

/** Putting the app on the home screen: which device this is, and Android's own install prompt. */

export type Device = "iphone" | "android" | "computer";

export function thisDevice(): Device {
  const ua = navigator.userAgent ?? "";
  // An iPad calls itself a Mac, but no Mac has a touch screen.
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "iphone";
  return /Android/.test(ua) ? "android" : "computer";
}

/** True when the app was opened from its own icon. */
export function isInstalled(): boolean {
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** A link tapped in Messenger or Instagram opens in that app's own browser, which can't add to the home screen. */
export function insideAnotherApp(): boolean {
  return /FBAN|FBAV|FB_IAB|Instagram|Snapchat|musical_ly|TikTok|BytedanceWebview|Line\/|; wv\)/.test(navigator.userAgent ?? "");
}

interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

type State = "ready" | "added" | null;
let offer: InstallPrompt | null = null;
let state: State = null;
const listeners = new Set<() => void>();
const become = (to: State) => {
  state = to;
  listeners.forEach((fn) => fn());
};

/** Chrome offers its prompt once, soon after the page loads, so this runs at startup. */
export function watchInstall() {
  window.addEventListener("beforeinstallprompt", (e) => {
    if (thisDevice() !== "android") return; // computers keep the browser's own offer
    e.preventDefault();
    offer = e as InstallPrompt;
    become("ready");
  });
  window.addEventListener("appinstalled", () => become("added"));
}

/** "ready" when the browser can add the app with one tap, "added" once it did. */
export const useInstallState = () =>
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    () => state,
  );

export async function askToInstall() {
  const mine = offer;
  if (!mine) return;
  offer = null; // it works once
  try {
    await mine.prompt();
    become((await mine.userChoice).outcome === "accepted" ? "added" : null);
  } catch {
    become(null);
  }
}
