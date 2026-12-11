import { test } from "node:test";
import assert from "node:assert/strict";
import { ViGEmApi, ViGEmGamepadAdapter, ViGEmError, VIGEM } from "../src/gamepad/ViGEmGamepadAdapter";
import { createGamepadAdapter } from "../src/gamepad/createAdapter";
import { neutralState } from "../../shared/protocol/controller";

function fakeApi(over: Partial<ViGEmApi> = {}) {
  const calls: string[] = [];
  const reports: any[] = [];
  const api: ViGEmApi = {
    alloc: () => (calls.push("alloc"), {}),
    free: () => void calls.push("free"),
    connect: () => (calls.push("connect"), VIGEM.OK),
    disconnect: () => void calls.push("disconnect"),
    x360Alloc: () => (calls.push("x360Alloc"), {}),
    targetFree: () => void calls.push("targetFree"),
    targetAdd: () => (calls.push("targetAdd"), VIGEM.OK),
    targetRemove: () => (calls.push("targetRemove"), VIGEM.OK),
    x360Update: (_c, _t, r) => (reports.push(r), VIGEM.OK),
    ...over,
  };
  return { api, calls, reports };
}

test("connect plugs in a controller with a neutral report; disconnect unplugs in the right order", async () => {
  const { api, calls, reports } = fakeApi();
  const a = new ViGEmGamepadAdapter(api);
  await a.connect(); await a.connect(); // idempotent
  assert.deepEqual(calls, ["alloc", "connect", "x360Alloc", "targetAdd"]);
  assert.equal(reports.length, 1);
  assert.equal(reports[0].wButtons, 0);
  const s = neutralState(); s.buttons = ["A"]; s.triggers.right = 1;
  a.update(s);
  assert.equal(reports.at(-1).wButtons, 0x1000);
  assert.equal(reports.at(-1).bRightTrigger, 255);
  a.releaseAll();
  assert.deepEqual(reports.at(-1), { wButtons: 0, bLeftTrigger: 0, bRightTrigger: 0, sThumbLX: 0, sThumbLY: 0, sThumbRX: 0, sThumbRY: 0 });
  await a.disconnect();
  assert.deepEqual(calls.slice(4), ["targetRemove", "targetFree", "disconnect", "free"]);
  a.update(s); // after disconnect: ignored, no throw
  assert.equal(a.isConnected, false);
});

test("missing driver is reported clearly and nothing leaks", async () => {
  const { api, calls } = fakeApi({ connect: () => VIGEM.BUS_NOT_FOUND });
  const a = new ViGEmGamepadAdapter(api);
  await assert.rejects(a.connect(), (e: ViGEmError) => e.kind === "bus_missing");
  assert.deepEqual(calls, ["alloc", "free"]);
});

test("failure while plugging in rolls back every allocation", async () => {
  const { api, calls } = fakeApi({ targetAdd: () => VIGEM.NO_FREE_SLOT });
  await assert.rejects(new ViGEmGamepadAdapter(api).connect(), (e: ViGEmError) => e.kind === "no_free_slot");
  assert.deepEqual(calls, ["alloc", "connect", "x360Alloc", "targetFree", "disconnect", "free"]);
});

test("update failures never throw and are reported once", async () => {
  const problems: string[] = [];
  const { api } = fakeApi();
  const a = new ViGEmGamepadAdapter({ ...api, x360Update: () => 0xe0000007 }, (m) => problems.push(m));
  await a.connect();
  for (let i = 0; i < 20; i++) a.update(neutralState());
  assert.equal(problems.length, 1);
  assert.ok(a.stats.failures >= 20);
});

test("createGamepadAdapter: success, missing driver, missing dll, non-windows, forced test mode", async () => {
  const ok = fakeApi();
  const r1 = await createGamepadAdapter({ platform: "win32", dllPath: "x.dll", loadApi: () => ok.api });
  assert.equal(r1.status.ready, true); assert.equal(r1.status.driver, "vigem");

  const r2 = await createGamepadAdapter({ platform: "win32", dllPath: "x.dll", loadApi: () => fakeApi({ connect: () => VIGEM.BUS_NOT_FOUND }).api });
  assert.equal(r2.status.ready, false); assert.equal(r2.status.driver, "logging");
  assert.match(r2.status.title, /not installed/i);
  assert.ok(r2.status.fix.some((s) => s.includes("github.com/nefarius/ViGEmBus")));

  const r3 = await createGamepadAdapter({ platform: "win32", dllPath: null });
  assert.match(r3.status.title, /dll not found/i);

  const r4 = await createGamepadAdapter({ platform: "win32", dllPath: "x.dll", loadApi: () => { throw new Error("boom"); } });
  assert.match(r4.status.title, /load/i); assert.equal(r4.status.ready, false);

  const r5 = await createGamepadAdapter({ platform: "linux" });
  assert.equal(r5.status.ready, false); assert.match(r5.status.title, /Windows/);

  const r6 = await createGamepadAdapter({ platform: "win32", mode: "logging" });
  assert.equal(r6.status.driver, "logging");
  await r6.adapter.connect(); r6.adapter.update(neutralState()); // fallback adapter is fully usable
});
