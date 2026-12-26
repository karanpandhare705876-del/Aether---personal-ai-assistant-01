import clipboard from "clipboardy";
import si from "systeminformation";

export interface ComputerTelemetrySnapshot {
  ok: boolean;
  collectedAt: number;
  os: {
    platform: string;
    distro: string;
    release: string;
    arch: string;
    hostname: string;
  };
  cpu: {
    manufacturer: string;
    brand: string;
    cores: number;
    physicalCores: number;
    currentLoadPct: number;
  };
  memory: {
    totalMB: number;
    usedMB: number;
    freeMB: number;
    activeMB: number;
    usedPct: number;
  };
  disks: Array<{
    fs: string;
    type: string;
    mount: string;
    sizeGB: number;
    usedGB: number;
    usePct: number;
  }>;
  battery: {
    hasBattery: boolean;
    percent: number;
    isCharging: boolean;
  };
  display: {
    displaysCount: number;
    headless: boolean;
  };
  topProcesses: Array<{
    pid: number;
    name: string;
    cpuPct: number;
    memPct: number;
  }>;
  clipboard: {
    available: boolean;
    reason?: string;
  };
}

export async function getComputerTelemetry(): Promise<ComputerTelemetrySnapshot> {
  const [osInfo, cpuInfo, loadInfo, memInfo, fsInfo, batInfo, gfxInfo, procInfo] =
    await Promise.all([
      si.osInfo(),
      si.cpu(),
      si.currentLoad(),
      si.mem(),
      si.fsSize().catch(() => []),
      si.battery().catch(() => ({ hasBattery: false, percent: 0, isCharging: false })),
      si.graphics().catch(() => ({ displays: [] as any[] })),
      si.processes().catch(() => ({ list: [] as any[] })),
    ]);

  let clipboardAvailable = false;
  let clipboardReason: string | undefined;
  try {
    await clipboard.read();
    clipboardAvailable = true;
  } catch (err) {
    clipboardAvailable = false;
    clipboardReason =
      err instanceof Error
        ? err.message.slice(0, 140)
        : "Clipboard requires an active desktop display session (X11/Wayland/Win32/macOS).";
  }

  const totalMB = Math.round(memInfo.total / (1024 * 1024));
  const usedMB = Math.round(memInfo.used / (1024 * 1024));
  const freeMB = Math.round(memInfo.available / (1024 * 1024));
  const activeMB = Math.round(memInfo.active / (1024 * 1024));

  const topProcesses = (procInfo.list || [])
    .sort((a: any, b: any) => (b.cpu || 0) - (a.cpu || 0))
    .slice(0, 8)
    .map((p: any) => ({
      pid: Number(p.pid || 0),
      name: String(p.name || "process").slice(0, 60),
      cpuPct: Math.round(Number(p.cpu || 0) * 100) / 100,
      memPct: Math.round(Number(p.mem || 0) * 100) / 100,
    }));

  const displaysCount = Array.isArray(gfxInfo.displays) ? gfxInfo.displays.length : 0;

  return {
    ok: true,
    collectedAt: Date.now(),
    os: {
      platform: osInfo.platform,
      distro: osInfo.distro,
      release: osInfo.release,
      arch: osInfo.arch,
      hostname: osInfo.hostname,
    },
    cpu: {
      manufacturer: cpuInfo.manufacturer,
      brand: cpuInfo.brand,
      cores: cpuInfo.cores,
      physicalCores: cpuInfo.physicalCores,
      currentLoadPct: Math.round(Number(loadInfo.currentLoad || 0) * 100) / 100,
    },
    memory: {
      totalMB,
      usedMB,
      freeMB,
      activeMB,
      usedPct: totalMB > 0 ? Math.round((usedMB / totalMB) * 1000) / 10 : 0,
    },
    disks: (fsInfo || []).slice(0, 5).map((d: any) => ({
      fs: String(d.fs || ""),
      type: String(d.type || ""),
      mount: String(d.mount || ""),
      sizeGB: Math.round((Number(d.size || 0) / (1024 ** 3)) * 100) / 100,
      usedGB: Math.round((Number(d.used || 0) / (1024 ** 3)) * 100) / 100,
      usePct: Math.round(Number(d.use || 0) * 10) / 10,
    })),
    battery: (() => {
      const bat = Array.isArray(batInfo) ? batInfo[0] : batInfo;
      const hasBattery = Array.isArray(batInfo)
        ? batInfo.length > 0
        : Boolean((bat as { hasBattery?: boolean } | undefined)?.hasBattery);
      return {
        hasBattery,
        percent: Number(bat?.percent || 0),
        isCharging: Boolean(bat?.isCharging),
      };
    })(),
    display: {
      displaysCount,
      headless: displaysCount === 0 && !process.env.DISPLAY && !process.env.WAYLAND_DISPLAY,
    },
    topProcesses,
    clipboard: {
      available: clipboardAvailable,
      reason: clipboardReason,
    },
  };
}

export async function readHostClipboardSafe(): Promise<{ ok: boolean; text?: string; error?: string }> {
  try {
    const text = await clipboard.read();
    return { ok: true, text: text.slice(0, 8000) };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? `Clipboard unavailable in current environment: ${err.message.slice(0, 140)}`
          : "Clipboard unavailable in headless environment.",
    };
  }
}
