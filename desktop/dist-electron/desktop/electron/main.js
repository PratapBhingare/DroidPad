"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
const node_path_1 = __importDefault(require("node:path"));
const qrcode_1 = __importDefault(require("qrcode"));
const DroidPadServer_1 = require("../src/server/DroidPadServer");
const createAdapter_1 = require("../src/gamepad/createAdapter");
const network_1 = require("../src/diagnostics/network");
const PORT = Number(process.env.DROIDPAD_PORT ?? 8765);
let server;
let gamepadStatus = null;
const startupLog = []; // lines written before the window exists
let mainWindow = null;
let started = false;
let selectedAddress;
function publish(channel, payload) {
    if (mainWindow && !mainWindow.isDestroyed())
        mainWindow.webContents.send(channel, payload);
}
function getAddresses() {
    return (0, network_1.getLocalIPv4Addresses)();
}
async function makePairingInfo(address) {
    const addresses = getAddresses();
    const selected = addresses.find((item) => item.address === address) ?? addresses[0];
    if (!selected)
        throw new Error("No local IPv4 address found. Connect this PC to Wi-Fi or your phone hotspot first.");
    selectedAddress = selected.address;
    const { token, expiresAt } = server.getPairingToken();
    const endpoint = `ws://${selected.address}:${server.port}`;
    const payload = {
        app: "DroidPad",
        version: 1,
        endpoint,
        pairingToken: token,
        serverName: server.config.serverName,
    };
    const qrDataUrl = await qrcode_1.default.toDataURL(JSON.stringify(payload), {
        errorCorrectionLevel: "M",
        margin: 2,
        width: 280,
    });
    return {
        addresses,
        selectedAddress: selected.address,
        endpoint,
        pairingToken: token,
        expiresAt,
        qrDataUrl,
        serverName: server.config.serverName,
        port: server.port,
    };
}
function createWindow() {
    mainWindow = new electron_1.BrowserWindow({
        width: 1040,
        height: 780,
        minWidth: 800,
        minHeight: 680,
        backgroundColor: "#0b1020",
        title: "DroidPad Desktop",
        webPreferences: {
            preload: node_path_1.default.join(__dirname, "preload.js"),
            contextIsolation: true,
            nodeIntegration: false,
        },
    });
    mainWindow.loadFile(node_path_1.default.join(__dirname, "../../../electron/renderer/index.html"));
    mainWindow.on("closed", () => { mainWindow = null; });
}
electron_1.ipcMain.handle("droidpad:initial", async () => {
    const addresses = getAddresses();
    const info = addresses.length ? await makePairingInfo(addresses[0].address) : null;
    return {
        running: started,
        addresses,
        pairing: info,
        activeDeviceName: server.activeDeviceName,
        gamepad: gamepadStatus,
        startupLog,
    };
});
electron_1.ipcMain.handle("droidpad:pairing-info", async (_event, address) => makePairingInfo(address));
electron_1.ipcMain.handle("droidpad:refresh-code", async (_event, address) => {
    const token = server.rotatePairingToken();
    publish("droidpad:log", "A new pairing code was generated.");
    return makePairingInfo(address);
});
function wireServer() {
    server.on("log", (line) => publish("droidpad:log", line));
    server.on("controller-state", (state) => publish("droidpad:controller-state", state));
    server.on("client-connected", async (deviceName, remote) => {
        publish("droidpad:connection", { connected: true, deviceName, remote });
        // Pairing codes are single-use. Display the newly rotated code for the next pairing.
        const addresses = getAddresses();
        const targetAddress = selectedAddress && addresses.some((item) => item.address === selectedAddress)
            ? selectedAddress
            : addresses[0]?.address;
        if (targetAddress) {
            try {
                publish("droidpad:pairing", await makePairingInfo(targetAddress));
            }
            catch { /* status remains visible */ }
        }
    });
    server.on("client-disconnected", (deviceName) => {
        publish("droidpad:connection", { connected: false, deviceName });
    });
}
electron_1.app.whenReady().then(async () => {
    const created = await (0, createAdapter_1.createGamepadAdapter)({ log: (line) => { startupLog.push(line); publish("droidpad:log", line); } });
    gamepadStatus = created.status;
    server = new DroidPadServer_1.DroidPadServer(created.adapter, { port: PORT });
    wireServer();
    try {
        await server.start();
        started = true;
    }
    catch (error) {
        console.error("Could not start DroidPad server:", error);
        await created.adapter.disconnect().catch(() => { }); // do not leave a virtual controller plugged in
    }
    createWindow();
});
let quitting = false;
electron_1.app.on("before-quit", (event) => {
    if (!started || quitting)
        return;
    event.preventDefault();
    quitting = true;
    started = false;
    void server.stop().finally(() => electron_1.app.quit());
});
electron_1.app.on("window-all-closed", () => {
    if (process.platform !== "darwin")
        electron_1.app.quit();
});
