const KEY = "aether_budget_v1";
const form = document.getElementById("txForm");
const list = document.getElementById("list");
const balEl = document.getElementById("balance"), incEl = document.getElementById("income"), expEl = document.getElementById("expense");
function safeGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function safeSet(k, v) { try { localStorage.setItem(k, v); } catch {} }

let items = [];
try { items = JSON.parse(safeGet(KEY) || "[]"); } catch { items = []; }

function save() { safeSet(KEY, JSON.stringify(items)); }
function render() {
  let inc = 0, exp = 0;
  list.textContent = "";
  items.forEach((tx, i) => {
    if (tx.type === "income") inc += tx.amount; else exp += tx.amount;
    const li = document.createElement("li"); li.className = "item";
    const info = document.createElement("span");
    info.textContent = tx.label + " (" + (tx.type === "income" ? "+" : "-") + tx.amount.toFixed(2) + ")";
    const del = document.createElement("button"); del.type = "button"; del.textContent = "Remove";
    del.onclick = () => { items.splice(i, 1); save(); render(); };
    li.append(info, del); list.appendChild(li);
  });
  incEl.textContent = inc.toFixed(2); expEl.textContent = exp.toFixed(2); balEl.textContent = (inc - exp).toFixed(2);
}
form.onsubmit = (e) => {
  e.preventDefault();
  const label = document.getElementById("label").value.trim();
  const amount = Math.abs(Number(document.getElementById("amount").value));
  const type = document.getElementById("type").value;
  if (!label || !Number.isFinite(amount) || amount <= 0) return;
  items.unshift({ label, amount, type });
  form.reset(); save(); render();
};
render();
console.log("Budget Tracker ready.");
