const api = window.droidpad;
const $ = (id) => document.getElementById(id);
let currentInfo = null;

function addLog(line) {
  const log = $("log");
  const time = new Date().toLocaleTimeString();
  log.textContent = `[${time}] ${line}\n` + log.textContent;
}

function showPairing(info) {
  if (!info) return;
  currentInfo = info;
  $("qr").src = info.qrDataUrl;
  $("code").textContent = info.pairingToken;
  $("endpoint").textContent = info.endpoint;
  $("expiry").textContent = `Code expires at ${new Date(info.expiresAt).toLocaleTimeString()}`;
  const select = $("address-select");
  if (select.value !== info.selectedAddress) select.value = info.selectedAddress;
}

function showGamepad(g) {
  if (!g) return;
  const card = $("driver-card");
  card.classList.toggle("ok", !!g.ready);
  card.classList.toggle("bad", !g.ready);
  $("driver-title").textContent = (g.ready ? "🎮 " : "⚠️ ") + g.title;
  $("driver-detail").textContent = g.detail;
  const fix = $("driver-fix");
  fix.replaceChildren();
  for (const step of g.fix || []) {
    const li = document.createElement("li");
    li.textContent = step;
    fix.appendChild(li);
  }
  fix.hidden = !(g.fix && g.fix.length);
}

async function loadInitial() {
  try {
    const data = await api.getInitial();
    $("server-pill").textContent = data.running ? "● Server running" : "● Server startup error";
    const select = $("address-select");
    select.innerHTML = "";
    for (const item of data.addresses || []) {
      const option = document.createElement("option");
      option.value = item.address;
      option.textContent = `${item.address} — ${item.interfaceName}`;
      select.appendChild(option);
    }
    showGamepad(data.gamepad);
    for (const line of data.startupLog || []) addLog(line);
    if (data.pairing) showPairing(data.pairing);
    else {
      $("endpoint").textContent = "No IPv4 address found. Connect the PC to Wi-Fi or your phone hotspot, then restart DroidPad.";
      $("qr").style.display = "none";
      $("code").textContent = "NO NETWORK";
    }
    addLog(data.running ? "WebSocket server started on port 8765." : "Server did not start. Check terminal output.");
  } catch (error) { addLog(`Initialization failed: ${error.message}`); }
}

$("address-select").addEventListener("change", async (event) => {
  try { showPairing(await api.getPairingInfo(event.target.value)); }
  catch (error) { addLog(error.message); }
});
$("refresh").addEventListener("click", async () => {
  if (!$("address-select").value) return addLog("No network address available.");
  try { showPairing(await api.refreshCode($("address-select").value)); addLog("Pairing code refreshed."); }
  catch (error) { addLog(`Could not refresh code: ${error.message}`); }
});
$("copy-address").addEventListener("click", async () => {
  if (!currentInfo) return;
  await navigator.clipboard.writeText(currentInfo.endpoint);
  addLog("Connection address copied.");
});

api.onConnection((data) => {
  const status = $("connection-status");
  if (data.connected) {
    status.className = "status ok";
    status.textContent = `Connected successfully: ${data.deviceName} (${data.remote})`;
    addLog(`PAIRING SUCCESS — ${data.deviceName} connected from ${data.remote}`);
  } else {
    status.className = "status";
    status.textContent = `${data.deviceName || "Phone"} disconnected. Waiting for another connection…`;
    addLog(`Disconnected: ${data.deviceName || "phone"}`);
  }
});
api.onPairing(showPairing);
api.onLog(addLog);
loadInitial();

// Triggers are analog axes (0.00-1.00), not buttons, so they are not in state.buttons.
// They are listed here as LT / RT while held so every physical control shows up in one place.
const TRIGGER_ON = 0.05;

function inputNames(state) {
  const names = [];
  if (Number(state.triggers.left) > TRIGGER_ON) names.push(`LT ${Math.round(state.triggers.left * 100)}%`);
  if (Number(state.triggers.right) > TRIGGER_ON) names.push(`RT ${Math.round(state.triggers.right * 100)}%`);
  for (const name of state.buttons) names.push(name);
  return names;
}

api.onControllerState((state) => {
  const fmt = (value) => Number(value || 0).toFixed(2);
  $("left-stick-value").textContent = `X ${fmt(state.leftStick.x)} · Y ${fmt(state.leftStick.y)}`;
  $("right-stick-value").textContent = `X ${fmt(state.rightStick.x)} · Y ${fmt(state.rightStick.y)}`;
  $("left-trigger-value").textContent = fmt(state.triggers.left);
  $("right-trigger-value").textContent = fmt(state.triggers.right);
  $("left-trigger-value").parentElement.classList.toggle("on", Number(state.triggers.left) > TRIGGER_ON);
  $("right-trigger-value").parentElement.classList.toggle("on", Number(state.triggers.right) > TRIGGER_ON);

  const list = $("active-buttons");
  list.replaceChildren();
  const names = inputNames(state);
  if (!names.length) {
    const empty = document.createElement("span");
    empty.className = "empty-chip";
    empty.textContent = "Nothing pressed";
    list.appendChild(empty);
    return;
  }
  for (const name of names) {
    const chip = document.createElement("span");
    chip.className = "button-chip";
    chip.textContent = name;
    list.appendChild(chip);
  }
});
