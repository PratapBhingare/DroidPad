import type { ControllerState } from "./controller";

/* ---------- Phone -> PC ---------- */

/** First message after the socket opens. Provide exactly one of pairingToken / sessionToken. */
export type HelloMessage = {
  type: "hello";
  version: number;
  deviceName: string;
  pairingToken?: string; // short-lived, shown by the PC (QR / text)
  sessionToken?: string; // returned by the PC after a successful pairing; used for reconnects
};

export type ControllerStateMessage = {
  type: "controller_state";
  sequence: number; // strictly increasing per session
  timestamp: number; // phone clock, ms since epoch (used for latency stats later)
  payload: ControllerState;
};

export type PingMessage = {
  type: "ping";
  timestamp: number;
};

export type ClientMessage = HelloMessage | ControllerStateMessage | PingMessage;

/* ---------- PC -> Phone ---------- */

export type WelcomeMessage = {
  type: "welcome";
  version: number;
  serverName: string;
  sessionToken: string;
};

export type PongMessage = {
  type: "pong";
  timestamp: number; // echoed from ping
  serverTime: number;
};

export type ErrorCode =
  | "bad_message"
  | "unsupported_version"
  | "auth_failed"
  | "busy"
  | "rate_limited"
  | "not_authenticated";

export type ErrorMessage = {
  type: "error";
  code: ErrorCode;
  message: string;
};

export type ServerMessage = WelcomeMessage | PongMessage | ErrorMessage;
