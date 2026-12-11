import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

// Runs the real renderer.js against a tiny fake DOM and feeds it controller states.
function loadRenderer() {
  class El {
    textContent = ""; className = ""; style: any = {}; children: El[] = [];
    classList = { set: new Set<string>(), toggle: (c: string, on: boolean) => (on ? this.classList.set.add(c) : this.classList.set.delete(c)) };
    parentElement: El | null = null;
    addEventListener() {}
    appendChild(c: El) { c.parentElement = this; this.children.push(c); }
    replaceChildren() { this.children = []; }
  }
  const els = new Map<string, El>();
  const get = (id: string) => { if (!els.has(id)) { const e = new El(); e.parentElement = new El(); els.set(id, e); } return els.get(id)!; };
  let onState: (s: any) => void = () => {};
  const api = {
    getInitial: async () => ({ running: true, addresses: [] }), onControllerState: (cb: any) => (onState = cb),
    onConnection() {}, onPairing() {}, onLog() {},
  };
  const sandbox: any = {
    window: { droidpad: api }, navigator: {}, Date, Number, Math,
    document: { getElementById: get, createElement: () => new El() },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, "../electron/renderer/renderer.js"), "utf8"), sandbox);
  return { push: (s: any) => onState(s), get };
}

const base = () => ({ leftStick: { x: 0, y: 0 }, rightStick: { x: 0, y: 0 }, triggers: { left: 0, right: 0 }, buttons: [] as string[] });
const chips = (r: ReturnType<typeof loadRenderer>) => r.get("active-buttons").children.map((c) => c.textContent);

test("desktop panel shows RT and LT while held, and the trigger boxes light up", () => {
  const r = loadRenderer();
  r.push({ ...base(), triggers: { left: 0, right: 1 } });
  assert.deepEqual(chips(r), ["RT 100%"]);
  assert.equal(r.get("right-trigger-value").textContent, "1.00");
  assert.ok(r.get("right-trigger-value").parentElement!.classList.set.has("on"));
  assert.ok(!r.get("left-trigger-value").parentElement!.classList.set.has("on"));
  r.push({ ...base(), triggers: { left: 1, right: 1 }, buttons: ["A"] });
  assert.deepEqual(chips(r), ["LT 100%", "RT 100%", "A"]);
  r.push(base());
  assert.deepEqual(chips(r), ["Nothing pressed"]);
  assert.ok(!r.get("left-trigger-value").parentElement!.classList.set.has("on"));
});
