import { afterEach, describe, expect, it, vi } from "vitest";
import { deviceState, pushSupported } from "../push";

afterEach(() => vi.unstubAllGlobals());

describe("push device state", () => {
  it("reports unsupported outside a browser", async () => {
    expect(pushSupported()).toBe(false);
    expect(await deviceState({ enabled: true, publicKey: "B", devices: 0 })).toBe("unsupported");
  });

  it("knows when the server has no keys", async () => {
    vi.stubGlobal("window", { PushManager: class {}, Notification: class {} });
    vi.stubGlobal("navigator", { serviceWorker: {} });
    vi.stubGlobal("Notification", { permission: "default" });
    expect(await deviceState({ enabled: false, publicKey: null, devices: 0 })).toBe("server-off");
  });

  it("knows when the member blocked notifications", async () => {
    vi.stubGlobal("window", { PushManager: class {}, Notification: class {} });
    vi.stubGlobal("navigator", { serviceWorker: {} });
    vi.stubGlobal("Notification", { permission: "denied" });
    expect(await deviceState({ enabled: true, publicKey: "B", devices: 0 })).toBe("blocked");
  });
});
