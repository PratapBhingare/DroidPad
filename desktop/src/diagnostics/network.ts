import os from "node:os";

export type LocalAddress = { interfaceName: string; address: string };

/** Usable IPv4 addresses for the phone to connect to (skips loopback and link-local 169.254.x.x). */
export function getLocalIPv4Addresses(): LocalAddress[] {
  const out: LocalAddress[] = [];
  for (const [name, infos] of Object.entries(os.networkInterfaces())) {
    for (const info of infos ?? []) {
      if (info.family !== "IPv4" || info.internal) continue;
      if (info.address.startsWith("169.254.")) continue;
      out.push({ interfaceName: name, address: info.address });
    }
  }
  return out;
}
