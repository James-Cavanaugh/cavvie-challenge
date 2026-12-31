import { useState } from "react";
import { CalendarSync, Copy, Download, RotateCcw, Smartphone } from "lucide-react";
import { Sheet } from "../../components/Sheet";
import { useToast } from "../../components/Toast";
import { Button } from "../../components/ui";
import { api, errorMessage } from "../../lib/api";
import { PREVIEW } from "../../preview/mode";
import { useApi } from "../../state/queries";
import s from "../Calendar.module.css";

/** Google's and Apple's servers can't open an address that only exists at home. */
const isLocal = (host: string) => host === "localhost" || host.endsWith(".local") || /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)/.test(host);

export function SyncSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title="Your plans in another calendar">
      {open && <SyncBody />}
    </Sheet>
  );
}

function SyncBody() {
  const toast = useToast();
  const link = useApi<{ url: string | null }>(PREVIEW ? null : "/me/calendar-link");
  const [busy, setBusy] = useState(false);
  const url = link.data?.url;
  const change = (call: Promise<unknown>, said: string) => {
    setBusy(true);
    call
      .then(() => {
        toast(said);
        link.reload();
      })
      .catch((err) => toast(errorMessage(err)))
      .finally(() => setBusy(false));
  };

  if (PREVIEW) return <p className={s.syncText}>With an account you get a private link here. Add it to Google Calendar, Apple Calendar or Outlook, and your plans show up there and stay up to date.</p>;
  if (link.error) return <p className={s.error}>{link.error}</p>;
  if (!link.data) return <p className={s.syncText}>Loading…</p>;
  if (!url)
    return (
      <div className={s.planForm}>
        <p className={s.syncText}>Get a private link for Google Calendar, Apple Calendar or Outlook. Your plans show up there and stay up to date. Posts and numbers are never in it.</p>
        <Button variant="primary" size="lg" block icon={CalendarSync} disabled={busy} onClick={() => change(api.post("/me/calendar-link"), "Your calendar link is ready")}>
          Create my link
        </Button>
      </div>
    );

  const local = isLocal(new URL(url).hostname);
  return (
    <div className={s.planForm}>
      <div className={s.linkBox}>
        <code>{url}</code>
        <Button
          size="sm"
          icon={Copy}
          onClick={() =>
            navigator.clipboard
              .writeText(url)
              .then(() => toast("Link copied"))
              .catch(() => toast("Couldn’t copy. Select it and copy by hand."))
          }
        >
          Copy
        </Button>
      </div>
      {local ? (
        <p className={s.syncText}>
          <b>This address only works on your own network.</b> Google and Outlook can use the link once the app is hosted online. Until then, download your plans and open the file on your phone. The file doesn’t update itself.
        </p>
      ) : (
        <ul className={s.syncSteps}>
          <li>
            <b>iPhone, iPad or Mac:</b> press “Add on this device”.
          </li>
          <li>
            <b>Google Calendar:</b> on a computer, open “Other calendars”, then “From URL”, and paste the link.
          </li>
          <li>
            <b>Outlook:</b> choose “Add calendar”, then “Subscribe from web”.
          </li>
        </ul>
      )}
      <div className={s.syncButtons}>
        {!local && (
          <a className={s.syncLink} href={url.replace(/^https?:/, "webcal:")}>
            <Smartphone size={18} aria-hidden /> Add on this device
          </a>
        )}
        <a className={s.syncLink} href={url} download="cavvie-challenge.ics">
          <Download size={18} aria-hidden /> Download
        </a>
      </div>
      <p className={s.hint}>Anyone with this link can see your plans. If it gets out, make a new one and the old link stops working. Other calendars check for changes every few hours, not at once.</p>
      <div className={s.syncButtons}>
        <Button icon={RotateCcw} disabled={busy} onClick={() => change(api.post("/me/calendar-link"), "New link made. The old one is off.")}>
          New link
        </Button>
        <Button variant="danger" disabled={busy} onClick={() => change(api.delete("/me/calendar-link"), "Calendar link turned off")}>
          Turn off
        </Button>
      </div>
    </div>
  );
}
