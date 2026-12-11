"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PROTOCOL_VERSION = void 0;
exports.validateControllerState = validateControllerState;
exports.parseClientMessage = parseClientMessage;
const controller_1 = require("./controller");
Object.defineProperty(exports, "PROTOCOL_VERSION", { enumerable: true, get: function () { return controller_1.PROTOCOL_VERSION; } });
const BUTTON_SET = new Set(controller_1.BUTTON_IDS);
function isRecord(v) {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}
/** Non-finite numbers are rejected; finite out-of-range numbers are clamped. */
function axis(v, min, max) {
    if (typeof v !== "number" || !Number.isFinite(v))
        return null;
    return Math.min(max, Math.max(min, v));
}
function validateControllerState(input) {
    if (!isRecord(input))
        return { ok: false, error: "payload must be an object" };
    const { leftStick, rightStick, triggers, buttons } = input;
    if (!isRecord(leftStick) || !isRecord(rightStick) || !isRecord(triggers)) {
        return { ok: false, error: "leftStick, rightStick and triggers must be objects" };
    }
    const lx = axis(leftStick.x, -1, 1);
    const ly = axis(leftStick.y, -1, 1);
    const rx = axis(rightStick.x, -1, 1);
    const ry = axis(rightStick.y, -1, 1);
    const lt = axis(triggers.left, 0, 1);
    const rt = axis(triggers.right, 0, 1);
    if ([lx, ly, rx, ry, lt, rt].some((n) => n === null)) {
        return { ok: false, error: "axis values must be finite numbers" };
    }
    if (!Array.isArray(buttons) || buttons.length > controller_1.BUTTON_IDS.length) {
        return { ok: false, error: "buttons must be an array of known button ids" };
    }
    const unique = new Set();
    for (const b of buttons) {
        if (typeof b !== "string" || !BUTTON_SET.has(b)) {
            return { ok: false, error: "unknown button id" };
        }
        unique.add(b);
    }
    return {
        ok: true,
        value: {
            leftStick: { x: lx, y: ly },
            rightStick: { x: rx, y: ry },
            triggers: { left: lt, right: rt },
            buttons: [...unique],
        },
    };
}
/** Parse + validate one raw text frame from the phone. Unknown message types are rejected. */
function parseClientMessage(raw) {
    let data;
    try {
        data = JSON.parse(raw);
    }
    catch {
        return { ok: false, error: "invalid JSON" };
    }
    if (!isRecord(data) || typeof data.type !== "string") {
        return { ok: false, error: "missing message type" };
    }
    switch (data.type) {
        case "hello": {
            if (typeof data.version !== "number")
                return { ok: false, error: "version required" };
            if (typeof data.deviceName !== "string" || data.deviceName.length > 64) {
                return { ok: false, error: "deviceName must be a string up to 64 chars" };
            }
            const pairingToken = data.pairingToken;
            const sessionToken = data.sessionToken;
            if (pairingToken !== undefined && typeof pairingToken !== "string") {
                return { ok: false, error: "pairingToken must be a string" };
            }
            if (sessionToken !== undefined && typeof sessionToken !== "string") {
                return { ok: false, error: "sessionToken must be a string" };
            }
            return {
                ok: true,
                value: {
                    type: "hello",
                    version: data.version,
                    deviceName: data.deviceName,
                    pairingToken: pairingToken,
                    sessionToken: sessionToken,
                },
            };
        }
        case "controller_state": {
            if (typeof data.sequence !== "number" || !Number.isSafeInteger(data.sequence) || data.sequence < 0) {
                return { ok: false, error: "sequence must be a non-negative integer" };
            }
            if (typeof data.timestamp !== "number" || !Number.isFinite(data.timestamp)) {
                return { ok: false, error: "timestamp must be a number" };
            }
            const state = validateControllerState(data.payload);
            if (!state.ok)
                return state;
            return {
                ok: true,
                value: { type: "controller_state", sequence: data.sequence, timestamp: data.timestamp, payload: state.value },
            };
        }
        case "ping": {
            if (typeof data.timestamp !== "number" || !Number.isFinite(data.timestamp)) {
                return { ok: false, error: "timestamp must be a number" };
            }
            return { ok: true, value: { type: "ping", timestamp: data.timestamp } };
        }
        default:
            return { ok: false, error: `unknown message type "${data.type}"` };
    }
}
