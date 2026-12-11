import type { GamepadAdapter } from "./GamepadAdapter";
import { LoggingGamepadAdapter } from "./LoggingGamepadAdapter";
import { ViGEmApi, ViGEmError, ViGEmGamepadAdapter } from "./ViGEmGamepadAdapter";
import { findViGEmClientDll, loadViGEmApi } from "./vigemNative";

export type GamepadStatus = {
  driver: "vigem" | "logging";
  ready: boolean; // true = games will see a virtual Xbox 360 controller
  title: string;
  detail: string;
  fix: string[]; // human steps when not ready
};

const VIGEM_RELEASES = "https://github.com/nefarius/ViGEmBus/releases";

const INSTALL_STEPS = [
  `Download the ViGEmBus 1.22.0 installer (.exe) from the official release page: ${VIGEM_RELEASES}`,
  "Run it and accept the Windows prompt. Restart the PC if the installer asks.",
  "Start DroidPad again. (The project is retired upstream, but 1.22.0 is the final signed version and still works on Windows 10/11.)",
];

export type CreateOptions = {
  log?: (line: string) => void;
  /** "auto" (default): real driver on Windows, logging elsewhere. "logging": never touch the driver. */
  mode?: "auto" | "logging";
  platform?: NodeJS.Platform;
  /** Test hooks */
  loadApi?: (dllPath: string) => ViGEmApi;
  dllPath?: string | null;
};

function fallback(status: Omit<GamepadStatus, "driver" | "ready">, log: (l: string) => void) {
  log(`${status.title}: ${status.detail}`);
  return {
    adapter: new LoggingGamepadAdapter(null) as GamepadAdapter,
    status: { driver: "logging", ready: false, ...status } as GamepadStatus,
  };
}

/** Never throws: if the driver is unavailable, input is still received and shown, just not sent to games. */
export async function createGamepadAdapter(opts: CreateOptions = {}): Promise<{ adapter: GamepadAdapter; status: GamepadStatus }> {
  const log = opts.log ?? (() => {});
  const platform = opts.platform ?? process.platform;
  const mode = opts.mode ?? (process.env.DROIDPAD_GAMEPAD === "logging" ? "logging" : "auto");

  if (mode === "logging") {
    return fallback({ title: "Test mode", detail: "Virtual controller disabled (DROIDPAD_GAMEPAD=logging). Input is shown here only.", fix: [] }, log);
  }
  if (platform !== "win32") {
    return fallback({ title: "Virtual controller needs Windows", detail: "Input is received and displayed, but this OS cannot create a virtual Xbox controller.", fix: [] }, log);
  }

  const dll = opts.dllPath !== undefined ? opts.dllPath : findViGEmClientDll();
  if (!dll) {
    return fallback({
      title: "ViGEmClient.dll not found",
      detail: "The helper library is missing from vendor/vigem/x64.",
      fix: ["Re-extract the DroidPad folder so vendor\\vigem\\x64\\ViGEmClient.dll exists, or set DROIDPAD_VIGEM_DLL to its path."],
    }, log);
  }

  let api: ViGEmApi;
  try {
    api = (opts.loadApi ?? loadViGEmApi)(dll);
  } catch (e) {
    return fallback({
      title: "Could not load the driver library",
      detail: (e as Error).message,
      fix: ["Run `npm install` in the desktop folder (it installs the koffi library), then start DroidPad again."],
    }, log);
  }

  const adapter = new ViGEmGamepadAdapter(api, log);
  try {
    await adapter.connect();
  } catch (e) {
    if (e instanceof ViGEmError && e.kind === "bus_missing") {
      return fallback({ title: "Virtual controller driver not installed", detail: e.message, fix: INSTALL_STEPS }, log);
    }
    return fallback({
      title: "Virtual controller unavailable",
      detail: (e as Error).message,
      fix: ["Restart the PC and DroidPad. If it persists, reinstall ViGEmBus 1.22.0 (see " + VIGEM_RELEASES + ")."],
    }, log);
  }

  log("Virtual Xbox 360 controller plugged in. Games can now see it.");
  return {
    adapter,
    status: {
      driver: "vigem",
      ready: true,
      title: "Virtual Xbox 360 controller active",
      detail: "Games see DroidPad as a normal Xbox controller (XInput).",
      fix: [],
    },
  };
}
