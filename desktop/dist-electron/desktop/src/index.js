"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const DroidPadServer_1 = require("./server/DroidPadServer");
const LoggingGamepadAdapter_1 = require("./gamepad/LoggingGamepadAdapter");
const network_1 = require("./diagnostics/network");
const verbose = process.argv.includes("--verbose");
const adapter = new LoggingGamepadAdapter_1.LoggingGamepadAdapter(verbose ? console.log : null);
const server = new DroidPadServer_1.DroidPadServer(adapter, { port: Number(process.env.DROIDPAD_PORT ?? 8765) });
server.on("log", (line) => console.log(`\r\x1b[K[server] ${line}`));
async function main() {
    const port = await server.start();
    const addrs = (0, network_1.getLocalIPv4Addresses)();
    const { token } = server.getPairingToken();
    console.log("\n=== DroidPad desktop server ===");
    console.log(`Listening on 0.0.0.0:${port}`);
    console.log("Connect your phone to one of these addresses:");
    if (addrs.length === 0)
        console.log("  (no network address found - connect to Wi-Fi or the phone's hotspot)");
    for (const a of addrs)
        console.log(`  ws://${a.address}:${port}   (${a.interfaceName})`);
    console.log("USB mode (after `adb reverse tcp:8765 tcp:8765`):  ws://127.0.0.1:" + port);
    console.log(`\nPairing code: ${token}   (single use, expires in 5 minutes)`);
    console.log("Start with --verbose to print every controller update.\n");
    // Live one-line status, refreshed ~4x/second, only when not in verbose mode.
    if (!verbose) {
        setInterval(() => {
            const who = server.activeDeviceName ?? "no controller connected";
            process.stdout.write(`\r${who.padEnd(28)} ${(0, LoggingGamepadAdapter_1.formatState)(adapter.lastState).padEnd(70)}`);
        }, 250);
    }
}
main().catch((err) => {
    if (err?.code === "EADDRINUSE")
        console.error("Port already in use. Close the other DroidPad server or set DROIDPAD_PORT.");
    else
        console.error(err);
    process.exit(1);
});
process.on("SIGINT", async () => {
    await server.stop();
    process.exit(0);
});
