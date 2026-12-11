import { test } from "node:test";
import assert from "node:assert/strict";
import { toXusbReport, stickToInt16, triggerToByte, neutralReport, XUSB_BUTTON } from "../src/gamepad/xusb";
import { BUTTON_IDS, neutralState } from "../../shared/protocol/controller";

test("stick scaling covers the full asymmetric int16 range and clamps", () => {
  assert.equal(stickToInt16(0), 0);
  assert.equal(stickToInt16(1), 32767);
  assert.equal(stickToInt16(-1), -32768);
  assert.equal(stickToInt16(5), 32767);
  assert.equal(stickToInt16(-5), -32768);
  assert.equal(stickToInt16(NaN), 0);
  assert.equal(stickToInt16(0.5), 16384);
});

test("trigger scaling is 0..255", () => {
  assert.equal(triggerToByte(0), 0);
  assert.equal(triggerToByte(1), 255);
  assert.equal(triggerToByte(0.5), 128);
  assert.equal(triggerToByte(2), 255);
  assert.equal(triggerToByte(-1), 0);
});

test("button bits match the XInput constants", () => {
  assert.equal(XUSB_BUTTON.A, 0x1000); assert.equal(XUSB_BUTTON.B, 0x2000);
  assert.equal(XUSB_BUTTON.X, 0x4000); assert.equal(XUSB_BUTTON.Y, 0x8000);
  assert.equal(XUSB_BUTTON.LB, 0x0100); assert.equal(XUSB_BUTTON.RB, 0x0200);
  assert.equal(XUSB_BUTTON.START, 0x0010); assert.equal(XUSB_BUTTON.BACK, 0x0020);
  assert.equal(XUSB_BUTTON.LSTICK, 0x0040); assert.equal(XUSB_BUTTON.RSTICK, 0x0080);
  assert.equal(XUSB_BUTTON.DPAD_UP, 0x0001); assert.equal(XUSB_BUTTON.DPAD_RIGHT, 0x0008);
  // every protocol button has a unique bit
  const bits = BUTTON_IDS.map((b) => XUSB_BUTTON[b]);
  assert.equal(new Set(bits).size, BUTTON_IDS.length);
  assert.ok(bits.every((b) => (b & (b - 1)) === 0));
});

test("full state maps correctly; stick Y up stays positive", () => {
  const s = neutralState();
  s.buttons = ["A", "RB", "DPAD_LEFT"];
  s.leftStick = { x: 1, y: 1 }; s.rightStick = { x: -1, y: -0.5 };
  s.triggers = { left: 1, right: 0.2 };
  assert.deepEqual(toXusbReport(s), {
    wButtons: 0x1000 | 0x0200 | 0x0004, bLeftTrigger: 255, bRightTrigger: 51,
    sThumbLX: 32767, sThumbLY: 32767, sThumbRX: -32768, sThumbRY: -16384,
  });
});

test("neutral state is a neutral report; opposite d-pad directions cancel", () => {
  assert.deepEqual(toXusbReport(neutralState()), neutralReport());
  const s = neutralState(); s.buttons = ["DPAD_UP", "DPAD_DOWN", "DPAD_LEFT"];
  assert.equal(toXusbReport(s).wButtons, 0x0004);
});
