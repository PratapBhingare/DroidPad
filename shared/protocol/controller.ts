/**
 * Canonical controller model shared by the phone app and the PC server.
 * Do not import any Node-only or React-Native-only modules here.
 */

export const PROTOCOL_VERSION = 1;

/** Fixed Xbox-style identifiers. The UI may show PlayStation names, but the wire format always uses these. */
export const BUTTON_IDS = [
  "A", "B", "X", "Y",
  "LB", "RB",
  "BACK", "START",
  "LSTICK", "RSTICK",
  "DPAD_UP", "DPAD_DOWN", "DPAD_LEFT", "DPAD_RIGHT",
] as const;

export type ButtonId = (typeof BUTTON_IDS)[number];

export type Stick = {
  x: number; // -1.0 .. 1.0
  y: number; // -1.0 .. 1.0
};

export type Triggers = {
  left: number; // 0.0 .. 1.0
  right: number; // 0.0 .. 1.0
};

export type ControllerState = {
  leftStick: Stick;
  rightStick: Stick;
  triggers: Triggers;
  buttons: ButtonId[];
};

export function neutralState(): ControllerState {
  return {
    leftStick: { x: 0, y: 0 },
    rightStick: { x: 0, y: 0 },
    triggers: { left: 0, right: 0 },
    buttons: [],
  };
}
