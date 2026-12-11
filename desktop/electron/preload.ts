import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("droidpad", {
  getInitial: () => ipcRenderer.invoke("droidpad:initial"),
  getPairingInfo: (address: string) => ipcRenderer.invoke("droidpad:pairing-info", address),
  refreshCode: (address: string) => ipcRenderer.invoke("droidpad:refresh-code", address),
  onConnection: (callback: (data: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on("droidpad:connection", listener);
    return () => ipcRenderer.removeListener("droidpad:connection", listener);
  },
  onPairing: (callback: (data: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on("droidpad:pairing", listener);
    return () => ipcRenderer.removeListener("droidpad:pairing", listener);
  },
  onControllerState: (callback: (state: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: unknown) => callback(state);
    ipcRenderer.on("droidpad:controller-state", listener);
    return () => ipcRenderer.removeListener("droidpad:controller-state", listener);
  },
  onLog: (callback: (line: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, line: string) => callback(line);
    ipcRenderer.on("droidpad:log", listener);
    return () => ipcRenderer.removeListener("droidpad:log", listener);
  },
});
