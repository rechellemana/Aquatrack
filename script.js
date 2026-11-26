// Sample rates only. Change these to match your water provider.
const RATES = {
  residential: { minimum: 180, tier2: 22, tier3: 26, tier4: 31 },
  commercial:  { minimum: 400, tier2: 45, tier3: 52, tier4: 60 }
};
const STORAGE_KEY = "aquatrack-history";
const RATE_FIELDS = ["minimum", "tier2", "tier3", "tier4"];

const $ = (id) => document.getElementById(id);
const peso = (n) => "₱" + n.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

let lastResult = null;
let history = loadHistory();

/* ---------- Bill estimator ---------- */
function fillRates() {
  const type = $("customerType").value;
  RATE_FIELDS.forEach((key) => ($(key).value = RATES[type][key]));
}

// Each tier price applies only to the water that falls inside that tier.
// The minimum charge applies even if usage is below 10 m³.
function computeBill(usage, rates, envPercent, taxPercent) {
  const items = [["Minimum charge (first 10 m³)", round2(rates.minimum)]];
  const tiers = [
    { from: 10, to: 20, rate: rates.tier2, label: "11–20 m³" },
    { from: 20, to: 30, rate: rates.tier3, label: "21–30 m³" },
    { from: 30, to: Infinity, rate: rates.tier4, label: "Above 30 m³" }
  ];

  tiers.forEach((tier) => {
    const units = round2(Math.min(usage, tier.to) - tier.from);
    if (units > 0) {
      items.push([`${tier.label}: ${units} × ${peso(tier.rate)}`, round2(units * tier.rate)]);
    }
  });

  const basic = round2(items.reduce((sum, item) => sum + item[1], 0));
  const environmental = round2(basic * envPercent / 100);
  const tax = round2((basic + environmental) * taxPercent / 100);

  items.push([`Environmental fee (${envPercent}%)`, environmental]);
  items.push([`Tax (${taxPercent}%)`, tax]);

  return { items, total: round2(basic + environmental + tax) };
}

function addRow(tbody, cells) {
  const row = tbody.insertRow();
  cells.forEach((text) => (row.insertCell().textContent = text));
}

function resetResult() {
  lastResult = null;
  $("total").textContent = peso(0);
  $("consumption").textContent = "Consumption: 0 m³";
  $("level").textContent = "Waiting for input";
  $("level").className = "badge";
  $("breakdown").innerHTML = '<tr><td colspan="2">No calculation yet.</td></tr>';
  $("saveBtn").disabled = true;
  $("saveMessage").textContent = "";
}

function calculate(event) {
  event.preventDefault();
  $("error").textContent = "";
  resetResult();

  const ids = ["previous", "current", ...RATE_FIELDS, "envFee", "tax"];
  const values = {};
  for (const id of ids) {
    const raw = $(id).value.trim();
    values[id] = Number(raw);
    if (raw === "" || !Number.isFinite(values[id]) || values[id] < 0) {
      $("error").textContent = "Please enter both readings and all rates using numbers of 0 or higher.";
      return;
    }
  }

  if (!$("month").value) {
    $("error").textContent = "Please select a billing month.";
    return;
  }
  if (values.current < values.previous) {
    $("error").textContent = "Current reading cannot be lower than the previous reading.";
    return;
  }

  const usage = round2(values.current - values.previous);
  const bill = computeBill(usage, values, values.envFee, values.tax);
  lastResult = { month: $("month").value, usage, total: bill.total };

  $("total").textContent = peso(bill.total);
  $("consumption").textContent = `Consumption: ${usage} m³`;

  // Simple illustrative levels. Adjust for household size or business type.
  const level = usage <= 20 ? ["low", "Low usage"]
    : usage <= 40 ? ["moderate", "Moderate usage"]
    : ["high", "High usage"];
  $("level").className = "badge " + level[0];
  $("level").textContent = level[1];

  $("breakdown").innerHTML = "";
  bill.items.forEach(([label, amount]) => addRow($("breakdown"), [label, peso(amount)]));
  $("saveBtn").disabled = false;
}

/* ---------- History ---------- */
function loadHistory() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!Array.isArray(data)) return [];
    return data.filter((r) => r && typeof r.month === "string" &&
      Number.isFinite(r.usage) && Number.isFinite(r.total));
  } catch {
    return [];
  }
}

function storeHistory() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    return true;
  } catch {
    return false;
  }
}

function formatMonth(value) {
  const [year, month] = value.split("-").map(Number);
  return new Date(year, month - 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function renderHistory() {
  const chart = $("chart");
  const body = $("historyBody");
  chart.innerHTML = "";
  body.innerHTML = "";
  $("clearBtn").disabled = history.length === 0;

  if (history.length === 0) {
    chart.innerHTML = "<p>No saved records yet.</p>";
    return;
  }

  const max = Math.max(...history.map((r) => r.usage), 1);

  history.forEach((record) => {
    const group = document.createElement("div");
    group.className = "bar-group";

    const value = document.createElement("span");
    value.textContent = `${record.usage} m³`;

    const bar = document.createElement("div");
    bar.className = "bar";
    bar.style.height = `${(record.usage / max) * 160}px`;

    const label = document.createElement("span");
    label.textContent = formatMonth(record.month);

    group.append(value, bar, label);
    chart.appendChild(group);
    addRow(body, [formatMonth(record.month), `${record.usage} m³`, peso(record.total)]);
  });
}

function saveResult() {
  if (!lastResult) return;
  history = history.filter((r) => r.month !== lastResult.month); // one record per month
  history.push({ ...lastResult });
  history.sort((a, b) => a.month.localeCompare(b.month));
  history = history.slice(-12);

  const stored = storeHistory();
  renderHistory();
  const kept = history.some((r) => r.month === lastResult.month);
  $("saveMessage").textContent = !kept
    ? "Not saved: only the latest 12 months are kept."
    : stored ? "Saved to history." : "Added for now, but your browser blocked permanent storage.";
}

function clearHistory() {
  if (!confirm("Delete all saved records?")) return;
  history = [];
  storeHistory();
  renderHistory();
  $("saveMessage").textContent = "";
}

/* ---------- Daily usage calculator ---------- */
function dailyTotal() {
  let liters = 0;
  document.querySelectorAll(".activity").forEach((input) => {
    liters += Math.max(Number(input.value) || 0, 0) * Number(input.dataset.liters);
  });
  return liters;
}

function updateDailyUsage() {
  const liters = dailyTotal();
  $("dailyLiters").textContent = `${Math.round(liters).toLocaleString()} L`;
  $("monthlyUse").textContent = `About ${round2(liters * 30 / 1000)} m³ in 30 days`;
}

function useEstimate() {
  $("previous").value = 0;
  $("current").value = round2(dailyTotal() * 30 / 1000);
  $("error").textContent = "";
  resetResult();
  $("estimator").scrollIntoView({ behavior: "smooth" });
}

/* ---------- Start ---------- */
const now = new Date();
$("month").value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

$("customerType").addEventListener("change", fillRates);
$("billForm").addEventListener("submit", calculate);
// Hide old results as soon as any input changes.
$("billForm").addEventListener("input", resetResult);
$("saveBtn").addEventListener("click", saveResult);
$("clearBtn").addEventListener("click", clearHistory);
$("useEstimate").addEventListener("click", useEstimate);
document.querySelectorAll(".activity").forEach((el) => el.addEventListener("input", updateDailyUsage));

fillRates();
updateDailyUsage();
renderHistory();
