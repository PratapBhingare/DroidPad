import { test } from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { DroidPadServer } from "../src/server/DroidPadServer";
import { LoggingGamepadAdapter } from "../src/gamepad/LoggingGamepadAdapter";
import { PROTOCOL_VERSION } from "../../shared/protocol/controller";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function setup(overrides = {}) {
  const adapter = new LoggingGamepadAdapter();
  const server = new DroidPadServer(adapter, { host: "127.0.0.1", port: 0, inputTimeoutMs: 200, gamepadTickMs: 4, ...overrides });
  const port = await server.start();
  return { adapter, server, url: `ws://127.0.0.1:${port}` };
}

type Client = { ws: WebSocket; msgs: any[]; closed: Promise<number> };
function connect(url: string): Promise<Client> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const msgs: any[] = [];
    const closed = new Promise<number>((r) => ws.on("close", (code) => r(code)));
    ws.on("message", (d) => msgs.push(JSON.parse(d.toString())));
    ws.on("open", () => resolve({ ws, msgs, closed }));
    ws.on("error", reject);
  });
}
const hello = (c: Client, extra: object) =>
  c.ws.send(JSON.stringify({ type: "hello", version: PROTOCOL_VERSION, deviceName: "Phone", ...extra }));
const state = (seq: number, over: any = {}) =>
  JSON.stringify({
    type: "controller_state", sequence: seq, timestamp: Date.now(),
    payload: { leftStick: { x: 0.5, y: -0.2 }, rightStick: { x: 0, y: 0 }, triggers: { left: 0, right: 1 }, buttons: ["A", "RB"], ...over },
  });

async function pair(url: string, server: DroidPadServer) {
  const c = await connect(url);
  hello(c, { pairingToken: server.getPairingToken().token });
  await sleep(50);
  return c;
}

test("pairs with a valid token and applies controller state", async () => {
  const { adapter, server, url } = await setup();
  const c = await pair(url, server);
  assert.equal(c.msgs[0].type, "welcome");
  c.ws.send(state(1));
  await sleep(50);
  assert.deepEqual(adapter.lastState.buttons.sort(), ["A", "RB"]);
  assert.equal(adapter.lastState.leftStick.x, 0.5);
  assert.equal(adapter.lastState.triggers.right, 1);
  c.ws.close(); await server.stop();
});

test("rejects a wrong pairing token and ignores input before auth", async () => {
  const { adapter, server, url } = await setup();
  const c = await connect(url);
  c.ws.send(state(1));
  await sleep(30);
  assert.equal(c.msgs[0].code, "not_authenticated");
  hello(c, { pairingToken: "WRONGCODE" });
  assert.equal(await c.closed, 1008);
  assert.equal(adapter.updates, 0);
  await server.stop();
});

test("pairing token is single use", async () => {
  const { server, url } = await setup();
  const token = server.getPairingToken().token;
  const a = await connect(url); hello(a, { pairingToken: token }); await sleep(50);
  assert.equal(a.msgs[0].type, "welcome");
  a.ws.close(); await sleep(50);
  const b = await connect(url); hello(b, { pairingToken: token }); 
  await b.closed;
  assert.equal(b.msgs[0].code, "auth_failed");
  await server.stop();
});

test("second phone is refused while one controller is active", async () => {
  const { server, url } = await setup();
  const a = await pair(url, server);
  const b = await pair(url, server);
  assert.equal(b.msgs[0].code, "busy");
  assert.equal(a.ws.readyState, WebSocket.OPEN);
  a.ws.close(); await server.stop();
});

test("disconnect releases all controls", async () => {
  const { adapter, server, url } = await setup();
  const c = await pair(url, server);
  c.ws.send(state(1)); await sleep(30);
  assert.equal(adapter.lastState.buttons.length, 2);
  c.ws.close(); await sleep(50);
  assert.deepEqual(adapter.lastState.buttons, []);
  assert.equal(adapter.lastState.triggers.right, 0);
  await server.stop();
});

test("watchdog releases controls when input stops without a disconnect", async () => {
  const { adapter, server, url } = await setup();
  const c = await pair(url, server);
  c.ws.send(state(1)); await sleep(30);
  assert.equal(adapter.lastState.buttons.length, 2);
  await sleep(400); // > inputTimeoutMs, socket still open
  assert.deepEqual(adapter.lastState.buttons, []);
  assert.equal(server.input.stats.watchdogReleases, 1);
  c.ws.close(); await server.stop();
});

test("invalid values: NaN/strings/unknown buttons rejected, out-of-range clamped", async () => {
  const { adapter, server, url } = await setup();
  const c = await pair(url, server);
  c.ws.send(state(1, { leftStick: { x: 5, y: -9 } })); await sleep(30);
  assert.equal(adapter.lastState.leftStick.x, 1);
  assert.equal(adapter.lastState.leftStick.y, -1);
  c.ws.send(state(2, { buttons: ["A", "FORMAT_C"] })); 
  c.ws.send(state(3, { leftStick: { x: "1", y: 0 } }));
  c.ws.send('{"type":"run_command","cmd":"calc"}');
  c.ws.send("not json");
  await sleep(50);
  assert.equal(c.msgs.filter((m) => m.code === "bad_message").length, 4);
  assert.equal(adapter.lastState.leftStick.x, 1); // unchanged by rejected frames
  c.ws.close(); await server.stop();
});

test("stale (out-of-order) sequence numbers are ignored", async () => {
  const { adapter, server, url } = await setup();
  const c = await pair(url, server);
  c.ws.send(state(10, { buttons: ["X"] })); await sleep(30);
  c.ws.send(state(5, { buttons: ["Y"] })); await sleep(30);
  assert.deepEqual(adapter.lastState.buttons, ["X"]);
  assert.equal(server.input.stats.stale, 1);
  c.ws.close(); await server.stop();
});

test("oversized message closes the connection", async () => {
  const { server, url } = await setup();
  const c = await pair(url, server);
  c.ws.send("x".repeat(10000));
  assert.equal(await c.closed, 1009);
  await server.stop();
});

test("flooding is rate limited", async () => {
  const { server, url } = await setup({ maxMessagesPerSecond: 50 });
  const c = await pair(url, server);
  for (let i = 1; i <= 120; i++) c.ws.send(state(i));
  assert.equal(await c.closed, 1008);
  await server.stop();
});

test("reconnect with session token replaces a stale connection", async () => {
  const { server, url } = await setup();
  const a = await pair(url, server);
  const session = a.msgs[0].sessionToken;
  const b = await connect(url); hello(b, { sessionToken: session }); await sleep(50);
  assert.equal(b.msgs[0].type, "welcome");
  await a.closed;
  b.ws.close(); await server.stop();
});

test("emits accepted controller state for the desktop live monitor", async () => {
  const { server, url } = await setup();
  const c = await pair(url, server);
  const received: any[] = [];
  server.on("controller-state", (value) => received.push(value));
  c.ws.send(state(1, { buttons: ["A"], leftStick: { x: -0.75, y: 0.25 } }));
  await sleep(30);
  assert.equal(received.length, 1);
  assert.deepEqual(received[0].buttons, ["A"]);
  assert.equal(received[0].leftStick.x, -0.75);
  c.ws.close();
  await server.stop();
});

test("ping gets a pong", async () => {
  const { server, url } = await setup();
  const c = await pair(url, server);
  c.ws.send(JSON.stringify({ type: "ping", timestamp: 123 })); await sleep(30);
  assert.equal(c.msgs.at(-1).type, "pong");
  assert.equal(c.msgs.at(-1).timestamp, 123);
  c.ws.close(); await server.stop();
});

test("LT/RT from the phone reach the controller-state event and the gamepad adapter", async () => {
  const { adapter, server, url } = await setup();
  const events: any[] = [];
  server.on("controller-state", (s) => events.push(s));
  const c = await pair(url, server);
  // Exactly what the phone sends when LT and RT are held
  c.ws.send(state(1, { leftStick: { x: 0, y: 0 }, triggers: { left: 1, right: 1 }, buttons: [] }));
  await sleep(50);
  assert.ok(events.some((e) => e.triggers.left === 1 && e.triggers.right === 1));
  assert.equal(adapter.lastState.triggers.left, 1);
  assert.equal(adapter.lastState.triggers.right, 1);
  assert.deepEqual(adapter.lastState.buttons, []);
  c.ws.close(); await server.stop();
});
