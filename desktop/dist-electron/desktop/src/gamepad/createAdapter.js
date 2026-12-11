"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createGamepadAdapter = createGamepadAdapter;
const LoggingGamepadAdapter_1 = require("./LoggingGamepadAdapter");
const ViGEmGamepadAdapter_1 = require("./ViGEmGamepadAdapter");
const vigemNative_1 = require("./vigemNative");
const VIGEM_RELEASES = "https://github.com/nefarius/ViGEmBus/releases";
const INSTALL_STEPS = [
    `Download the ViGEmBus 1.22.0 installer (.exe) from the official release page: ${VIGEM_RELEASES}`,
    "Run it and accept the Windows prompt. Restart the PC if the installer asks.",
    "Start DroidPad again. (The project is retired upstream, but 1.22.0 is the final signed version and still works on Windows 10/11.)",
];
function fallback(status, log) {
    log(`${status.title}: ${status.detail}`);
    return {
        adapter: new LoggingGamepadAdapter_1.LoggingGamepadAdapter(null),
        status: { driver: "logging", ready: false, ...status },
    };
}
/** Never throws: if the driver is unavailable, input is still received and shown, just not sent to games. */
async function createGamepadAdapter(opts = {}) {
    const log = opts.log ?? (() => { });
    const platform = opts.platform ?? process.platform;
    const mode = opts.mode ?? (process.env.DROIDPAD_GAMEPAD === "logging" ? "logging" : "auto");
    if (mode === "logging") {
        return fallback({ title: "Test mode", detail: "Virtual controller disabled (DROIDPAD_GAMEPAD=logging). Input is shown here only.", fix: [] }, log);
    }
    if (platform !== "win32") {
        return fallback({ title: "Virtual controller needs Windows", detail: "Input is received and displayed, but this OS cannot create a virtual Xbox controller.", fix: [] }, log);
    }
    const dll = opts.dllPath !== undefined ? opts.dllPath : (0, vigemNative_1.findViGEmClientDll)();
    if (!dll) {
        return fallback({
            title: "ViGEmClient.dll not found",
            detail: "The helper library is missing from vendor/vigem/x64.",
            fix: ["Re-extract the DroidPad folder so vendor\\vigem\\x64\\ViGEmClient.dll exists, or set DROIDPAD_VIGEM_DLL to its path."],
        }, log);
    }
    let api;
    try {
        api = (opts.loadApi ?? vigemNative_1.loadViGEmApi)(dll);
    }
    catch (e) {
        return fallback({
            title: "Could not load the driver library",
            detail: e.message,
            fix: ["Run `npm install` in the desktop folder (it installs the koffi library), then start DroidPad again."],
        }, log);
    }
    const adapter = new ViGEmGamepadAdapter_1.ViGEmGamepadAdapter(api, log);
    try {
        await adapter.connect();
    }
    catch (e) {
        if (e instanceof ViGEmGamepadAdapter_1.ViGEmError && e.kind === "bus_missing") {
            return fallback({ title: "Virtual controller driver not installed", detail: e.message, fix: INSTALL_STEPS }, log);
        }
        return fallback({
            title: "Virtual controller unavailable",
            detail: e.message,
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
