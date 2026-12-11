/**
 * Verifies the virtual controller WITHOUT a phone.
 *   npm run gamepad-test
 * While it runs, open Windows "Set up USB game controllers" (Win+R, type joy.cpl) -> Properties,
 * or any browser gamepad tester, and watch the buttons, sticks and triggers move.
 */
import { createGamepadAdapter } from "../src/gamepad/createAdapter";
import { ButtonId, neutralState } from "../../shared/protocol/controller";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const { adapter, status } = await createGamepadAdapter({ log: (l) => console.log(`[gamepad] ${l}`) });
  console.log(`\n${status.ready ? "OK" : "NOT READY"}: ${status.title}\n  ${status.detail}`);
  if (!status.ready) {
    for (const [i, step] of status.fix.entries()) console.log(`  ${i + 1}. ${step}`);
    process.exit(1);
  }
  await adapter.connect();
  console.log("\nVirtual Xbox 360 controller is plugged in. Open joy.cpl now. Starting in 4 seconds...\n");
  await sleep(4000);

  const step = async (label: string, mutate: (s: ReturnType<typeof neutralState>) => void, ms = 700) => {
    const s = neutralState();
    mutate(s);
    console.log(`  ${label}`);
    adapter.update(s);
    await sleep(ms);
    adapter.releaseAll();
    await sleep(150);
  };

  for (const b of ["A", "B", "X", "Y"] as ButtonId[]) await step(`button ${b}`, (s) => (s.buttons = [b]));
  for (const b of ["LB", "RB", "BACK", "START", "LSTICK", "RSTICK"] as ButtonId[]) await step(`button ${b}`, (s) => (s.buttons = [b]));
  for (const b of ["DPAD_UP", "DPAD_RIGHT", "DPAD_DOWN", "DPAD_LEFT"] as ButtonId[]) await step(b, (s) => (s.buttons = [b]));
  await step("left trigger full", (s) => (s.triggers.left = 1));
  await step("right trigger half", (s) => (s.triggers.right = 0.5));
  await step("right trigger full", (s) => (s.triggers.right = 1));

  console.log("  left stick circle");
  for (let i = 0; i <= 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const s = neutralState();
    s.leftStick = { x: Math.cos(a), y: Math.sin(a) };
    s.rightStick = { x: Math.cos(a) * 0.5, y: -Math.sin(a) * 0.5 };
    adapter.update(s);
    await sleep(40);
  }
  adapter.releaseAll();
  await sleep(300);
  console.log("\nDone. Unplugging the virtual controller.");
  await adapter.disconnect();
}

main().catch((e) => { console.error(e); process.exit(1); });
