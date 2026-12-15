import fs from "node:fs";
import path from "node:path";

export type SimulationKind =
  | "physics_projectile"
  | "monte_carlo_risk"
  | "queue_load"
  | "growth_decay"
  | "synthetic_dataset";

export interface SimulationResultRecord {
  id: string;
  kind: SimulationKind;
  title: string;
  simulated: true;
  labelTag: "[SIMULATED]";
  parameters: Record<string, number | string>;
  metrics: Record<string, number | string>;
  series: Array<{ x: number; y: number; label?: string }>;
  methodologyNote: string;
  createdAt: number;
}

const DATA_DIR = path.resolve(process.cwd(), ".aether-data");
const SIM_FILE = path.join(DATA_DIR, "simulations.json");

let simHistory: SimulationResultRecord[] = (() => {
  try {
    if (fs.existsSync(SIM_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SIM_FILE, "utf8"));
      return Array.isArray(parsed) ? parsed : [];
    }
  } catch {
    // ignore
  }
  return [];
})();

function saveSims(): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(SIM_FILE, JSON.stringify(simHistory.slice(0, 60), null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
  } catch {
    // non-fatal
  }
}

export function listSimulationHistory(): SimulationResultRecord[] {
  return [...simHistory];
}

// Seeded PRNG (Mulberry32) so simulations are deterministically reproducible when seed is supplied
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function runSimulationScenario(params: {
  kind: SimulationKind;
  title?: string;
  inputs?: Record<string, number>;
}): SimulationResultRecord {
  const inputs = params.inputs ?? {};
  const seed = Number.isFinite(inputs.seed) ? Math.round(inputs.seed) : 42;
  const rng = createRng(seed);
  const now = Date.now();
  let result: SimulationResultRecord;

  if (params.kind === "physics_projectile") {
    const v0 = Math.max(1, Math.min(500, inputs.velocity ?? 45));
    const angleDeg = Math.max(1, Math.min(89, inputs.angleDeg ?? 45));
    const g = Math.max(0.5, Math.min(30, inputs.gravity ?? 9.81));
    const rad = (angleDeg * Math.PI) / 180;
    const vx = v0 * Math.cos(rad);
    const vy = v0 * Math.sin(rad);
    const flightTime = (2 * vy) / g;
    const maxHeight = (vy * vy) / (2 * g);
    const range = vx * flightTime;
    const series = Array.from({ length: 16 }, (_, i) => {
      const t = (flightTime * i) / 15;
      return {
        x: Number((vx * t).toFixed(2)),
        y: Number(Math.max(0, vy * t - 0.5 * g * t * t).toFixed(2)),
      };
    });
    result = {
      id: `sim-${now}-${Math.random().toString(36).slice(2, 5)}`,
      kind: params.kind,
      title: params.title?.trim() || "Ballistic Trajectory Model",
      simulated: true,
      labelTag: "[SIMULATED]",
      parameters: { velocityMps: v0, angleDeg, gravityMps2: g },
      metrics: {
        rangeMeters: Number(range.toFixed(2)),
        maxHeightMeters: Number(maxHeight.toFixed(2)),
        flightTimeSec: Number(flightTime.toFixed(2)),
      },
      series,
      methodologyNote: "Idealized vacuum projectile kinematics (no aerodynamic drag).",
      createdAt: now,
    };
  } else if (params.kind === "monte_carlo_risk") {
    const trials = Math.min(2000, Math.max(100, Math.round(inputs.trials ?? 500)));
    const initial = Math.max(1, inputs.initialCapital ?? 10000);
    const annualDrift = inputs.driftPct ?? 8;
    const annualVol = Math.max(0.1, inputs.volatilityPct ?? 18);
    const finals: number[] = [];
    for (let t = 0; t < trials; t += 1) {
      let val = initial;
      for (let m = 0; m < 12; m += 1) {
        const u1 = Math.max(1e-7, rng());
        const u2 = rng();
        const z = Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
        const monthlyRet = (annualDrift / 100) / 12 + ((annualVol / 100) / Math.sqrt(12)) * z;
        val = Math.max(0, val * (1 + monthlyRet));
      }
      finals.push(val);
    }
    finals.sort((a, b) => a - b);
    const p10 = finals[Math.floor(trials * 0.1)];
    const p50 = finals[Math.floor(trials * 0.5)];
    const p90 = finals[Math.floor(trials * 0.9)];
    const series = [10, 20, 30, 40, 50, 60, 70, 80, 90].map((pct) => ({
      x: pct,
      y: Number(finals[Math.min(trials - 1, Math.floor((trials * pct) / 100))].toFixed(2)),
      label: `P${pct}`,
    }));
    result = {
      id: `sim-${now}-${Math.random().toString(36).slice(2, 5)}`,
      kind: params.kind,
      title: params.title?.trim() || "Monte Carlo 12-Month Projection",
      simulated: true,
      labelTag: "[SIMULATED]",
      parameters: { trials, initialCapital: initial, annualDriftPct: annualDrift, annualVolatilityPct: annualVol, seed },
      metrics: {
        p10Outcome: Number(p10.toFixed(2)),
        medianOutcome: Number(p50.toFixed(2)),
        p90Outcome: Number(p90.toFixed(2)),
      },
      series,
      methodologyNote: "Reproducible seeded Box-Muller Geometric Brownian Motion simulation (not financial advice).",
      createdAt: now,
    };
  } else if (params.kind === "queue_load") {
    const arrivalRate = Math.max(0.5, inputs.arrivalPerSec ?? 12);
    const serviceRate = Math.max(0.6, inputs.servicePerSec ?? 15);
    const util = arrivalRate / serviceRate;
    const stable = util < 1;
    const avgQueueLen = stable ? (util * util) / (1 - util) : 999;
    const avgWaitMs = stable ? (avgQueueLen / arrivalRate) * 1000 : 99999;
    const series = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95].map((rho) => ({
      x: Math.round(rho * 100),
      y: Number((((rho * rho) / (1 - rho)) / serviceRate * 1000).toFixed(1)),
      label: `${Math.round(rho * 100)}% load`,
    }));
    result = {
      id: `sim-${now}-${Math.random().toString(36).slice(2, 5)}`,
      kind: params.kind,
      title: params.title?.trim() || "M/M/1 Server Queue Load Model",
      simulated: true,
      labelTag: "[SIMULATED]",
      parameters: { arrivalPerSec: arrivalRate, servicePerSec: serviceRate },
      metrics: {
        utilizationPct: Number((util * 100).toFixed(1)),
        stable: stable ? "Stable (<100%)" : "Saturated (>=100%)",
        avgWaitMs: Number(avgWaitMs.toFixed(1)),
      },
      series,
      methodologyNote: "Analytical M/M/1 queueing theory approximation.",
      createdAt: now,
    };
  } else if (params.kind === "synthetic_dataset") {
    const rows = Math.min(200, Math.max(10, Math.round(inputs.rows ?? 25)));
    const series = Array.from({ length: rows }, (_, i) => {
      const noise = (rng() - 0.5) * 8;
      return { x: i + 1, y: Number((20 + i * 1.4 + noise).toFixed(2)), label: `row_${i + 1}` };
    });
    const mean = series.reduce((a, b) => a + b.y, 0) / series.length;
    result = {
      id: `sim-${now}-${Math.random().toString(36).slice(2, 5)}`,
      kind: params.kind,
      title: params.title?.trim() || "Synthetic Linear Telemetry Dataset",
      simulated: true,
      labelTag: "[SIMULATED]",
      parameters: { rows, seed },
      metrics: {
        generatedRows: rows,
        sampleMean: Number(mean.toFixed(2)),
        sampleMin: Math.min(...series.map((s) => s.y)),
        sampleMax: Math.max(...series.map((s) => s.y)),
      },
      series,
      methodologyNote: "Deterministic seeded synthetic regression dataset for offline testing.",
      createdAt: now,
    };
  } else {
    // growth_decay
    const initial = Math.max(1, inputs.initial ?? 100);
    const ratePct = inputs.ratePct ?? 12;
    const periods = Math.min(36, Math.max(3, Math.round(inputs.periods ?? 12)));
    const series = Array.from({ length: periods + 1 }, (_, t) => ({
      x: t,
      y: Number((initial * Math.pow(1 + ratePct / 100, t)).toFixed(2)),
    }));
    result = {
      id: `sim-${now}-${Math.random().toString(36).slice(2, 5)}`,
      kind: "growth_decay",
      title: params.title?.trim() || "Exponential Growth / Decay Model",
      simulated: true,
      labelTag: "[SIMULATED]",
      parameters: { initial, ratePct, periods },
      metrics: {
        finalValue: series[series.length - 1].y,
        totalMultiplier: Number((series[series.length - 1].y / initial).toFixed(2)),
      },
      series,
      methodologyNote: "Compound discrete-period exponential curve.",
      createdAt: now,
    };
  }

  simHistory.unshift(result);
  if (simHistory.length > 60) simHistory.length = 60;
  saveSims();
  return result;
}
