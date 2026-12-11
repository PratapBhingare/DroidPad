"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DroidPadServer = void 0;
const node_events_1 = require("node:events");
const node_crypto_1 = require("node:crypto");
const ws_1 = require("ws");
const controller_1 = require("../../../shared/protocol/controller");
const validation_1 = require("../../../shared/protocol/validation");
const InputStateManager_1 = require("../input/InputStateManager");
const config_1 = require("../config/config");
const AUTH_DEADLINE_MS = 5000;
const MAX_FAILED_AUTH_BEFORE_ROTATE = 5;
function safeEqual(a, b) {
    const ba = Buffer.from(a);
    const bb = Buffer.from(b);
    return ba.length === bb.length && (0, node_crypto_1.timingSafeEqual)(ba, bb);
}
/**
 * Events: "log"(line), "client-connected"(deviceName, remote), "client-disconnected"(deviceName), "controller-state"(state), "listening"(port)
 */
class DroidPadServer extends node_events_1.EventEmitter {
    adapter;
    config;
    input;
    wss = null;
    active = null;
    validSessions = new Set();
    pairingToken = "";
    pairingExpiresAt = 0;
    failedAuth = 0;
    sweepTimer = null;
    constructor(adapter, overrides = {}) {
        super();
        this.adapter = adapter;
        this.config = { ...config_1.defaultConfig, ...overrides };
        this.input = new InputStateManager_1.InputStateManager(adapter, {
            tickMs: this.config.gamepadTickMs,
            inputTimeoutMs: this.config.inputTimeoutMs,
            onWatchdogRelease: () => {
                this.log("input timeout: all controls released");
                this.emit("controller-state", this.input.current());
            },
        });
        this.rotatePairingToken();
    }
    /* ---------- lifecycle ---------- */
    async start() {
        await this.adapter.connect();
        const wss = new ws_1.WebSocketServer({
            host: this.config.host,
            port: this.config.port,
            maxPayload: this.config.maxMessageBytes,
        });
        this.wss = wss;
        await new Promise((resolve, reject) => {
            wss.once("listening", () => resolve());
            wss.once("error", reject);
        });
        wss.on("connection", (socket, req) => this.onConnection(socket, req.socket.remoteAddress ?? "unknown"));
        wss.on("error", (err) => this.log(`server error: ${err.message}`));
        this.input.start();
        this.sweepTimer = setInterval(() => this.sweepDeadClients(), 1000);
        const port = this.port;
        this.emit("listening", port);
        return port;
    }
    async stop() {
        if (this.sweepTimer)
            clearInterval(this.sweepTimer);
        this.sweepTimer = null;
        this.input.stop();
        const wss = this.wss;
        this.wss = null;
        if (wss) {
            for (const c of wss.clients)
                c.terminate();
            await new Promise((resolve) => wss.close(() => resolve()));
        }
        await this.adapter.disconnect();
    }
    get port() {
        const addr = this.wss?.address();
        return typeof addr === "object" && addr ? addr.port : this.config.port;
    }
    get activeDeviceName() {
        return this.active?.deviceName ?? null;
    }
    /* ---------- pairing ---------- */
    rotatePairingToken() {
        // 8 chars, unambiguous alphabet, ~40 bits of randomness. Short-lived (see pairingTokenTtlMs).
        const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        const bytes = (0, node_crypto_1.randomBytes)(8);
        this.pairingToken = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
        this.pairingExpiresAt = Date.now() + this.config.pairingTokenTtlMs;
        this.failedAuth = 0;
        return this.pairingToken;
    }
    getPairingToken() {
        if (Date.now() > this.pairingExpiresAt)
            this.rotatePairingToken();
        return { token: this.pairingToken, expiresAt: this.pairingExpiresAt };
    }
    /* ---------- connection handling ---------- */
    onConnection(socket, remote) {
        const ctx = {
            socket,
            remote,
            authed: false,
            deviceName: "unknown",
            sessionToken: null,
            windowStart: Date.now(),
            windowCount: 0,
            lastMessageAt: Date.now(),
        };
        this.log(`connection from ${remote}`);
        const authTimer = setTimeout(() => {
            if (!ctx.authed) {
                this.sendError(ctx, "not_authenticated", "hello not received in time");
                socket.close(1008, "auth timeout");
            }
        }, AUTH_DEADLINE_MS);
        socket.on("message", (data, isBinary) => this.onMessage(ctx, data, isBinary));
        socket.on("error", (err) => this.log(`socket error (${remote}): ${err.message}`));
        socket.on("close", () => {
            clearTimeout(authTimer);
            this.onClose(ctx);
        });
    }
    onMessage(ctx, data, isBinary) {
        const now = Date.now();
        ctx.lastMessageAt = now;
        if (now - ctx.windowStart >= 1000) {
            ctx.windowStart = now;
            ctx.windowCount = 0;
        }
        if (++ctx.windowCount > this.config.maxMessagesPerSecond) {
            this.sendError(ctx, "rate_limited", "too many messages");
            ctx.socket.close(1008, "rate limited");
            return;
        }
        if (isBinary) {
            this.sendError(ctx, "bad_message", "binary frames are not supported");
            return;
        }
        const parsed = (0, validation_1.parseClientMessage)(data.toString());
        if (!parsed.ok) {
            this.sendError(ctx, "bad_message", parsed.error);
            return;
        }
        const msg = parsed.value;
        if (msg.type === "hello") {
            this.handleHello(ctx, msg);
            return;
        }
        if (!ctx.authed) {
            this.sendError(ctx, "not_authenticated", "send hello first");
            return;
        }
        // Only the currently active session may drive the gamepad.
        if (this.active !== ctx)
            return;
        if (msg.type === "ping") {
            // Heartbeats keep the WebSocket alive but must not refresh the controller-input
            // watchdog; only actual controller_state messages should do that.
            this.send(ctx, { type: "pong", timestamp: msg.timestamp, serverTime: Date.now() });
        }
        else if (msg.type === "controller_state") {
            if (this.input.apply(msg.sequence, msg.payload)) {
                this.emit("controller-state", msg.payload);
            }
        }
    }
    handleHello(ctx, msg) {
        if (ctx.authed) {
            this.sendError(ctx, "bad_message", "already authenticated");
            return;
        }
        if (msg.version !== controller_1.PROTOCOL_VERSION) {
            this.sendError(ctx, "unsupported_version", `server speaks protocol ${controller_1.PROTOCOL_VERSION}`);
            ctx.socket.close(1008, "version");
            return;
        }
        let sessionToken = null;
        let reconnecting = false;
        if (msg.sessionToken && [...this.validSessions].some((t) => safeEqual(t, msg.sessionToken))) {
            sessionToken = msg.sessionToken;
            reconnecting = true;
        }
        else if (msg.pairingToken) {
            const { token } = this.getPairingToken();
            if (safeEqual(token, msg.pairingToken.toUpperCase())) {
                sessionToken = (0, node_crypto_1.randomBytes)(24).toString("base64url");
                this.validSessions.add(sessionToken);
                this.rotatePairingToken(); // single use
            }
        }
        if (!sessionToken) {
            this.failedAuth++;
            this.log(`auth failed from ${ctx.remote}`);
            if (this.failedAuth >= MAX_FAILED_AUTH_BEFORE_ROTATE)
                this.rotatePairingToken();
            this.sendError(ctx, "auth_failed", "invalid or expired pairing token");
            ctx.socket.close(1008, "auth failed");
            return;
        }
        // One controller at a time. A reconnect with the same session replaces a (possibly dead) old socket.
        if (this.active) {
            if (reconnecting && this.active.sessionToken === sessionToken) {
                this.log("replacing previous connection for same session");
                const old = this.active;
                this.active = null;
                old.socket.close(1000, "replaced");
                this.input.releaseAll();
                this.emit("controller-state", this.input.current());
            }
            else {
                this.sendError(ctx, "busy", "another controller is already connected");
                ctx.socket.close(1008, "busy");
                return;
            }
        }
        ctx.authed = true;
        ctx.deviceName = msg.deviceName;
        ctx.sessionToken = sessionToken;
        this.active = ctx;
        this.input.newSession();
        this.send(ctx, { type: "welcome", version: controller_1.PROTOCOL_VERSION, serverName: this.config.serverName, sessionToken });
        this.log(`"${ctx.deviceName}" connected (${ctx.remote})${reconnecting ? " [reconnect]" : " [new pairing]"}`);
        this.emit("client-connected", ctx.deviceName, ctx.remote);
    }
    onClose(ctx) {
        if (this.active !== ctx)
            return;
        this.active = null;
        this.input.releaseAll(); // never leave buttons stuck
        this.emit("controller-state", this.input.current());
        this.log(`"${ctx.deviceName}" disconnected: all controls released`);
        this.emit("client-disconnected", ctx.deviceName);
    }
    /** Terminate sockets that went silent (dead Wi-Fi, unplugged USB) without a clean close. */
    sweepDeadClients() {
        const limit = this.config.inputTimeoutMs * 3;
        const now = Date.now();
        for (const c of this.wss?.clients ?? []) {
            const ctx = this.active?.socket === c ? this.active : null;
            if (ctx && now - ctx.lastMessageAt > limit) {
                this.log("client silent too long: dropping connection");
                c.terminate();
            }
        }
    }
    /* ---------- helpers ---------- */
    send(ctx, msg) {
        if (ctx.socket.readyState === ws_1.WebSocket.OPEN)
            ctx.socket.send(JSON.stringify(msg));
    }
    sendError(ctx, code, message) {
        this.send(ctx, { type: "error", code, message });
    }
    log(line) {
        this.emit("log", line);
    }
}
exports.DroidPadServer = DroidPadServer;
