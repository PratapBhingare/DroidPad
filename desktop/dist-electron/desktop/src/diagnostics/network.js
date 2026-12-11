"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.getLocalIPv4Addresses = getLocalIPv4Addresses;
const node_os_1 = __importDefault(require("node:os"));
/** Usable IPv4 addresses for the phone to connect to (skips loopback and link-local 169.254.x.x). */
function getLocalIPv4Addresses() {
    const out = [];
    for (const [name, infos] of Object.entries(node_os_1.default.networkInterfaces())) {
        for (const info of infos ?? []) {
            if (info.family !== "IPv4" || info.internal)
                continue;
            if (info.address.startsWith("169.254."))
                continue;
            out.push({ interfaceName: name, address: info.address });
        }
    }
    return out;
}
