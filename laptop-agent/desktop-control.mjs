/**
 * Aether Laptop Agent — Cross-Platform Desktop / OS Automation Controller v3
 *
 * Uses execFile ONLY (never shell: true) and strictly allowlisted OS actions & tools:
 * - Windows: PowerShell (user32.dll mouse, SendKeys, WMI brightness, Audio/Media,
 *   clipboard, active window, window manage, monitors, screen capture, AutoHotkey)
 * - macOS: AppleScript (osascript), screencapture, pbcopy/pbpaste, pmset, system_profiler
 * - Linux: xdotool / ydotool, wmctrl, pactl / amixer, brightnessctl, playerctl,
 *   xrandr, loginctl, scrot / gnome-screenshot, wl-copy/wl-paste / xclip
 * - Optional: @nut-tree-fork/nut-js if installed locally inside laptop-agent/
 *
 * Raw arbitrary shell execution is deliberately NOT supported.
 */

import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const SCRIPTS_DIR = path.join(os.homedir(), ".aether-laptop-scripts");
const CAPTURES_DIR = path.join(os.homedir(), ".aether-laptop-artifacts");

const ALLOWED_APPS = new Map([
  ["chrome", { win32: "chrome", darwin: "Google Chrome", linux: "google-chrome" }],
  ["google chrome", { win32: "chrome", darwin: "Google Chrome", linux: "google-chrome" }],
  ["firefox", { win32: "firefox", darwin: "Firefox", linux: "firefox" }],
  ["edge", { win32: "msedge", darwin: "Microsoft Edge", linux: "microsoft-edge" }],
  ["vscode", { win32: "code", darwin: "Visual Studio Code", linux: "code" }],
  ["vs code", { win32: "code", darwin: "Visual Studio Code", linux: "code" }],
  ["notepad", { win32: "notepad.exe", darwin: "TextEdit", linux: "gedit" }],
  ["calculator", { win32: "calc.exe", darwin: "Calculator", linux: "gnome-calculator" }],
  ["terminal", { win32: "wt.exe", darwin: "Terminal", linux: "x-terminal-emulator" }],
  ["spotify", { win32: "spotify", darwin: "Spotify", linux: "spotify" }],
  ["explorer", { win32: "explorer.exe", darwin: "Finder", linux: "nautilus" }],
]);

function execFileAsync(cmd, args, options = {}, stdinText) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      cmd,
      args,
      { windowsHide: true, timeout: 12000, maxBuffer: 1024 * 1024, ...options },
      (err, stdout, stderr) => {
        if (err) reject(new Error(String(stderr || err.message || err).trim()));
        else resolve(String(stdout || "").trim());
      }
    );
    if (typeof stdinText === "string" && child.stdin) {
      child.stdin.write(stdinText);
      child.stdin.end();
    }
  });
}

async function commandExists(name) {
  const probe = process.platform === "win32" ? "where" : "which";
  try {
    await execFileAsync(probe, [name], { timeout: 3000 });
    return true;
  } catch {
    return false;
  }
}

async function tryLoadNutJs() {
  try {
    return await import("@nut-tree-fork/nut-js");
  } catch {
    return null;
  }
}

export async function detectDesktopCapabilities() {
  const platform = process.platform;
  const tools = {};

  if (platform === "win32") {
    tools.powershell = await commandExists("powershell.exe");
    tools.autohotkey = (await commandExists("AutoHotkey.exe")) || (await commandExists("autohotkey"));
    tools.clip = await commandExists("clip");
  } else if (platform === "darwin") {
    tools.osascript = await commandExists("osascript");
    tools.hammerspoon = await commandExists("hs");
    tools.screencapture = await commandExists("screencapture");
    tools.pbcopy = await commandExists("pbcopy");
    tools.pbpaste = await commandExists("pbpaste");
  } else {
    tools.xdotool = await commandExists("xdotool");
    tools.ydotool = await commandExists("ydotool");
    tools.wmctrl = await commandExists("wmctrl");
    tools.xrandr = await commandExists("xrandr");
    tools.pactl = await commandExists("pactl");
    tools.amixer = await commandExists("amixer");
    tools.brightnessctl = await commandExists("brightnessctl");
    tools.playerctl = await commandExists("playerctl");
    tools.scrot = await commandExists("scrot");
    tools.gnomeScreenshot = await commandExists("gnome-screenshot");
    tools.wlCopy = await commandExists("wl-copy");
    tools.wlPaste = await commandExists("wl-paste");
    tools.xclip = await commandExists("xclip");
    tools.loginctl = await commandExists("loginctl");
  }

  tools.adb = await commandExists("adb");
  tools.scrcpy = await commandExists("scrcpy");
  tools.nutJs = Boolean(await tryLoadNutJs());

  const supported = ["app_open", "file_manager_open", "allowlisted_script", "device_health"];
  if (tools.nutJs || tools.xdotool || tools.ydotool || tools.osascript || tools.powershell || tools.autohotkey) {
    supported.push("mouse_move", "mouse_click", "key_type", "key_shortcut");
  }
  if (tools.screencapture || tools.scrot || tools.gnomeScreenshot || tools.powershell) {
    supported.push("screen_capture");
  }
  if (tools.wmctrl || tools.xdotool || tools.osascript || tools.powershell) {
    supported.push("active_window", "app_switch", "app_close", "window_manage", "monitors");
  }
  if (tools.pactl || tools.amixer || tools.osascript || tools.powershell) {
    supported.push("system_volume");
  }
  if (tools.brightnessctl || tools.powershell) {
    supported.push("system_brightness");
  }
  if (tools.playerctl || tools.osascript || tools.powershell) {
    supported.push("system_media");
  }
  if (tools.pbcopy || tools.wlCopy || tools.xclip || tools.powershell || tools.clip) {
    supported.push("clipboard_read", "clipboard_write");
  }
  if (platform === "win32" || platform === "darwin" || tools.loginctl) {
    supported.push("system_lock", "system_sleep");
  }

  return {
    platform,
    hostname: os.hostname(),
    hasDisplay:
      platform === "win32" ||
      platform === "darwin" ||
      Boolean(process.env.DISPLAY || process.env.WAYLAND_DISPLAY),
    tools,
    supportedActions: Array.from(new Set(supported)),
    allowlistedScriptsDir: SCRIPTS_DIR,
  };
}

function resolveAllowlistedScript(scriptId) {
  const clean = String(scriptId || "").trim();
  if (!/^[a-zA-Z0-9._-]+$/.test(clean)) {
    throw new Error("Invalid scriptId. Only letters, numbers, dots, underscores, and hyphens are allowed.");
  }
  const base = path.resolve(SCRIPTS_DIR);
  const full = path.resolve(base, clean);
  if (!full.startsWith(base + path.sep) || !fs.existsSync(full)) {
    throw new Error(`Allowlisted script "${clean}" not found in ${SCRIPTS_DIR}`);
  }
  return full;
}

function toPowerShellSendKeys(shortcut) {
  return shortcut
    .split("+")
    .map((part) => {
      const p = part.trim().toLowerCase();
      if (p === "ctrl" || p === "control") return "^";
      if (p === "alt") return "%";
      if (p === "shift") return "+";
      if (p === "enter" || p === "return") return "{ENTER}";
      if (p === "tab") return "{TAB}";
      if (p === "esc" || p === "escape") return "{ESC}";
      return p;
    })
    .join("");
}

function escapeAppleScript(text) {
  return String(text || "").replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export async function getLocalDeviceHealth() {
  const totalMemMb = Math.round(os.totalmem() / (1024 * 1024));
  const freeMemMb = Math.round(os.freemem() / (1024 * 1024));
  const usedPct = Math.round(((totalMemMb - freeMemMb) / Math.max(1, totalMemMb)) * 100);
  let battery = "unavailable";

  try {
    if (process.platform === "win32") {
      const out = await execFileAsync("powershell.exe", [
        "-NoProfile",
        "-Command",
        "(Get-CimInstance Win32_Battery -ErrorAction SilentlyContinue).EstimatedChargeRemaining",
      ]);
      if (out && /^\d+$/.test(out.trim())) battery = `${out.trim()}%`;
    } else if (process.platform === "darwin") {
      const out = await execFileAsync("pmset", ["-g", "batt"]);
      const m = out.match(/(\d{1,3}%)/);
      if (m) battery = m[1];
    } else {
      const capPath = "/sys/class/power_supply/BAT0/capacity";
      if (fs.existsSync(capPath)) {
        battery = `${fs.readFileSync(capPath, "utf8").trim()}%`;
      }
    }
  } catch {
    // Desktop PCs often have no battery
  }

  return {
    platform: process.platform,
    arch: os.arch(),
    hostname: os.hostname(),
    cpus: os.cpus().length,
    memoryUsedMb: totalMemMb - freeMemMb,
    memoryTotalMb: totalMemMb,
    memoryUsedPct: usedPct,
    uptimeMin: Math.round(os.uptime() / 60),
    battery,
  };
}

export async function runDesktopAction(payload) {
  const action = String(payload.desktopAction || "").toLowerCase();
  const platform = process.platform;
  const nut = await tryLoadNutJs();

  if (action === "capabilities") {
    const caps = await detectDesktopCapabilities();
    return {
      ok: true,
      note: `Detected ${caps.supportedActions.length} supported desktop actions on ${platform} (display: ${caps.hasDisplay ? "yes" : "headless"}).`,
      screenSummary: JSON.stringify(caps).slice(0, 580),
    };
  }

  if (action === "device_health") {
    const h = await getLocalDeviceHealth();
    return {
      ok: true,
      note: `Laptop ${h.hostname}: RAM ${h.memoryUsedPct}% (${h.memoryUsedMb}/${h.memoryTotalMb} MB), CPU ${h.cpus} cores, Battery: ${h.battery}, Uptime: ${h.uptimeMin}m.`,
      screenSummary: JSON.stringify(h),
    };
  }

  if (action === "mouse_move") {
    const x = Math.round(Math.max(0, Math.min(10000, Number(payload.x ?? 0))));
    const y = Math.round(Math.max(0, Math.min(10000, Number(payload.y ?? 0))));
    if (nut) {
      await nut.mouse.setPosition(new nut.Point(x, y));
      return { ok: true, note: `Moved mouse to (${x}, ${y}) via Nut.js.` };
    }
    if (platform === "win32") {
      const ps = `Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y);' -Name Win32Mouse -Namespace Aether; [Aether.Win32Mouse]::SetCursorPos(${x},${y}) | Out-Null`;
      await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps]);
      return { ok: true, note: `Moved mouse to (${x}, ${y}) via Win32.` };
    }
    if (platform === "linux" && (await commandExists("xdotool"))) {
      await execFileAsync("xdotool", ["mousemove", String(x), String(y)]);
      return { ok: true, note: `Moved mouse to (${x}, ${y}) via xdotool.` };
    }
    throw new Error("mouse_move requires Nut.js, Windows PowerShell, or Linux xdotool.");
  }

  if (action === "mouse_click") {
    const x = typeof payload.x === "number" ? Math.round(Math.max(0, Math.min(10000, payload.x))) : null;
    const y = typeof payload.y === "number" ? Math.round(Math.max(0, Math.min(10000, payload.y))) : null;
    const button = String(payload.value || "left").toLowerCase(); // left | right | double
    if (nut) {
      if (x !== null && y !== null) await nut.mouse.setPosition(new nut.Point(x, y));
      if (button === "right") await nut.mouse.rightClick();
      else if (button === "double") await nut.mouse.doubleClick(nut.Button.LEFT);
      else await nut.mouse.leftClick();
      return { ok: true, note: `Mouse ${button} click${x !== null ? ` at (${x}, ${y})` : ""} via Nut.js.` };
    }
    if (platform === "win32") {
      const posCmd = x !== null && y !== null ? `[Aether.WMouse]::SetCursorPos(${x},${y}) | Out-Null;` : "";
      const evt =
        button === "right"
          ? "[Aether.WMouse]::mouse_event(0x0008,0,0,0,0);[Aether.WMouse]::mouse_event(0x0010,0,0,0,0)"
          : button === "double"
          ? "[Aether.WMouse]::mouse_event(0x0002,0,0,0,0);[Aether.WMouse]::mouse_event(0x0004,0,0,0,0);Start-Sleep -Milliseconds 60;[Aether.WMouse]::mouse_event(0x0002,0,0,0,0);[Aether.WMouse]::mouse_event(0x0004,0,0,0,0)"
          : "[Aether.WMouse]::mouse_event(0x0002,0,0,0,0);[Aether.WMouse]::mouse_event(0x0004,0,0,0,0)";
      const ps = `Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int X, int Y); [DllImport("user32.dll")] public static extern void mouse_event(int f, int dx, int dy, int d, int e);' -Name WMouse -Namespace Aether; ${posCmd} ${evt}`;
      await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps]);
      return { ok: true, note: `Mouse ${button} click via Win32.` };
    }
    if (platform === "linux" && (await commandExists("xdotool"))) {
      const args = [];
      if (x !== null && y !== null) args.push("mousemove", String(x), String(y));
      if (button === "right") args.push("click", "3");
      else if (button === "double") args.push("click", "--repeat", "2", "1");
      else args.push("click", "1");
      await execFileAsync("xdotool", args);
      return { ok: true, note: `Mouse ${button} click via xdotool.` };
    }
    throw new Error("mouse_click requires Nut.js, Windows PowerShell, or Linux xdotool.");
  }

  if (action === "key_type") {
    const text = String(payload.value || payload.instruction || "").slice(0, 500);
    if (!text) throw new Error("key_type requires value text.");
    if (nut) {
      await nut.keyboard.type(text);
      return { ok: true, note: `Typed ${text.length} character(s) via Nut.js.` };
    }
    if (platform === "darwin") {
      await execFileAsync("osascript", ["-e", `tell application "System Events" to keystroke "${escapeAppleScript(text)}"`]);
      return { ok: true, note: `Typed ${text.length} character(s) via AppleScript.` };
    }
    if (platform === "win32") {
      const safe = text.replace(/([+^%~(){}[\]])/g, "{$1}").replace(/'/g, "''");
      await execFileAsync("powershell.exe", [
        "-NoProfile",
        "-Command",
        `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${safe}')`,
      ]);
      return { ok: true, note: `Typed ${text.length} character(s) via SendKeys.` };
    }
    if (platform === "linux" && (await commandExists("xdotool"))) {
      await execFileAsync("xdotool", ["type", "--delay", "20", "--", text]);
      return { ok: true, note: `Typed ${text.length} character(s) via xdotool.` };
    }
    throw new Error("key_type requires Nut.js, macOS osascript, Windows PowerShell, or Linux xdotool.");
  }

  if (action === "key_shortcut") {
    const shortcut = String(payload.value || "").trim();
    if (!/^[a-zA-Z0-9+_-]{1,32}$/.test(shortcut)) {
      throw new Error("Invalid key shortcut format.");
    }
    if (platform === "win32") {
      const keys = toPowerShellSendKeys(shortcut).replace(/'/g, "''");
      await execFileAsync("powershell.exe", [
        "-NoProfile",
        "-Command",
        `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${keys}')`,
      ]);
      return { ok: true, note: `Sent shortcut ${shortcut} via SendKeys.` };
    }
    if (platform === "darwin") {
      const parts = shortcut.split("+").map((p) => p.trim().toLowerCase());
      const mainKey = parts.pop() || "";
      const mods = parts
        .map((m) => (m === "cmd" || m === "meta" || m === "command" ? "command down" : m === "ctrl" || m === "control" ? "control down" : m === "alt" || m === "option" ? "option down" : m === "shift" ? "shift down" : ""))
        .filter(Boolean);
      const usingClause = mods.length ? ` using {${mods.join(", ")}}` : "";
      await execFileAsync("osascript", ["-e", `tell application "System Events" to keystroke "${escapeAppleScript(mainKey)}"${usingClause}`]);
      return { ok: true, note: `Sent shortcut ${shortcut} via AppleScript.` };
    }
    if (platform === "linux" && (await commandExists("xdotool"))) {
      await execFileAsync("xdotool", ["key", shortcut]);
      return { ok: true, note: `Sent shortcut ${shortcut} via xdotool.` };
    }
    throw new Error("key_shortcut requires xdotool (Linux), osascript (macOS), or PowerShell (Windows).");
  }

  if (action === "screen_capture") {
    fs.mkdirSync(CAPTURES_DIR, { recursive: true });
    const outFile = path.join(CAPTURES_DIR, `desktop_${Date.now()}.png`);
    if (platform === "darwin") {
      await execFileAsync("screencapture", ["-x", outFile]);
      return { ok: true, note: `Captured screen to ${path.basename(outFile)}` };
    }
    if (platform === "linux") {
      if (await commandExists("scrot")) {
        await execFileAsync("scrot", [outFile]);
        return { ok: true, note: `Captured screen to ${path.basename(outFile)}` };
      }
      if (await commandExists("gnome-screenshot")) {
        await execFileAsync("gnome-screenshot", ["-f", outFile]);
        return { ok: true, note: `Captured screen to ${path.basename(outFile)}` };
      }
    }
    if (platform === "win32") {
      const psScript = `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $bmp=New-Object System.Drawing.Bitmap($b.Width,$b.Height); $g=[System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($b.Location,[System.Drawing.Point]::Empty,$b.Size); $bmp.Save('${outFile.replace(/'/g, "''")}')`;
      await execFileAsync("powershell.exe", ["-NoProfile", "-Command", psScript]);
      return { ok: true, note: `Captured screen to ${path.basename(outFile)}` };
    }
    throw new Error("No screen capture tool detected (scrot/gnome-screenshot, screencapture, or PowerShell).");
  }

  if (action === "active_window") {
    if (platform === "darwin") {
      const title = await execFileAsync("osascript", [
        "-e",
        'tell application "System Events" to get name of first application process whose frontmost is true',
      ]);
      return { ok: true, note: `Active app: ${title}`, screenSummary: title };
    }
    if (platform === "win32") {
      const ps = `Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, System.Text.StringBuilder s, int c);' -Name WinInfo -Namespace Aether; $sb=New-Object System.Text.StringBuilder 256; [void][Aether.WinInfo]::GetWindowText([Aether.WinInfo]::GetForegroundWindow(), $sb, 256); $sb.ToString()`;
      const title = await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps]);
      return { ok: true, note: `Active window: ${title}`, screenSummary: title };
    }
    if (platform === "linux" && (await commandExists("xdotool"))) {
      const title = await execFileAsync("xdotool", ["getactivewindow", "getwindowname"]);
      return { ok: true, note: `Active window: ${title}`, screenSummary: title };
    }
    throw new Error("active_window requires macOS osascript, Windows PowerShell, or Linux xdotool.");
  }

  if (action === "app_open") {
    const key = String(payload.appName || payload.value || "").trim().toLowerCase();
    const mapped = ALLOWED_APPS.get(key);
    if (!mapped) {
      throw new Error(`App "${key}" is not in the laptop allowlist (${Array.from(ALLOWED_APPS.keys()).join(", ")}).`);
    }
    const bin = mapped[platform];
    if (!bin) throw new Error(`App "${key}" has no mapping for ${platform}.`);
    if (platform === "darwin") {
      await execFileAsync("open", ["-a", bin]);
    } else if (platform === "win32") {
      await execFileAsync("powershell.exe", ["-NoProfile", "-Command", `Start-Process '${bin.replace(/'/g, "''")}'`]);
    } else {
      await execFileAsync(bin, []);
    }
    return { ok: true, note: `Launched ${key}.` };
  }

  if (action === "app_switch") {
    const name = String(payload.appName || payload.value || "").trim().slice(0, 60);
    if (!name || !/^[a-zA-Z0-9 ._-]+$/.test(name)) {
      throw new Error("Invalid appName for app_switch.");
    }
    if (platform === "darwin") {
      await execFileAsync("osascript", ["-e", `tell application "${escapeAppleScript(name)}" to activate`]);
      return { ok: true, note: `Switched to ${name}.` };
    }
    if (platform === "win32") {
      const ps = `$ws=New-Object -ComObject WScript.Shell; $ws.AppActivate('${name.replace(/'/g, "''")}') | Out-Null`;
      await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps]);
      return { ok: true, note: `Switched to ${name}.` };
    }
    if (platform === "linux" && (await commandExists("wmctrl"))) {
      await execFileAsync("wmctrl", ["-a", name]);
      return { ok: true, note: `Switched window to ${name}.` };
    }
    throw new Error("app_switch requires macOS osascript, Windows PowerShell, or Linux wmctrl.");
  }

  if (action === "app_close") {
    const key = String(payload.appName || payload.value || "").trim().toLowerCase();
    const mapped = ALLOWED_APPS.get(key);
    if (!mapped) {
      throw new Error(`app_close only permits allowlisted apps (${Array.from(ALLOWED_APPS.keys()).join(", ")}).`);
    }
    if (platform === "darwin") {
      await execFileAsync("osascript", ["-e", `tell application "${escapeAppleScript(mapped.darwin)}" to quit`]);
      return { ok: true, note: `Closed ${key}.` };
    }
    if (platform === "win32") {
      await execFileAsync("powershell.exe", [
        "-NoProfile",
        "-Command",
        `Get-Process -Name '${mapped.win32.replace(/\.exe$/i, "")}' -ErrorAction SilentlyContinue | ForEach-Object { $_.CloseMainWindow() | Out-Null }`,
      ]);
      return { ok: true, note: `Requested close for ${key}.` };
    }
    if (platform === "linux" && (await commandExists("wmctrl"))) {
      await execFileAsync("wmctrl", ["-c", key]);
      return { ok: true, note: `Requested close for ${key}.` };
    }
    throw new Error("app_close requires osascript (macOS), PowerShell (Windows), or wmctrl (Linux).");
  }

  if (action === "system_volume") {
    const val = String(payload.value || "up").toLowerCase();
    if (platform === "darwin") {
      if (val === "mute") await execFileAsync("osascript", ["-e", "set volume with output muted"]);
      else if (val === "unmute") await execFileAsync("osascript", ["-e", "set volume without output muted"]);
      else {
        const step = val === "down" ? "-10" : "+10";
        await execFileAsync("osascript", ["-e", `set volume output volume ((output volume of (get volume settings)) ${step})`]);
      }
      return { ok: true, note: `Adjusted macOS volume (${val}).` };
    }
    if (platform === "win32") {
      const charCode = val === "mute" || val === "unmute" ? 173 : val === "down" ? 174 : 175;
      await execFileAsync("powershell.exe", [
        "-NoProfile",
        "-Command",
        `$ws=New-Object -ComObject WScript.Shell; $ws.SendKeys([char]${charCode})`,
      ]);
      return { ok: true, note: `Adjusted Windows volume (${val}).` };
    }
    if (platform === "linux" && (await commandExists("pactl"))) {
      if (val === "mute" || val === "unmute") {
        await execFileAsync("pactl", ["set-sink-mute", "@DEFAULT_SINK@", val === "mute" ? "1" : "0"]);
      } else {
        await execFileAsync("pactl", ["set-sink-volume", "@DEFAULT_SINK@", val === "down" ? "-10%" : "+10%"]);
      }
      return { ok: true, note: `Adjusted Linux volume (${val}).` };
    }
    throw new Error("system_volume requires macOS osascript, Windows PowerShell, or Linux pactl.");
  }

  if (action === "system_brightness") {
    const raw = Number(payload.value);
    if (!Number.isFinite(raw) || raw < 5 || raw > 100) {
      throw new Error("system_brightness requires value between 5 and 100.");
    }
    const pct = Math.round(raw);
    if (platform === "win32") {
      await execFileAsync("powershell.exe", [
        "-NoProfile",
        "-Command",
        `(Get-WmiObject -Namespace root/WMI -Class WmiMonitorBrightnessMethods).WmiSetBrightness(1,${pct})`,
      ]);
      return { ok: true, note: `Set Windows brightness to ${pct}%.` };
    }
    if (platform === "linux" && (await commandExists("brightnessctl"))) {
      await execFileAsync("brightnessctl", ["set", `${pct}%`]);
      return { ok: true, note: `Set screen brightness to ${pct}%.` };
    }
    throw new Error("system_brightness requires brightnessctl on Linux or WMI-compatible display on Windows.");
  }

  if (action === "system_media") {
    const val = String(payload.value || "play_pause").toLowerCase();
    const map = { play_pause: "play-pause", next: "next", previous: "previous", prev: "previous" };
    const mapped = map[val];
    if (!mapped) throw new Error("system_media must be play_pause, next, or previous.");
    if (platform === "win32") {
      const charCode = mapped === "next" ? 176 : mapped === "previous" ? 177 : 179;
      await execFileAsync("powershell.exe", [
        "-NoProfile",
        "-Command",
        `$ws=New-Object -ComObject WScript.Shell; $ws.SendKeys([char]${charCode})`,
      ]);
      return { ok: true, note: `Media action: ${mapped} (Windows).` };
    }
    if (platform === "darwin") {
      const cmd = mapped === "next" ? "next track" : mapped === "previous" ? "previous track" : "playpause";
      await execFileAsync("osascript", ["-e", `tell application "Music" to ${cmd}`]);
      return { ok: true, note: `Media action: ${mapped} (macOS Music).` };
    }
    if (platform === "linux" && (await commandExists("playerctl"))) {
      await execFileAsync("playerctl", [mapped]);
      return { ok: true, note: `Media action: ${mapped}.` };
    }
    throw new Error("system_media requires playerctl (Linux), osascript (macOS), or PowerShell (Windows).");
  }

  if (action === "system_lock") {
    if (platform === "win32") {
      await execFileAsync("rundll32.exe", ["user32.dll,LockWorkStation"]);
      return { ok: true, note: "Locked Windows workstation." };
    }
    if (platform === "darwin") {
      await execFileAsync("pmset", ["displaysleepnow"]);
      return { ok: true, note: "Locked/slept macOS display." };
    }
    if (platform === "linux" && (await commandExists("loginctl"))) {
      await execFileAsync("loginctl", ["lock-session"]);
      return { ok: true, note: "Locked Linux session." };
    }
    throw new Error("system_lock not available on this OS configuration.");
  }

  if (action === "system_sleep") {
    if (platform === "win32") {
      await execFileAsync("powershell.exe", [
        "-NoProfile",
        "-Command",
        "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Application]::SetSuspendState('Suspend',$false,$false)",
      ]);
      return { ok: true, note: "Put Windows PC to sleep." };
    }
    if (platform === "darwin") {
      await execFileAsync("pmset", ["sleepnow"]);
      return { ok: true, note: "Put macOS to sleep." };
    }
    if (platform === "linux" && (await commandExists("systemctl"))) {
      await execFileAsync("systemctl", ["suspend"]);
      return { ok: true, note: "Suspended Linux system." };
    }
    throw new Error("system_sleep is supported on Windows, macOS (pmset), and Linux (systemctl).");
  }

  if (action === "allowlisted_script") {
    const scriptPath = resolveAllowlistedScript(payload.scriptId);
    const ext = path.extname(scriptPath).toLowerCase();
    if (ext === ".mjs" || ext === ".js") {
      const out = await execFileAsync(process.execPath, [scriptPath], { timeout: 20000 });
      return { ok: true, note: `Ran allowlisted script ${path.basename(scriptPath)}.`, screenSummary: out.slice(0, 400) };
    }
    if (ext === ".ahk" && platform === "win32") {
      await execFileAsync("AutoHotkey.exe", [scriptPath], { timeout: 20000 });
      return { ok: true, note: `Ran AutoHotkey script ${path.basename(scriptPath)}.` };
    }
    if (ext === ".py") {
      const out = await execFileAsync("python3", [scriptPath], { timeout: 20000 });
      return { ok: true, note: `Ran Python script ${path.basename(scriptPath)}.`, screenSummary: out.slice(0, 400) };
    }
    throw new Error(`Script extension "${ext}" is not permitted. Allowed: .mjs, .js, .py, .ahk (Windows).`);
  }

  if (action === "monitors") {
    if (platform === "linux" && (await commandExists("xrandr"))) {
      const out = await execFileAsync("xrandr", ["--query"]);
      const connected = out.split("\n").filter((l) => l.includes(" connected"));
      return { ok: true, note: `Detected ${connected.length} monitor(s).`, screenSummary: connected.join(" | ").slice(0, 500) };
    }
    if (platform === "darwin") {
      const out = await execFileAsync("system_profiler", ["SPDisplaysDataType", "-detailLevel", "mini"]);
      return { ok: true, note: "Collected macOS display topology.", screenSummary: out.slice(0, 500) };
    }
    if (platform === "win32") {
      const out = await execFileAsync("powershell.exe", [
        "-NoProfile",
        "-Command",
        "Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.Screen]::AllScreens | ForEach-Object { $_.DeviceName + ' ' + $_.Bounds.Width + 'x' + $_.Bounds.Height }",
      ]);
      return { ok: true, note: "Collected Windows display topology.", screenSummary: out.slice(0, 500) };
    }
    throw new Error("Multi-monitor inspection requires xrandr (Linux), system_profiler (macOS), or PowerShell (Windows).");
  }

  if (action === "window_manage") {
    const mode = String(payload.value || "maximize").toLowerCase();
    const targetTitle = String(payload.appName || "").trim().slice(0, 60);
    if (platform === "linux" && (await commandExists("wmctrl"))) {
      if (mode === "maximize" || mode === "minimize" || mode === "close") {
        const flag = mode === "maximize" ? ["-b", "add,maximized_vert,maximized_horz"] : mode === "minimize" ? ["-b", "add,hidden"] : [];
        if (mode === "close" && targetTitle) {
          await execFileAsync("wmctrl", ["-c", targetTitle]);
        } else if (flag.length) {
          await execFileAsync("wmctrl", ["-r", targetTitle || ":ACTIVE:", ...flag]);
        }
        return { ok: true, note: `Window action "${mode}" applied via wmctrl.` };
      }
    }
    if (platform === "win32") {
      const sw = mode === "minimize" ? 6 : mode === "maximize" ? 3 : 9;
      const ps = `Add-Type -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);' -Name WinSw -Namespace Aether; [void][Aether.WinSw]::ShowWindow([Aether.WinSw]::GetForegroundWindow(), ${sw})`;
      await execFileAsync("powershell.exe", ["-NoProfile", "-Command", ps]);
      return { ok: true, note: `Window action "${mode}" applied on Windows.` };
    }
    throw new Error("window_manage requires wmctrl (Linux) or PowerShell (Windows).");
  }

  if (action === "clipboard_read") {
    if (platform === "darwin") {
      const text = await execFileAsync("pbpaste", []);
      return { ok: true, note: `Read ${text.length} char(s) from clipboard.`, screenSummary: text.slice(0, 400) };
    }
    if (platform === "win32") {
      const text = await execFileAsync("powershell.exe", ["-NoProfile", "-Command", "Get-Clipboard"]);
      return { ok: true, note: `Read ${text.length} char(s) from clipboard.`, screenSummary: text.slice(0, 400) };
    }
    if (platform === "linux") {
      if (await commandExists("wl-paste")) {
        const text = await execFileAsync("wl-paste", []);
        return { ok: true, note: `Read ${text.length} char(s) from clipboard.`, screenSummary: text.slice(0, 400) };
      }
      if (await commandExists("xclip")) {
        const text = await execFileAsync("xclip", ["-o", "-selection", "clipboard"]);
        return { ok: true, note: `Read ${text.length} char(s) from clipboard.`, screenSummary: text.slice(0, 400) };
      }
    }
    throw new Error("clipboard_read requires pbpaste (macOS), PowerShell (Windows), or wl-paste/xclip (Linux).");
  }

  if (action === "clipboard_write") {
    const safeText = String(payload.value || payload.clipboardText || "").slice(0, 4000);
    if (platform === "win32") {
      await execFileAsync("clip", [], {}, safeText);
    } else if (platform === "darwin") {
      await execFileAsync("pbcopy", [], {}, safeText);
    } else if (await commandExists("wl-copy")) {
      await execFileAsync("wl-copy", [], {}, safeText);
    } else if (await commandExists("xclip")) {
      await execFileAsync("xclip", ["-selection", "clipboard"], {}, safeText);
    } else {
      throw new Error("clipboard_write requires clip (Windows), pbcopy (macOS), or wl-copy/xclip (Linux).");
    }
    return { ok: true, note: `Wrote ${safeText.length} char(s) to laptop clipboard.` };
  }

  if (action === "file_manager_open") {
    const allowedDirs = new Map([
      ["downloads", path.join(os.homedir(), "Downloads")],
      ["documents", path.join(os.homedir(), "Documents")],
      ["desktop", path.join(os.homedir(), "Desktop")],
      ["artifacts", CAPTURES_DIR],
    ]);
    const key = String(payload.value || "downloads").toLowerCase();
    const targetDir = allowedDirs.get(key);
    if (!targetDir) {
      throw new Error("file_manager_open only supports: downloads, documents, desktop, artifacts.");
    }
    fs.mkdirSync(targetDir, { recursive: true });
    if (platform === "win32") await execFileAsync("explorer.exe", [targetDir]);
    else if (platform === "darwin") await execFileAsync("open", [targetDir]);
    else await execFileAsync("xdg-open", [targetDir]);
    return { ok: true, note: `Opened ${key} folder in file manager.` };
  }

  throw new Error(`Unsupported desktop_gui action: ${action}`);
}
