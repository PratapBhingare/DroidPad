import type { ControllerState } from "../../../shared/protocol/controller";

/** Replaceable boundary between the server and any Windows virtual-gamepad driver. */
export interface GamepadAdapter {
  connect(): Promise<void>;
  update(state: ControllerState): void;
  releaseAll(): void;
  disconnect(): Promise<void>;
}
