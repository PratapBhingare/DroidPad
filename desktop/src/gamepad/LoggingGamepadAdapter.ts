import type { ControllerState } from "../../../shared/protocol/controller";
import { neutralState } from "../../../shared/protocol/controller";
import type { GamepadAdapter } from "./GamepadAdapter";

/** Phase 1 adapter: no driver, just remembers/prints the state so we can verify the pipeline. */
export class LoggingGamepadAdapter implements GamepadAdapter {
  lastState: ControllerState = neutralState();
  updates = 0;
  releases = 0;

  constructor(private readonly log: ((line: string) => void) | null = null) {}

  async connect(): Promise<void> {
    this.log?.("[gamepad] logging adapter ready (no virtual driver attached)");
  }

  update(state: ControllerState): void {
    this.lastState = state;
    this.updates++;
    this.log?.(`[gamepad] ${formatState(state)}`);
  }

  releaseAll(): void {
    this.lastState = neutralState();
    this.releases++;
    this.log?.("[gamepad] RELEASE ALL");
  }

  async disconnect(): Promise<void> {
    this.releaseAll();
  }
}

export function formatState(s: ControllerState): string {
  const f = (n: number) => n.toFixed(2);
  return (
    `L(${f(s.leftStick.x)},${f(s.leftStick.y)}) R(${f(s.rightStick.x)},${f(s.rightStick.y)}) ` +
    `LT=${f(s.triggers.left)} RT=${f(s.triggers.right)} [${s.buttons.join(" ") || "-"}]`
  );
}
