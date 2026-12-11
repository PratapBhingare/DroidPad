"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.defaultConfig = void 0;
exports.defaultConfig = {
    host: "0.0.0.0", // all interfaces: required for Wi-Fi and hotspot clients
    port: 8765,
    serverName: "DroidPad PC",
    inputTimeoutMs: 1000,
    gamepadTickMs: 8,
    pairingTokenTtlMs: 5 * 60 * 1000,
    maxMessageBytes: 4096,
    maxMessagesPerSecond: 300,
};
