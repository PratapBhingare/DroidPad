import type { ControllerState } from "../../../shared/protocol/controller";
import type { GamepadAdapter } from "./GamepadAdapter";
import { XusbReport, neutralReport, toXusbReport } from "./xusb";

/** Thin view of ViGEmClient. The real one uses FFI (vigemNative.ts); tests can pass a fake. */
export interface ViGEmApi {
  alloc(): unknown;
  free(client: unknown): void;
  connect(client: unknown): number;
  disconnect(client: unknown): void;
  x360Alloc(): unknown;
  targetFree(target: unknown): void;
  targetAdd(client: unknown, target: unknown): number;
  targetRemove(client: unknown, target: unknown): number;
  x360Update(client: unknown, target: unknown, report: XusbReport): number;
}

export const VIGEM = {
  OK: 0x20000000,
  BUS_NOT_FOUND: 0xe0000001,
  NO_FREE_SLOT: 0xe0000002,
  INVALID_TARGET: 0xe0000003,
  BUS_VERSION_MISMATCH: 0xe0000008,
  BUS_ACCESS_FAILED: 0xe0000009,
} as const;

export type ViGEmErrorKind = "bus_missing" | "no_free_slot" | "access_denied" | "version_mismatch" | "other";

export class ViGEmError extends Error {
  constructor(readonly kind: ViGEmErrorKind, message: string, readonly code?: number) {
    super(message);
    this.name = "ViGEmError";
  }
}

export function errorFromCode(code: number, step: string): ViGEmError {
  const hex = `0x${(code >>> 0).toString(16).toUpperCase()}`;
  switch (code >>> 0) {
    case VIGEM.BUS_NOT_FOUND:
      return new ViGEmError("bus_missing", "The ViGEmBus driver is not installed.", code);
    case VIGEM.NO_FREE_SLOT:
      return new ViGEmError("no_free_slot", "Windows has no free Xbox controller slot (the limit is 4). Close other virtual-controller apps.", code);
    case VIGEM.BUS_ACCESS_FAILED:
      return new ViGEmError("access_denied", "The ViGEmBus driver could not be opened. Try restarting your PC or reinstalling the driver.", code);
    case VIGEM.BUS_VERSION_MISMATCH:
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
export class ViGEmGamepadAdapter implements GamepadAdapter {
  private client: unknown = null;
  private target: unknown = null;
  private reportedProblem = false;
  stats = { updates: 0, failures: 0 };

  constructor(private readonly api: ViGEmApi, private readonly onProblem: (msg: string) => void = () => {}) {}

  get isConnected(): boolean {
    return this.target !== null;
  }

  async connect(): Promise<void> {
    if (this.target) return;
    const api = this.api;
    const client = api.alloc();
    if (!client) throw new ViGEmError("other", "Could not allocate a ViGEm client.");

    const rcConnect = api.connect(client);
    if (rcConnect !== VIGEM.OK) {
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
    if (rcAdd !== VIGEM.OK) {
      api.targetFree(target);
      api.disconnect(client);
      api.free(client);
      throw errorFromCode(rcAdd, "plugging in the virtual controller");
    }

    this.client = client;
    this.target = target;
    this.send(neutralReport()); // start from a clean, centred state
  }

  update(state: ControllerState): void {
    this.send(toXusbReport(state));
  }

  releaseAll(): void {
    this.send(neutralReport());
  }

  async disconnect(): Promise<void> {
    if (!this.target) return;
    this.send(neutralReport());
    const { client, target } = this;
    this.client = this.target = null;
    this.api.targetRemove(client, target);
    this.api.targetFree(target);
    this.api.disconnect(client);
    this.api.free(client);
  }

  private send(report: XusbReport): void {
    if (!this.client || !this.target) return;
    const rc = this.api.x360Update(this.client, this.target, report);
    this.stats.updates++;
    if (rc !== VIGEM.OK) {
      this.stats.failures++;
      if (!this.reportedProblem) {
        this.reportedProblem = true;
        this.onProblem(`Virtual controller update failed (${errorFromCode(rc, "sending input").message}). Further failures are not logged.`);
      }
    }
  }
}
