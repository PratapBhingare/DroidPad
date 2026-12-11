"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ViGEmGamepadAdapter = exports.ViGEmError = exports.VIGEM = void 0;
exports.errorFromCode = errorFromCode;
const xusb_1 = require("./xusb");
exports.VIGEM = {
    OK: 0x20000000,
    BUS_NOT_FOUND: 0xe0000001,
    NO_FREE_SLOT: 0xe0000002,
    INVALID_TARGET: 0xe0000003,
    BUS_VERSION_MISMATCH: 0xe0000008,
    BUS_ACCESS_FAILED: 0xe0000009,
};
class ViGEmError extends Error {
    kind;
    code;
    constructor(kind, message, code) {
        super(message);
        this.kind = kind;
        this.code = code;
        this.name = "ViGEmError";
    }
}
exports.ViGEmError = ViGEmError;
function errorFromCode(code, step) {
    const hex = `0x${(code >>> 0).toString(16).toUpperCase()}`;
    switch (code >>> 0) {
        case exports.VIGEM.BUS_NOT_FOUND:
            return new ViGEmError("bus_missing", "The ViGEmBus driver is not installed.", code);
        case exports.VIGEM.NO_FREE_SLOT:
            return new ViGEmError("no_free_slot", "Windows has no free Xbox controller slot (the limit is 4). Close other virtual-controller apps.", code);
        case exports.VIGEM.BUS_ACCESS_FAILED:
            return new ViGEmError("access_denied", "The ViGEmBus driver could not be opened. Try restarting your PC or reinstalling the driver.", code);
        case exports.VIGEM.BUS_VERSION_MISMATCH:
            return new ViGEmError("version_mismatch", "ViGEmBus driver version does not match the client library. Install ViGEmBus 1.22.0.", code);
        default:
            return new ViGEmError("other", `ViGEm error ${hex} during ${step}.`, code);
    }
}
/**
 * Presents a virtual Xbox 360 controller to Windows. Games see it as a normal XInput gamepad.
 * - connect() is idempotent and rolls back everything if any step fails.
 * - update() is non-throwing; the first failure is reported once through `onProblem`.
 */
class ViGEmGamepadAdapter {
    api;
    onProblem;
    client = null;
    target = null;
    reportedProblem = false;
    stats = { updates: 0, failures: 0 };
    constructor(api, onProblem = () => { }) {
        this.api = api;
        this.onProblem = onProblem;
    }
    get isConnected() {
        return this.target !== null;
    }
    async connect() {
        if (this.target)
            return;
        const api = this.api;
        const client = api.alloc();
        if (!client)
            throw new ViGEmError("other", "Could not allocate a ViGEm client.");
        const rcConnect = api.connect(client);
        if (rcConnect !== exports.VIGEM.OK) {
            api.free(client);
            throw errorFromCode(rcConnect, "connecting to the driver");
        }
        const target = api.x360Alloc();
        if (!target) {
            api.disconnect(client);
            api.free(client);
            throw new ViGEmError("other", "Could not allocate a virtual Xbox 360 controller.");
        }
        const rcAdd = api.targetAdd(client, target);
        if (rcAdd !== exports.VIGEM.OK) {
            api.targetFree(target);
            api.disconnect(client);
            api.free(client);
            throw errorFromCode(rcAdd, "plugging in the virtual controller");
        }
        this.client = client;
        this.target = target;
        this.send((0, xusb_1.neutralReport)()); // start from a clean, centred state
    }
    update(state) {
        this.send((0, xusb_1.toXusbReport)(state));
    }
    releaseAll() {
        this.send((0, xusb_1.neutralReport)());
    }
    async disconnect() {
        if (!this.target)
            return;
        this.send((0, xusb_1.neutralReport)());
        const { client, target } = this;
        this.client = this.target = null;
        this.api.targetRemove(client, target);
        this.api.targetFree(target);
        this.api.disconnect(client);
        this.api.free(client);
    }
    send(report) {
        if (!this.client || !this.target)
            return;
        const rc = this.api.x360Update(this.client, this.target, report);
        this.stats.updates++;
        if (rc !== exports.VIGEM.OK) {
            this.stats.failures++;
            if (!this.reportedProblem) {
                this.reportedProblem = true;
                this.onProblem(`Virtual controller update failed (${errorFromCode(rc, "sending input").message}). Further failures are not logged.`);
            }
        }
    }
}
exports.ViGEmGamepadAdapter = ViGEmGamepadAdapter;
