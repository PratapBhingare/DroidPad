import { app, BrowserWindow, ipcMain } from "electron";
import path from "node:path";
import QRCode from "qrcode";
import { DroidPadServer } from "../src/server/DroidPadServer";
import { createGamepadAdapter, GamepadStatus } from "../src/gamepad/createAdapter";
import { getLocalIPv4Addresses } from "../src/diagnostics/network";

const PORT = Number(process.env.DROIDPAD_PORT ?? 8765);
let server!: DroidPadServer;
let gamepadStatus: GamepadStatus | null = null;
const startupLog: string[] = []; // lines written before the window exists
let mainWindow: BrowserWindow | null = null;
let started = false;
let selectedAddress: string | undefined;

function publish(channel: string, payload?: unknown) {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, payload);
}

function getAddresses() {
  return getLocalIPv4Addresses();
}

async function makePairingInfo(address: string) {
  const addresses = getAddresses();
  const selected = addresses.find((item) => item.address === address) ?? addresses[0];
  if (!selected) throw new Error("No local IPv4 address found. Connect this PC to Wi-Fi or your phone hotspot first.");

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
  const qrDataUrl = await QRCode.toDataURL(JSON.stringify(payload), {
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
  mainWindow = new BrowserWindow({
    width: 1040,
    height: 780,
    minWidth: 800,
    minHeight: 680,
    backgroundColor: "#0b1020",
    title: "DroidPad Desktop",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  mainWindow.loadFile(path.join(__dirname, "../../../electron/renderer/index.html"));
  mainWindow.on("closed", () => { mainWindow = null; });
}

ipcMain.handle("droidpad:initial", async () => {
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

ipcMain.handle("droidpad:pairing-info", async (_event, address: string) => makePairingInfo(address));
ipcMain.handle("droidpad:refresh-code", async (_event, address: string) => {
  const token = server.rotatePairingToken();
  publish("droidpad:log", "A new pairing code was generated.");
  return makePairingInfo(address);
});

function wireServer() {
  server.on("log", (line: string) => publish("droidpad:log", line));
  server.on("controller-state", (state) => publish("droidpad:controller-state", state));
  server.on("client-connected", async (deviceName: string, remote: string) => {
    publish("droidpad:connection", { connected: true, deviceName, remote });
    // Pairing codes are single-use. Display the newly rotated code for the next pairing.
    const addresses = getAddresses();
    const targetAddress = selectedAddress && addresses.some((item) => item.address === selectedAddress)
      ? selectedAddress
      : addresses[0]?.address;
    if (targetAddress) {
      try { publish("droidpad:pairing", await makePairingInfo(targetAddress)); } catch { /* status remains visible */ }
    }
  });
  server.on("client-disconnected", (deviceName: string) => {
    publish("droidpad:connection", { connected: false, deviceName });
  });
}

app.whenReady().then(async () => {
  const created = await createGamepadAdapter({ log: (line) => { startupLog.push(line); publish("droidpad:log", line); } });
  gamepadStatus = created.status;
  server = new DroidPadServer(created.adapter, { port: PORT });
  wireServer();
  try {
    await server.start();
    started = true;
  } catch (error) {
    console.error("Could not start DroidPad server:", error);
    await created.adapter.disconnect().catch(() => {}); // do not leave a virtual controller plugged in
  }
  createWindow();
});

let quitting = false;
app.on("before-quit", (event) => {
  if (!started || quitting) return;
  event.preventDefault();
  quitting = true;
  started = false;
  void server.stop().finally(() => app.quit());
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
