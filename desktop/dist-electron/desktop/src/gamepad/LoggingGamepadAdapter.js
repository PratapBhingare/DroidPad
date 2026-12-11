"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LoggingGamepadAdapter = void 0;
exports.formatState = formatState;
const controller_1 = require("../../../shared/protocol/controller");
/** Phase 1 adapter: no driver, just remembers/prints the state so we can verify the pipeline. */
class LoggingGamepadAdapter {
    log;
    lastState = (0, controller_1.neutralState)();
    updates = 0;
    releases = 0;
    constructor(log = null) {
        this.log = log;
    }
    async connect() {
        this.log?.("[gamepad] logging adapter ready (no virtual driver attached)");
    }
    update(state) {
        this.lastState = state;
        this.updates++;
        this.log?.(`[gamepad] ${formatState(state)}`);
    }
    releaseAll() {
        this.lastState = (0, controller_1.neutralState)();
        this.releases++;
        this.log?.("[gamepad] RELEASE ALL");
    }
    async disconnect() {
        this.releaseAll();
    }
}
exports.LoggingGamepadAdapter = LoggingGamepadAdapter;
function formatState(s) {
    const f = (n) => n.toFixed(2);
    return (`L(${f(s.leftStick.x)},${f(s.leftStick.y)}) R(${f(s.rightStick.x)},${f(s.rightStick.y)}) ` +
        `LT=${f(s.triggers.left)} RT=${f(s.triggers.right)} [${s.buttons.join(" ") || "-"}]`);
}
