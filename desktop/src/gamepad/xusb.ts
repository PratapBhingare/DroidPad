import type { ButtonId, ControllerState } from "../../../shared/protocol/controller";

/** Same layout as XINPUT_GAMEPAD / ViGEm's XUSB_REPORT (12 bytes). */
export type XusbReport = {
  wButtons: number;
  bLeftTrigger: number; // 0..255
  bRightTrigger: number; // 0..255
  sThumbLX: number; // -32768..32767
  sThumbLY: number; // positive = up
  sThumbRX: number;
  sThumbRY: number;
};

/** XUSB button bit flags (identical to XInput). The Guide button (0x0400) is intentionally not mapped. */
export const XUSB_BUTTON: Record<ButtonId, number> = {
  DPAD_UP: 0x0001,
  DPAD_DOWN: 0x0002,
  DPAD_LEFT: 0x0004,
  DPAD_RIGHT: 0x0008,
  START: 0x0010,
  BACK: 0x0020,
  LSTICK: 0x0040,
  RSTICK: 0x0080,
  LB: 0x0100,
  RB: 0x0200,
  A: 0x1000,
  B: 0x2000,
  X: 0x4000,
  Y: 0x8000,
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** -1..1 -> -32768..32767 (the range is asymmetric, so negatives and positives scale differently). */
export function stickToInt16(v: number): number {
  if (!Number.isFinite(v)) return 0;
  const c = clamp(v, -1, 1);
  return c >= 0 ? Math.round(c * 32767) : Math.round(c * 32768);
}

/** 0..1 -> 0..255 */
export function triggerToByte(v: number): number {
  if (!Number.isFinite(v)) return 0;
  return Math.round(clamp(v, 0, 1) * 255);
}

export function neutralReport(): XusbReport {
  return { wButtons: 0, bLeftTrigger: 0, bRightTrigger: 0, sThumbLX: 0, sThumbLY: 0, sThumbRX: 0, sThumbRY: 0 };
}

export function toXusbReport(state: ControllerState): XusbReport {
  let wButtons = 0;
  for (const b of state.buttons) wButtons |= XUSB_BUTTON[b] ?? 0;

  // XInput cannot express opposite d-pad directions at once (a real d-pad cannot either).
  if ((wButtons & 0x0003) === 0x0003) wButtons &= ~0x0003;
  if ((wButtons & 0x000c) === 0x000c) wButtons &= ~0x000c;

  return {
    wButtons,
    bLeftTrigger: triggerToByte(state.triggers.left),
    bRightTrigger: triggerToByte(state.triggers.right),
    sThumbLX: stickToInt16(state.leftStick.x),
    sThumbLY: stickToInt16(state.leftStick.y),
    sThumbRX: stickToInt16(state.rightStick.x),
    sThumbRY: stickToInt16(state.rightStick.y),
  };
}
