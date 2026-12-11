"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const electron_1 = require("electron");
electron_1.contextBridge.exposeInMainWorld("droidpad", {
    getInitial: () => electron_1.ipcRenderer.invoke("droidpad:initial"),
    getPairingInfo: (address) => electron_1.ipcRenderer.invoke("droidpad:pairing-info", address),
    refreshCode: (address) => electron_1.ipcRenderer.invoke("droidpad:refresh-code", address),
    onConnection: (callback) => {
        const listener = (_event, data) => callback(data);
        electron_1.ipcRenderer.on("droidpad:connection", listener);
        return () => electron_1.ipcRenderer.removeListener("droidpad:connection", listener);
    },
    onPairing: (callback) => {
        const listener = (_event, data) => callback(data);
        electron_1.ipcRenderer.on("droidpad:pairing", listener);
        return () => electron_1.ipcRenderer.removeListener("droidpad:pairing", listener);
    },
    onControllerState: (callback) => {
        const listener = (_event, state) => callback(state);
        electron_1.ipcRenderer.on("droidpad:controller-state", listener);
        return () => electron_1.ipcRenderer.removeListener("droidpad:controller-state", listener);
    },
    onLog: (callback) => {
        const listener = (_event, line) => callback(line);
        electron_1.ipcRenderer.on("droidpad:log", listener);
        return () => electron_1.ipcRenderer.removeListener("droidpad:log", listener);
    },
});
