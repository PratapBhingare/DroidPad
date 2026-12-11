import fs from "node:fs";
import path from "node:path";
import type { ViGEmApi } from "./ViGEmGamepadAdapter";
import type { XusbReport } from "./xusb";

/** Finds ViGEmClient.dll: env override, then vendor/vigem/x64 next to the app (dev and packaged layouts). */
export function findViGEmClientDll(): string | null {
  const candidates: string[] = [];
  if (process.env.DROIDPAD_VIGEM_DLL) candidates.push(process.env.DROIDPAD_VIGEM_DLL);
  const rel = path.join("vendor", "vigem", "x64", "ViGEmClient.dll");
  let dir = __dirname;
  for (let i = 0; i < 7; i++) {
    candidates.push(path.join(dir, rel));
    dir = path.dirname(dir);
  }
  const resources = (process as NodeJS.Process & { resourcesPath?: string }).resourcesPath;
  if (resources) candidates.push(path.join(resources, rel), path.join(resources, "app.asar.unpacked", rel));
  return candidates.find((c) => fs.existsSync(c)) ?? null;
}

let reportDefined = false;

/**
 * Binds the exported ViGEmClient functions through koffi (prebuilt N-API FFI, no compiler needed).
 * `libPath` is a parameter so tests can load a stub library with identical exports.
 */
export function loadViGEmApi(libPath: string): ViGEmApi {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const koffi = require("koffi");
  const lib = koffi.load(libPath);

  // XUSB_REPORT is passed BY VALUE to vigem_target_x360_update. koffi type names are process-global,
  // so define it only once even if this loader is called again.
  if (!reportDefined) {
    koffi.struct("XUSB_REPORT", {
      wButtons: "uint16",
      bLeftTrigger: "uint8",
      bRightTrigger: "uint8",
      sThumbLX: "int16",
      sThumbLY: "int16",
      sThumbRX: "int16",
      sThumbRY: "int16",
    });
    reportDefined = true;
  }

  const vigem_alloc = lib.func("void *vigem_alloc()");
  const vigem_free = lib.func("void vigem_free(void *client)");
  const vigem_connect = lib.func("uint32 vigem_connect(void *client)");
  const vigem_disconnect = lib.func("void vigem_disconnect(void *client)");
  const vigem_target_x360_alloc = lib.func("void *vigem_target_x360_alloc()");
  const vigem_target_free = lib.func("void vigem_target_free(void *target)");
  const vigem_target_add = lib.func("uint32 vigem_target_add(void *client, void *target)");
  const vigem_target_remove = lib.func("uint32 vigem_target_remove(void *client, void *target)");
  const vigem_target_x360_update = lib.func("uint32 vigem_target_x360_update(void *client, void *target, XUSB_REPORT report)");

  return {
    alloc: () => vigem_alloc(),
    free: (c) => vigem_free(c),
    connect: (c) => vigem_connect(c) >>> 0,
    disconnect: (c) => vigem_disconnect(c),
    x360Alloc: () => vigem_target_x360_alloc(),
    targetFree: (t) => vigem_target_free(t),
    targetAdd: (c, t) => vigem_target_add(c, t) >>> 0,
    targetRemove: (c, t) => vigem_target_remove(c, t) >>> 0,
    x360Update: (c, t, r: XusbReport) => vigem_target_x360_update(c, t, r) >>> 0,
  };
}
