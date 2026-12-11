/**
 * Fake phone. Usage:  npm run test-client -- <pairing-code> [ws://host:port]
 * Sends a moving left stick + button presses at 60 Hz for 5 seconds, then disconnects.
 */
import WebSocket from "ws";
import { PROTOCOL_VERSION } from "../../shared/protocol/controller";

const code = process.argv[2];
const url = process.argv[3] ?? "ws://127.0.0.1:8765";
if (!code) {
  console.error("Usage: npm run test-client -- <pairing-code> [ws://host:port]");
  process.exit(1);
}

const ws = new WebSocket(url);
let seq = 0;

ws.on("open", () => {
  ws.send(JSON.stringify({ type: "hello", version: PROTOCOL_VERSION, deviceName: "Test client", pairingToken: code }));
});

ws.on("message", (raw) => {
  const msg = JSON.parse(raw.toString());
  if (msg.type === "welcome") {
    console.log(`Connected to "${msg.serverName}". Sending input for 5 seconds...`);
    const start = Date.now();
    const timer = setInterval(() => {
      const t = (Date.now() - start) / 1000;
      ws.send(JSON.stringify({
        type: "controller_state",
        sequence: seq++,
        timestamp: Date.now(),
        payload: {
          leftStick: { x: Math.cos(t * 2), y: Math.sin(t * 2) },
          rightStick: { x: 0, y: 0 },
          triggers: { left: 0, right: (Math.sin(t) + 1) / 2 },
          buttons: Math.floor(t) % 2 === 0 ? ["A", "RB"] : ["B"],
        },
      }));
      if (t > 5) {
        clearInterval(timer);
        console.log("Done. Closing (the server should release all controls).");
        ws.close();
      }
    }, 1000 / 60);
    setInterval(() => ws.send(JSON.stringify({ type: "ping", timestamp: Date.now() })), 1000).unref();
  } else if (msg.type === "pong") {
    console.log(`ping round-trip: ${Date.now() - msg.timestamp} ms`);
  } else if (msg.type === "error") {
    console.error(`Server error (${msg.code}): ${msg.message}`);
  }
});

ws.on("error", (e) => console.error("Connection failed:", e.message));
ws.on("close", () => process.exit(0));
