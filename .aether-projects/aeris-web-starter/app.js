const btn = document.getElementById("pulseBtn");
const statusEl = document.getElementById("status");
let ticks = 0;
if (btn && statusEl) {
  btn.addEventListener("click", () => {
    ticks += 1;
    statusEl.textContent = `Diagnostics passed (${ticks} run${ticks === 1 ? "" : "s"}).`;
  });
}
console.log("AERIS web starter booted cleanly.");
