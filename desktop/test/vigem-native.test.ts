/**
 * Exercises the REAL koffi binding (struct passed by value, pointers, uint32 return codes) against a compiled stub
 * that exports the same vigem_* functions as ViGEmClient.dll. Skipped automatically when no C compiler is available
 * (e.g. on a normal Windows PC), because the stub is only a test double.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import os from "node:os";
import fs from "node:fs";
import { loadViGEmApi } from "../src/gamepad/vigemNative";
import { ViGEmGamepadAdapter, ViGEmError } from "../src/gamepad/ViGEmGamepadAdapter";
import { DroidPadServer } from "../src/server/DroidPadServer";
import { PROTOCOL_VERSION, neutralState } from "../../shared/protocol/controller";
import WebSocket from "ws";

const cc = process.platform === "win32" ? null : ["gcc", "cc"].find((c) => spawnSync(c, ["--version"]).status === 0);
const soPath = path.join(os.tmpdir(), `vigem_stub_${process.pid}.so`);
let koffi: any, lib: any, stubLast: any, stubUpdates: any, stubPlugged: any;

function build(): boolean {
  if (!cc) return false;
  const src = path.join(__dirname, "native", "vigem_stub.c");
  return spawnSync(cc, ["-shared", "-fPIC", "-O1", "-o", soPath, src]).status === 0;
}
const ready = build();
const opts = { skip: ready ? false : "no C compiler available for the stub library" };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function prep() {
  const api = loadViGEmApi(soPath); // defines the XUSB_REPORT type
  if (!lib) {
    koffi = require("koffi"); lib = koffi.load(soPath);
    stubLast = lib.func("void stub_last(_Out_ XUSB_REPORT *out)");
    stubUpdates = lib.func("int stub_updates()");
    stubPlugged = lib.func("int stub_plugged()");
  }
  return api;
}
const lastReport = () => { const out: any = {}; stubLast(out); return out; };

test("FFI: a report passed by value arrives intact in the native library", opts, async () => {
  const api = prep();
  const a = new ViGEmGamepadAdapter(api);
  await a.connect();
  assert.equal(stubPlugged(), 1);
  const s = neutralState();
  s.buttons = ["A", "Y", "LB", "DPAD_UP"];
  s.leftStick = { x: 1, y: -1 }; s.rightStick = { x: -0.5, y: 0.25 };
  s.triggers = { left: 0.5, right: 1 };
  a.update(s);
  assert.deepEqual(lastReport(), {
    wButtons: 0x1000 | 0x8000 | 0x0100 | 0x0001, bLeftTrigger: 128, bRightTrigger: 255,
    sThumbLX: 32767, sThumbLY: -32768, sThumbRX: -16384, sThumbRY: 8192,
  });
  a.releaseAll();
  assert.deepEqual(lastReport(), { wButtons: 0, bLeftTrigger: 0, bRightTrigger: 0, sThumbLX: 0, sThumbLY: 0, sThumbRX: 0, sThumbRY: 0 });
  await a.disconnect();
  assert.equal(stubPlugged(), 0);
});

test("FFI: 'driver not installed' error code is translated", opts, async () => {
  const api = prep();
  process.env.STUB_NO_BUS = "1";
  try { await assert.rejects(new ViGEmGamepadAdapter(api).connect(), (e: ViGEmError) => e.kind === "bus_missing"); }
  finally { delete process.env.STUB_NO_BUS; }
});

test("END TO END: phone message -> server -> ViGEm adapter -> native Xbox report", opts, async () => {
  const api = prep();
  const adapter = new ViGEmGamepadAdapter(api);
  const server = new DroidPadServer(adapter, { host: "127.0.0.1", port: 0, inputTimeoutMs: 300, gamepadTickMs: 4 });
  const port = await server.start();
  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  const msgs: any[] = [];
  ws.on("message", (d) => msgs.push(JSON.parse(d.toString())));
  await new Promise((r) => ws.on("open", r));
  ws.send(JSON.stringify({ type: "hello", version: PROTOCOL_VERSION, deviceName: "Phone", pairingToken: server.getPairingToken().token }));
  await sleep(60);
  assert.equal(msgs[0].type, "welcome");

  // exactly what the phone sends when LT + RT + B are held with the left stick pushed up
  ws.send(JSON.stringify({ type: "controller_state", sequence: 1, timestamp: Date.now(), payload: {
    leftStick: { x: 0, y: 1 }, rightStick: { x: 0, y: 0 }, triggers: { left: 1, right: 1 }, buttons: ["B"] } }));
  await sleep(60);
  assert.deepEqual(lastReport(), { wButtons: 0x2000, bLeftTrigger: 255, bRightTrigger: 255, sThumbLX: 0, sThumbLY: 32767, sThumbRX: 0, sThumbRY: 0 });

  // phone silently stops sending (watchdog) -> controller returns to neutral
  await sleep(500);
  assert.deepEqual(lastReport(), { wButtons: 0, bLeftTrigger: 0, bRightTrigger: 0, sThumbLX: 0, sThumbLY: 0, sThumbRX: 0, sThumbRY: 0 });

  // press again, then disconnect abruptly -> neutral too
  ws.send(JSON.stringify({ type: "controller_state", sequence: 2, timestamp: Date.now(), payload: {
    leftStick: { x: 0, y: 0 }, rightStick: { x: 0, y: 0 }, triggers: { left: 0, right: 0 }, buttons: ["A"] } }));
  await sleep(60);
  assert.equal(lastReport().wButtons, 0x1000);
  ws.terminate(); await sleep(80);
  assert.equal(lastReport().wButtons, 0);

  await server.stop(); // also unplugs the virtual controller
  assert.equal(stubPlugged(), 0);
});

test.after(() => { try { fs.unlinkSync(soPath); } catch { /* ignore */ } });
