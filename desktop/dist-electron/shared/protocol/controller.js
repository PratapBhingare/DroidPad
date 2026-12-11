"use strict";
/**
 * Canonical controller model shared by the phone app and the PC server.
 * Do not import any Node-only or React-Native-only modules here.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.BUTTON_IDS = exports.PROTOCOL_VERSION = void 0;
exports.neutralState = neutralState;
exports.PROTOCOL_VERSION = 1;
/** Fixed Xbox-style identifiers. The UI may show PlayStation names, but the wire format always uses these. */
exports.BUTTON_IDS = [
    "A", "B", "X", "Y",
    "LB", "RB",
    "BACK", "START",
    "LSTICK", "RSTICK",
    "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT",
];
function neutralState() {
    return {
        leftStick: { x: 0, y: 0 },
        rightStick: { x: 0, y: 0 },
        triggers: { left: 0, right: 0 },
        buttons: [],
    };
}
