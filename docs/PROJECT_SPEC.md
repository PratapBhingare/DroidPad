# DroidPad --- Project Development Specification

**Document type:** Product Requirements + Technical Architecture +
Development Roadmap\
**Version:** 1.0\
**Date:** 8 December 2026\
**Target platform:** Android phone + Windows PC\
**Primary goal:** Turn an Android phone into a customizable, low-latency
game controller for PC games.

------------------------------------------------------------------------

## 1. Product vision

DroidPad will consist of:

1.  An Android application that displays a customizable virtual gamepad.
2.  A Windows companion application that accepts controller input from
    the phone.
3.  A transport layer that supports Wi-Fi and USB.
4.  A Windows virtual gamepad integration that exposes controller input
    to games as an Xbox-compatible controller where supported.

The product must work when:

-   The phone and PC are connected to the same conventional Wi-Fi
    router.
-   The PC is connected to the Android phone's personal hotspot.
-   The phone and PC are connected directly by USB.
-   The user changes between supported connection methods without
    needing a different controller implementation.

The first release should prioritize reliable input, predictable
connection behavior, and a usable controller. Advanced customization and
visual polish follow once the end-to-end input pipeline works.

## 2. Product requirements

### 2.1 Functional requirements

**Android application**

-   Display a landscape-oriented virtual controller.
-   Provide configurable left and right analog sticks.
-   Provide configurable D-pad and face buttons (A, B, X, Y).
-   Provide shoulder buttons (LB/RB or L1/R1).
-   Provide analog triggers (LT/RT or L2/R2).
-   Provide Start, Back/Select, and optional stick-click buttons.
-   Support simultaneous presses and combinations.
-   Send button-down and button-up states correctly.
-   Send normalized analog stick and trigger values.
-   Show connection state, selected transport, and PC identity.
-   Allow the user to enter a PC IP address and port manually.
-   Support PC discovery on the local network.
-   Support a custom layout editor: move, resize, show/hide, and remap
    controls.
-   Save named layouts locally.
-   Offer configurable stick sensitivity, dead zone, and inversion.
-   Reconnect safely after a temporary network interruption.
-   Stop sending active inputs and release all controls when
    disconnected or when the app loses its active controller session.

**Windows companion**

-   Run a local input server.
-   Listen on a configurable port, initially TCP port `8765`.
-   Accept authenticated or paired mobile clients.
-   Display the PC's usable local IPv4 addresses and connection status.
-   Support manual pairing and discovery.
-   Accept and validate controller-state messages.
-   Maintain a canonical internal gamepad state.
-   Release all controls when the client disconnects or times out.
-   Provide a test screen showing live button and axis values.
-   Integrate with a virtual gamepad driver through a replaceable
    adapter.
-   Offer clear diagnostics for firewall, network, driver, and pairing
    problems.

### 2.2 Non-functional requirements

-   Low and consistent input latency.
-   No unnecessary React component re-render for every analog movement
    sample.
-   No unbounded message queue when the network is slow.
-   Safe handling of malformed or out-of-range input.
-   Graceful disconnect and reconnect behavior.
-   No requirement for internet access after installation.
-   Local-network operation only for the initial release.
-   Clear user consent before pairing a new phone.
-   No administrator privileges for routine networking where possible;
    driver installation may require elevation.
-   The system must not claim gamepad support until the Windows
    virtual-device adapter is installed and verified.

## 3. Connection architecture

### 3.1 One server, multiple transports

Keep the Windows PC as the server and Android as the client for every
transport. The desktop server owns the canonical controller state and
gamepad driver integration.

``` text
Android app
    |
    +---- Wi-Fi / hotspot TCP WebSocket --------+
    |                                           |
    +---- USB via ADB reverse + WebSocket ------+--> Windows input server
                                                |
                                                v
                                      Input validation/state
                                                |
                                                v
                                       Gamepad adapter
                                                |
                                                v
                                  Windows virtual gamepad driver
                                                |
                                                v
                                             PC game
```

This avoids maintaining separate input implementations for Wi-Fi and
USB.

### 3.2 Same Android hotspot: required behavior

This scenario is explicitly supported:

1.  Enable the Android phone's personal hotspot.
2.  Connect the Windows laptop to that hotspot.
3.  Start DroidPad Desktop on Windows.
4.  The desktop server listens on `0.0.0.0:8765`, not only `localhost`.
5.  The desktop application identifies the laptop's hotspot-assigned
    IPv4 address.
6.  The Android app discovers the PC or the user enters that address.
7.  The Android app connects to `ws://<PC-HOTSPOT-IP>:8765`.
8.  The desktop validates the pairing/session and starts accepting
    controller state.

**Important networking distinction:** The phone is the hotspot access
point, but the Windows PC remains the WebSocket server. The phone app
connects to the laptop's IP address on the hotspot network. Do not
assume the phone's hotspot gateway address is the PC address.

**Discovery strategy, in order:**

-   First release: show the PC's candidate IPv4 addresses and a QR code
    containing the PC address, port, and short-lived pairing token.
-   Also provide manual IP entry.
-   Later: add UDP broadcast discovery on the local subnet.
-   Optionally add mDNS as another discovery mechanism, but do not rely
    on it as the only method.

Android hotspot implementations differ. Some device/OS combinations may
restrict client-to-host traffic or discovery broadcasts. Therefore: -
Test inbound TCP access from the hotspot client to the PC server on real
Android devices. - Do not rely on broadcast or mDNS being forwarded by
every hotspot. - If discovery fails, manual IP entry must remain
available. - If the PC cannot be reached, show actionable diagnostics:
wrong IP, Windows firewall, wrong network, server not listening, or
hotspot isolation.

Windows Firewall: provide a clear setup instruction or installer rule
allowing the app's private/local-network inbound TCP port. Do not ask
users to disable the firewall.

### 3.3 Ordinary Wi-Fi

When both devices connect to the same router/access point:

-   Windows listens on `0.0.0.0:8765`.
-   Desktop shows the PC's LAN IPv4 address.
-   Android discovers the PC or accepts manual IP entry.
-   Android connects to the desktop WebSocket endpoint.
-   If the router enables client/AP isolation, device-to-device traffic
    may be blocked. Explain this in diagnostics.

### 3.4 USB connection

Use Android Debug Bridge (ADB) reverse forwarding for the initial USB
implementation:

``` powershell
adb devices
adb reverse tcp:8765 tcp:8765
```

The Android app connects to:

``` text
ws://127.0.0.1:8765
```

ADB reverse maps the Android device's local port to the Windows host's
port. This keeps the same WebSocket server and protocol.

Requirements and caveats:

-   USB debugging must be enabled and the PC authorized on the phone.
-   ADB platform tools must be installed on Windows.
-   The phone must appear as an authorized device in `adb devices`.
-   Reapply `adb reverse` after reconnecting the cable or restarting ADB
    when necessary.
-   The desktop app should check or guide the user through the
    forwarding command.
-   USB debugging is a development/advanced connection method; explain
    the security implications and allow users to disconnect/revoke
    authorization.
-   USB tethering is not the same as ADB reverse. It can be evaluated as
    a separate network transport later.

### 3.5 Connection selection and fallback

Connection priority can be user-configurable. Suggested behavior:

1.  If USB mode is selected and ADB reverse is available, connect to
    `127.0.0.1:8765`.
2.  Otherwise use the selected Wi-Fi/hotspot PC endpoint.
3.  Never silently switch to an unknown PC.
4.  Show the active transport and target PC.
5.  If the active connection drops, release every pressed control
    immediately.
6.  Reconnect with bounded exponential backoff, then return to a clear
    disconnected state.

## 4. Low-latency engineering strategy

Low latency is an end-to-end property. Measure input-to-PC processing
time rather than assuming a transport or framework is automatically
fast.

### 4.1 Android UI and input capture

-   Use React Native Gesture Handler for robust touch capture.
-   Use Reanimated worklets/shared values for high-frequency joystick
    movement where possible.
-   Keep rapidly changing axis values out of React component state.
-   Avoid re-rendering the whole controller on every touch movement.
-   Use refs or a dedicated input-state store for current button/axis
    values.
-   Keep visual animations independent from network transmission.
-   Capture touch-down, move, and touch-up events reliably.
-   Handle Android app pause, screen lock, orientation change, and lost
    pointer events by releasing all controls.
-   Use a consistent landscape layout and safe-area handling.
-   Calibrate joystick center and apply configurable dead zones.

### 4.2 Input transmission

Initial implementation: - Use a persistent WebSocket connection over
TCP. - Send state updates at a controlled rate, initially 60 Hz. -
Consider 120 Hz only after measurement and profiling. - Send immediate
button transitions rather than waiting for the next periodic tick. -
Send a periodic full-state snapshot so the desktop can recover from
missed application-level state. - Do not enqueue unlimited stale axis
updates. Keep only the latest pending analog state. - Include a
monotonically increasing sequence number and timestamp. - Use a
heartbeat and timeout to detect dead connections. - Avoid per-frame
logging in production.

WebSocket/TCP is a good first implementation because it is easy to debug
and reliable. TCP can exhibit head-of-line blocking if packets are lost.
If measurements show this is a real bottleneck, evaluate a UDP-based
real-time input data channel while retaining a reliable channel for
pairing, discovery, configuration, and diagnostics. Do not introduce UDP
complexity before establishing a measured baseline.

### 4.3 Message efficiency

-   Start with compact JSON for development and debugging.
-   Validate all values on the desktop.
-   After profiling, consider a compact binary protocol for
    high-frequency controller states.
-   Avoid transmitting layout settings on every input frame.
-   Send only the current state needed by the PC.
-   Use normalized axis values in the range `-1.0` to `1.0`.
-   Use normalized trigger values in the range `0.0` to `1.0`.

### 4.4 Windows input processing

-   Keep network receive handling separate from gamepad output.
-   Maintain one canonical state object.
-   Process input without expensive synchronous disk or UI operations.
-   Coalesce rapid analog updates to the newest state.
-   Apply a disconnect watchdog; if no valid input arrives within a
    configurable timeout, release all controls.
-   Ensure button release is processed even if the phone app closes
    unexpectedly.
-   Do not block the receive loop while updating the desktop UI.
-   Keep driver writes on a predictable, controlled update path.

### 4.5 Performance measurement

Record: - Android touch event timestamp. - Message creation timestamp. -
Desktop message receive timestamp. - Desktop state-application
timestamp. - Optional driver update timestamp.

Report median, 95th percentile, and 99th percentile latency, plus
disconnect/reconnect behavior. Compare Wi-Fi, phone hotspot, and USB
separately. Test under realistic game load and congested Wi-Fi
conditions.

Initial engineering targets (to be validated, not guaranteed): - Stable
60 Hz input updates. - No growing message backlog. - No stuck buttons
after disconnect. - Aim for low tens-of-milliseconds
transport/processing latency on a good local connection; measure on
actual hardware before setting a product promise.

## 5. Controller model and protocol

### 5.1 Canonical controller state

Suggested initial model:

``` ts
export type Stick = {
  x: number; // -1.0 to 1.0
  y: number; // -1.0 to 1.0
};

export type Triggers = {
  left: number;  // 0.0 to 1.0
  right: number; // 0.0 to 1.0
};

export type ControllerState = {
  leftStick: Stick;
  rightStick: Stick;
  triggers: Triggers;
  buttons: string[];
};

export type ControllerMessage = {
  type: "controller_state";
  sequence: number;
  timestamp: number;
  payload: ControllerState;
};
```

Use a fixed, documented button identifier set. Suggested Xbox-style
identifiers: `A`, `B`, `X`, `Y`, `LB`, `RB`, `BACK`, `START`, `LSTICK`,
`RSTICK`, `DPAD_UP`, `DPAD_DOWN`, `DPAD_LEFT`, `DPAD_RIGHT`.

Do not mix PlayStation and Xbox naming inside the internal protocol. The
UI can show either naming scheme while mapping to the same canonical
identifiers.

### 5.2 Example message

``` json
{
  "type": "controller_state",
  "sequence": 42,
  "timestamp": 1796760000000,
  "payload": {
    "leftStick": { "x": 0.5, "y": -0.2 },
    "rightStick": { "x": 0, "y": 0 },
    "triggers": { "left": 0, "right": 1 },
    "buttons": ["A", "RB"]
  }
}
```

### 5.3 Validation and safety

-   Reject unknown message types.
-   Clamp or reject axes outside valid ranges.
-   Limit message size and rate.
-   Require a paired session token.
-   Do not trust a client-provided PC identity.
-   Use a random, short-lived pairing token; do not expose a permanent
    secret in a QR code.
-   Release all controls on invalid session, timeout, disconnect, or app
    backgrounding.
-   Avoid accepting arbitrary commands from the mobile client; the
    protocol should only describe controller state and approved
    configuration actions.

## 6. Windows virtual gamepad strategy

The Windows companion needs a virtual gamepad driver or a supported API
that makes games see a game controller. Sending keyboard events is not
equivalent and will not satisfy games that require XInput/gamepad input.

Design a replaceable interface:

``` ts
export interface GamepadAdapter {
  connect(): Promise<void>;
  update(state: ControllerState): void;
  releaseAll(): void;
  disconnect(): Promise<void>;
}
```

Implementation phases:

1.  Build a `LoggingGamepadAdapter` that prints or displays the
    normalized state.
2.  Build a test harness to verify every button and axis.
3.  Research and select a maintained Windows virtual gamepad driver/API.
4.  Verify driver licensing, maintenance status, Windows version
    support, installation requirements, and signing.
5.  Implement the selected adapter behind the interface.
6.  Test in Windows game controller properties and a known gamepad test
    application.
7.  Test with target games; game compatibility can vary.

Do not assume the archived ViGEmBus project is a supported long-term
dependency. Treat driver selection as an explicit technical decision and
verify current project status before adoption. Driver installation may
require administrator permission and a reboot.

## 7. Proposed repository structure

``` text
DroidPad/
├── mobile/
│   ├── app/
│   ├── src/
│   │   ├── components/
│   │   │   ├── sticks/
│   │   │   ├── buttons/
│   │   │   └── controller/
│   │   ├── screens/
│   │   ├── hooks/
│   │   ├── services/
│   │   │   ├── connection/
│   │   │   ├── discovery/
│   │   │   └── input/
│   │   ├── state/
│   │   ├── storage/
│   │   ├── types/
│   │   └── utils/
│   └── assets/
│
├── desktop/
│   ├── src/
│   │   ├── main/
│   │   ├── renderer/
│   │   ├── server/
│   │   ├── discovery/
│   │   ├── pairing/
│   │   ├── input/
│   │   ├── gamepad/
│   │   │   ├── GamepadAdapter.ts
│   │   │   └── LoggingGamepadAdapter.ts
│   │   ├── diagnostics/
│   │   └── config/
│   └── package.json
│
├── shared/
│   └── protocol/
│       ├── messages.ts
│       ├── controller.ts
│       └── validation.ts
│
├── docs/
│   ├── PROJECT_SPEC.md
│   ├── NETWORKING.md
│   ├── INPUT_PROTOCOL.md
│   └── TEST_PLAN.md
│
└── README.md
```

Keep shared protocol definitions usable by both mobile and desktop.
Avoid importing desktop-only Node modules into the React Native
application.

## 8. Recommended technology choices

  -----------------------------------------------------------------------
  Area                    Choice                  Reason
  ----------------------- ----------------------- -----------------------
  Android app             React Native +          Shared UI and
                          TypeScript              application logic

  App bootstrap           Expo development build  Fast setup, with native
                          / prebuild as needed    module escape hatch

  Touch gestures          React Native Gesture    Reliable gesture
                          Handler                 recognition

  High-frequency UI       Reanimated              Reduce JS-thread work
                                                  for touch animation

  Desktop shell           Electron                Windows companion UI
                                                  and packaging

  Desktop runtime         Node.js + TypeScript    Server and input
                                                  orchestration

  Initial transport       WebSocket (`ws`)        Easy local networking
                                                  and debugging

  USB bridge              ADB reverse             Reuse the same local
                                                  WebSocket protocol

  Discovery               QR + manual IP first;   Works when broadcast
                          UDP/mDNS later          discovery is restricted

  Validation              Shared TypeScript       Consistent message
                          schemas/types           contracts

  Gamepad output          Replaceable Windows     Avoid coupling to one
                          adapter                 driver
  -----------------------------------------------------------------------

Expo Go may not support every native capability needed later. Use a
development build/prebuild when native modules or custom Android
behavior are required.

## 9. Development phases and acceptance criteria

### Phase 1 --- Repository and server foundation

-   Create monorepo directories.
-   Create React Native TypeScript app.
-   Create Windows Node.js TypeScript WebSocket server.
-   Add shared protocol types.
-   Add basic logging and error handling.

**Done when:** the desktop server starts and a test WebSocket client can
connect.

### Phase 2 --- Android-to-PC networking

-   Connect mobile to a manually entered PC IP.
-   Verify same-router Wi-Fi.
-   Verify PC connected to Android hotspot.
-   Add QR pairing.
-   Add ADB reverse USB mode.
-   Add connection state and diagnostics.

**Done when:** the Android app connects using all three network
scenarios and the desktop reports the active client.

### Phase 3 --- Controller UI

-   Landscape screen.
-   Dual analog sticks.
-   D-pad.
-   ABXY buttons.
-   Bumpers and analog triggers.
-   Start/Back and stick clicks.
-   Custom layout editing and local persistence.

**Done when:** every control produces the expected normalized state and
simultaneous touches work.

### Phase 4 --- Input pipeline and latency

-   Fixed-rate state snapshots.
-   Immediate button transitions.
-   Sequence numbers and timestamps.
-   No unbounded queue.
-   Disconnect watchdog and release-all behavior.
-   Instrumentation and latency test screen.

**Done when:** no stuck controls occur during disconnects and the system
sustains its target update rate under test.

### Phase 5 --- Virtual gamepad integration

-   Choose a maintained driver/API.
-   Implement adapter.
-   Verify button, trigger, D-pad, and stick mappings.
-   Verify Windows sees the virtual controller.
-   Verify target games.

**Done when:** a gamepad test utility and selected PC games detect and
respond to the virtual controller.

### Phase 6 --- Customization and release

-   Layout profiles.
-   Sensitivity/dead-zone settings.
-   Connection preferences.
-   Error recovery.
-   Installer and user documentation.
-   Security review and regression tests.

**Done when:** a new user can install, pair, connect, configure, and
play without developer tools.

## 10. Test plan

  -----------------------------------------------------------------------
  Test                                Expected result
  ----------------------------------- -----------------------------------
  Same home Wi-Fi                     Phone connects to PC

  PC connected to phone hotspot       Phone connects to PC's
                                      hotspot-assigned IP

  Hotspot discovery blocked           Manual IP/QR path remains usable

  Windows firewall blocks port        Clear connection diagnostic

  USB + ADB reverse                   Phone connects through
                                      `127.0.0.1:8765`

  USB unplugged                       Connection drops and controls
                                      release

  Phone app backgrounded              Controls release

  Wi-Fi interrupted                   Controls release; reconnect is safe

  Two phones attempt pairing          Only authorized session controls
                                      gamepad

  Invalid axis value                  Value rejected or safely clamped

  Multiple simultaneous buttons       All states represented correctly

  Long gameplay session               No memory/message queue growth

  High CPU load                       Input remains bounded and
                                      recoverable
  -----------------------------------------------------------------------

## 11. Security and privacy

-   Keep the first release LAN-only; no cloud relay is needed.
-   Pair devices using a short-lived token and explicit user approval.
-   Do not expose the server to public networks.
-   Bind to local interfaces deliberately and show the listening
    address.
-   Validate all messages and enforce size/rate limits.
-   Release controls on session expiry.
-   Avoid storing unnecessary device identifiers.
-   Explain that ADB USB mode requires enabling USB debugging and
    authorizing the PC.
-   Never instruct users to disable Windows Firewall globally.

## 12. Risks and mitigations

  -----------------------------------------------------------------------
  Risk                                Mitigation
  ----------------------------------- -----------------------------------
  Android hotspot blocks discovery    Manual IP and QR pairing; test
                                      direct TCP reachability

  Windows firewall blocks inbound     Guided firewall rule and
  connection                          diagnostics

  TCP delay during packet loss        Measure first; consider UDP for
                                      real-time state if justified

  React Native JS thread stalls       Gesture Handler/Reanimated; keep
                                      input state out of React render
                                      loop

  Virtual driver unavailable or       Driver-independent adapter and
  unsupported                         explicit compatibility research

  Lost touch-up event causes stuck    Full-state snapshots, focus/pause
  button                              handling, watchdog, release-all

  Different games map controls        Standard canonical state and
  differently                         configurable mapping
  -----------------------------------------------------------------------

## 13. First implementation checklist

-   [ ] Create `DroidPad/` repository.
-   [ ] Create `mobile/` using Expo TypeScript template.
-   [ ] Create `desktop/` Node.js TypeScript project.
-   [ ] Create `shared/protocol/`.
-   [ ] Start WebSocket server on port `8765`, listening on `0.0.0.0`.
-   [ ] Add a desktop screen showing local IPv4 addresses.
-   [ ] Test PC server reachability from phone on the same Android
    hotspot.
-   [ ] Add manual IP connection in Android.
-   [ ] Add ADB reverse instructions and USB connection mode.
-   [ ] Send a test controller-state message.
-   [ ] Add input validation and release-all timeout.
-   [ ] Build the virtual controller UI.
-   [ ] Select and integrate the Windows virtual gamepad driver.

------------------------------------------------------------------------

## 14. Guiding engineering principles

1.  Build a working end-to-end vertical slice before polishing the UI.
2.  Keep the PC as the server and the phone as the client across
    transports.
3.  Keep transport, protocol, controller state, and driver integration
    separate.
4.  Measure latency instead of guessing.
5.  Prefer the latest controller state over a backlog of stale analog
    samples.
6.  Always release all inputs on disconnect or lost focus.
7.  Keep a driver-independent gamepad adapter.
8.  Make manual IP/QR pairing available even when discovery is
    implemented.
9.  Test the Android-hotspot topology on real hardware early.
10. Document every change to the shared protocol.

**Definition of the first meaningful milestone:** An Android phone
connected to a Windows PC---specifically including the PC using the
phone's hotspot---can send a live joystick/button state to the desktop
server, and the desktop can display that state with measured latency.
