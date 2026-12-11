import { ControllerState, neutralState } from "../../../shared/protocol/controller";
import type { GamepadAdapter } from "../gamepad/GamepadAdapter";

/**
 * Owns the one canonical controller state.
 * - Network code calls apply(); it only stores the newest state (older unsent samples are overwritten,
 *   so the backlog can never grow).
 * - A fixed-rate tick pushes the state to the gamepad adapter only when it changed.
 * - releaseAll() is immediate and also used by the watchdog.
 */
export class InputStateManager {
  private state: ControllerState = neutralState();
  private dirty = false;
  private lastSequence = -1;
  private tickTimer: NodeJS.Timeout | null = null;
  private watchdogTimer: NodeJS.Timeout | null = null;
  private lastInputAt = 0;

  stats = { applied: 0, stale: 0, watchdogReleases: 0 };

  constructor(
    private readonly adapter: GamepadAdapter,
    private readonly opts: { tickMs: number; inputTimeoutMs: number; onWatchdogRelease?: () => void },
  ) {}

  start(): void {
    this.tickTimer = setInterval(() => this.flush(), this.opts.tickMs);
    this.watchdogTimer = setInterval(() => this.checkWatchdog(), Math.max(50, this.opts.inputTimeoutMs / 4));
  }

  stop(): void {
    if (this.tickTimer) clearInterval(this.tickTimer);
    if (this.watchdogTimer) clearInterval(this.watchdogTimer);
    this.tickTimer = this.watchdogTimer = null;
    this.releaseAll();
  }

  /** Call at the start of every new controller session so sequence numbers may restart. */
  newSession(): void {
    this.lastSequence = -1;
    this.lastInputAt = Date.now();
  }

  /** Any valid message from the phone (including ping) proves the link is alive. */
  touch(): void {
    this.lastInputAt = Date.now();
  }

  apply(sequence: number, next: ControllerState): boolean {
    this.touch();
    if (sequence <= this.lastSequence) {
      this.stats.stale++;
      return false;
    }
    this.lastSequence = sequence;
    this.state = next;
    this.dirty = true;
    this.stats.applied++;
    return true;
  }

  releaseAll(): void {
    this.state = neutralState();
    this.dirty = false;
    this.adapter.releaseAll();
  }

  current(): ControllerState {
    return this.state;
  }

  private flush(): void {
    if (!this.dirty) return;
    this.dirty = false;
    this.adapter.update(this.state);
  }

  private checkWatchdog(): void {
    if (this.lastInputAt === 0) return;
    if (Date.now() - this.lastInputAt < this.opts.inputTimeoutMs) return;
    const active = this.state.buttons.length || this.hasAxisActivity(this.state);
    this.lastInputAt = 0; // fire once until the next input arrives
    if (active) {
      this.stats.watchdogReleases++;
      this.releaseAll();
      this.opts.onWatchdogRelease?.();
    }
  }

  private hasAxisActivity(s: ControllerState): boolean {
    return (
      s.leftStick.x !== 0 || s.leftStick.y !== 0 || s.rightStick.x !== 0 || s.rightStick.y !== 0 ||
      s.triggers.left !== 0 || s.triggers.right !== 0
    );
  }
}
