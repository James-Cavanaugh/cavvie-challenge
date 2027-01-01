import { useState } from "react";
import { Copy, EllipsisVertical, Share, Smartphone, SquarePlus, type LucideIcon } from "lucide-react";
import { askToInstall, insideAnotherApp, thisDevice, useInstallState, type Device } from "../lib/install";
import { useToast } from "./Toast";
import { Button, Segmented } from "./ui";
import s from "./InstallGuide.module.css";

type Phone = Exclude<Device, "computer">;
interface Step {
  icon?: LucideIcon;
  text: string;
  more?: string;
}

const STEPS: Record<Phone, Step[]> = {
  iphone: [
    { icon: Share, text: "Tap the Share button", more: "The square with an arrow pointing up. If you don’t see it, tap ••• first." },
    { icon: SquarePlus, text: "Tap “Add to Home Screen”", more: "Scroll down to find it." },
    { text: "Tap “Add”" },
  ],
  android: [
    { icon: EllipsisVertical, text: "Tap the browser’s menu", more: "Three dots at the top, or three lines at the bottom on some Samsung phones." },
    { icon: SquarePlus, text: "Tap “Add to Home screen” or “Install app”" },
    { text: "Tap “Add” or “Install” to confirm" },
  ],
};

/** How to put the app on a phone's home screen, for the phone in hand. Shared by setup and Settings. */
export function InstallGuide() {
  const device = thisDevice();
  const state = useInstallState();
  const toast = useToast();
  const [phone, setPhone] = useState<Phone>(device === "android" ? "android" : "iphone");
  const address = window.location.origin;

  const link = (
    <Button
      icon={Copy}
      onClick={() =>
        navigator.clipboard
          .writeText(address)
          .then(() => toast("Link copied"))
          .catch(() => toast(`Couldn’t copy. The address is ${window.location.host}`))
      }
    >
      Copy the link
    </Button>
  );

  if (state === "added")
    return (
      <p className={s.added} role="status">
        <strong>Cavvie is on your home screen.</strong> Open it from there from now on.
      </p>
    );

  const first: Step | null =
    device === "computer"
      ? { text: `On your phone, open ${window.location.host}`, more: phone === "iphone" ? "Use Safari, and sign in." : "Use Chrome, and sign in." }
      : insideAnotherApp()
        ? { text: `Open this page in ${phone === "iphone" ? "Safari" : "Chrome"} first`, more: "You’re in another app’s browser, which can’t do this. Copy the link and paste it there." }
        : null;

  return (
    <div className={s.guide}>
      {device === "computer" && (
        <Segmented<Phone>
          label="Your phone"
          value={phone}
          onChange={setPhone}
          options={[
            { value: "iphone", label: "iPhone" },
            { value: "android", label: "Android" },
          ]}
        />
      )}
      {state === "ready" ? (
        <Button variant="primary" size="lg" block icon={Smartphone} onClick={() => void askToInstall()}>
          Add Cavvie to my home screen
        </Button>
      ) : (
        <ol className={s.steps}>
          {[...(first ? [first] : []), ...STEPS[phone]].map(({ icon: Icon, text, more }, i) => (
            <li key={text}>
              <span className={s.number} aria-hidden>
                {i + 1}
              </span>
              <span className={s.text}>
                <strong>{text}</strong>
                {more && <span>{more}</span>}
                {first && device !== "computer" && i === 0 && link}
              </span>
              {Icon && <Icon size={26} className={s.icon} aria-hidden />}
            </li>
          ))}
        </ol>
      )}
      <p className={s.after}>
        {phone === "iphone" ? "Then open Cavvie from the new icon and sign in once more. To get notifications, turn them on in Settings there." : "Then open Cavvie from the new icon."}
      </p>
    </div>
  );
}
