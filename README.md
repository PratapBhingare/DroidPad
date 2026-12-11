# DroidPad

Turn an Android phone into a PC game controller. Spec: `docs/PROJECT_SPEC.md`.

## Status
- [x] Phase 1: shared protocol, desktop input server (headless), tests, fake-phone test client
- [ ] Phase 2: phone app connection (manual IP, QR, USB), Electron window
- [ ] Phase 3+: controller UI, latency tooling, virtual gamepad driver

## Run the desktop server (Windows, macOS or Linux)
Requires Node.js 20+ (https://nodejs.org, LTS).

```powershell
cd desktop
npm install
npm start            # add -- --verbose to print every controller update
```
It prints your PC's IP addresses and a single-use **pairing code**.

## Check that it works without a phone
In a second terminal:
```powershell
cd desktop
npm run test-client -- <PAIRING-CODE>
```
The first terminal should show the fake controller moving for 5 seconds, then reset to neutral.

## Run the automated tests
```powershell
cd desktop
npm test
```

## Layout
- `shared/protocol/` message types + validation (used by phone and PC)
- `desktop/src/server/` WebSocket server, pairing, rate limits
- `desktop/src/input/` canonical state, coalescing, disconnect watchdog
- `desktop/src/gamepad/` replaceable gamepad adapter (currently logging only)
- `desktop/src/diagnostics/` local IP discovery

## Windows firewall
The first run may show a Windows Firewall prompt. Allow **Private networks** only.
A phone hotspot network may be classified "Public": if the phone cannot connect,
that is the first thing to check (Phase 2 adds in-app diagnostics).

## Phase 2: QR pairing UI (development)
See `PHASE2_SETUP.md` for the exact Windows + Expo Go setup and phone-hotspot test. The desktop Electron UI is started with `cd desktop; npm run desktop`. The Expo source is in `mobile/App.tsx`; create an SDK-compatible Expo project in `mobile-client` and copy that file as described in the guide.
