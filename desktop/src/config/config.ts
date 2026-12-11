export type ServerConfig = {
  host: string;
  port: number;
  serverName: string;
  /** Release all controls if nothing valid arrives for this long. */
  inputTimeoutMs: number;
  /** How often the canonical state is pushed to the gamepad adapter. */
  gamepadTickMs: number;
  pairingTokenTtlMs: number;
  maxMessageBytes: number;
  maxMessagesPerSecond: number;
};

export const defaultConfig: ServerConfig = {
  host: "0.0.0.0", // all interfaces: required for Wi-Fi and hotspot clients
  port: 8765,
  serverName: "DroidPad PC",
  inputTimeoutMs: 1000,
  gamepadTickMs: 8,
  pairingTokenTtlMs: 5 * 60 * 1000,
  maxMessageBytes: 4096,
  maxMessagesPerSecond: 300,
};
