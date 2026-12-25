const { app, BrowserWindow, Tray, Menu, globalShortcut, ipcMain, dialog, Notification, session, shell, nativeImage } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_SERVER_URL =
  process.env.AETHER_SERVER_URL ||
  "https://ais-pre-afjayg3arlapn3aq6k5ckm-1035278114997.asia-southeast1.run.app";

const CONFIG_FILE = () => path.join(app.getPath("userData"), "aether-desktop-config.json");

let mainWindow = null;
let tray = null;
let isQuitting = false;

function loadConfig() {
  try {
    const raw = fs.readFileSync(CONFIG_FILE(), "utf8");
    const parsed = JSON.parse(raw);
    return {
      serverUrl: typeof parsed.serverUrl === "string" && /^https?:\/\//i.test(parsed.serverUrl)
        ? parsed.serverUrl
        : DEFAULT_SERVER_URL,
      windowBounds: parsed.windowBounds || { width: 1280, height: 820 },
    };
  } catch {
    return {
      serverUrl: DEFAULT_SERVER_URL,
      windowBounds: { width: 1280, height: 820 },
    };
  }
}

function saveConfig(next) {
  try {
    fs.mkdirSync(path.dirname(CONFIG_FILE()), { recursive: true });
    fs.writeFileSync(CONFIG_FILE(), JSON.stringify(next, null, 2), "utf8");
  } catch {
    // Non-fatal if userData is temporarily unavailable
  }
}

function resolveAppIcon() {
  const candidates = [
    path.join(__dirname, "icon.png"),
    path.join(__dirname, "..", "public", "pwa-512x512.png"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      return nativeImage.createFromPath(p);
    }
  }
  return nativeImage.createEmpty();
}

function isSafeHttpUrl(url) {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function showWindow(routeHash = "") {
  if (!mainWindow) {
    createMainWindow();
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (routeHash) {
    const cfg = loadConfig();
    const target = `${cfg.serverUrl.replace(/\/+$/, "")}/#${routeHash}`;
    mainWindow.webContents.executeJavaScript(`window.location.hash = ${JSON.stringify("#" + routeHash)}`).catch(() => {
      mainWindow.loadURL(target).catch(() => {});
    });
  }
}

function loadServerWithFallback(targetUrl) {
  if (!mainWindow) return;
  mainWindow.loadURL(targetUrl).catch(() => {
    mainWindow.loadFile(path.join(__dirname, "offline.html")).catch(() => {});
  });
}

function createMainWindow() {
  const cfg = loadConfig();
  const icon = resolveAppIcon();

  mainWindow = new BrowserWindow({
    width: Math.max(420, cfg.windowBounds.width || 1280),
    height: Math.max(540, cfg.windowBounds.height || 820),
    x: typeof cfg.windowBounds.x === "number" ? cfg.windowBounds.x : undefined,
    y: typeof cfg.windowBounds.y === "number" ? cfg.windowBounds.y : undefined,
    minWidth: 420,
    minHeight: 540,
    backgroundColor: "#060913",
    title: "AETHER & AERIS",
    icon,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true,
    },
  });

  // Grant microphone, camera, notifications, and fullscreen only for our trusted backend origin
  session.defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const currentUrl = webContents?.getURL() || "";
    const allowedOrigin = new URL(loadConfig().serverUrl).origin;
    const isTrusted = currentUrl.startsWith(allowedOrigin) || currentUrl.startsWith("file://");
    const allowedPermissions = new Set([
      "media",
      "mediaKeySystem",
      "notifications",
      "fullscreen",
      "clipboard-read",
      "clipboard-sanitized-write",
    ]);
    callback(isTrusted && allowedPermissions.has(permission));
  });

  // Open external links in default system browser
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeHttpUrl(url) && !url.startsWith(loadConfig().serverUrl)) {
      shell.openExternal(url).catch(() => {});
      return { action: "deny" };
    }
    return { action: "allow" };
  });

  mainWindow.webContents.on("did-fail-load", (_event, _errorCode, _errorDescription, validatedURL, isMainFrame) => {
    if (isMainFrame && validatedURL && !validatedURL.startsWith("file://")) {
      mainWindow.loadFile(path.join(__dirname, "offline.html")).catch(() => {});
    }
  });

  const persistBounds = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    const cur = loadConfig();
    saveConfig({ ...cur, windowBounds: mainWindow.getBounds() });
  };
  mainWindow.on("resize", persistBounds);
  mainWindow.on("move", persistBounds);

  mainWindow.on("close", (event) => {
    if (!isQuitting && tray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  loadServerWithFallback(cfg.serverUrl);
}

function createTray() {
  const icon = resolveAppIcon();
  if (icon.isEmpty()) return;
  const trayIcon = process.platform === "darwin" ? icon.resize({ width: 18, height: 18 }) : icon.resize({ width: 20, height: 20 });
  tray = new Tray(trayIcon);
  tray.setToolTip("AETHER & AERIS — Personal AI OS");

  const menu = Menu.buildFromTemplate([
    { label: "Open AETHER Core", click: () => showWindow("dashboard") },
    { label: "Chat with AERIS", click: () => showWindow("chatbot") },
    { label: "Voice Controls", click: () => showWindow("voice") },
    { type: "separator" },
    {
      label: "Reload Backend Connection",
      click: () => loadServerWithFallback(loadConfig().serverUrl),
    },
    { type: "separator" },
    {
      label: "Quit AETHER & AERIS",
      click: () => {
        isQuitting = true;
        app.quit();
      },
    },
  ]);
  tray.setContextMenu(menu);
  tray.on("click", () => {
    if (mainWindow && mainWindow.isVisible()) {
      mainWindow.hide();
    } else {
      showWindow();
    }
  });
}

function registerIpcHandlers() {
  ipcMain.handle("aether:get-server-url", () => loadConfig().serverUrl);
  ipcMain.handle("aether:get-default-server-url", () => DEFAULT_SERVER_URL);
  ipcMain.handle("aether:set-server-url", (_event, url) => {
    if (typeof url !== "string" || !isSafeHttpUrl(url.trim())) {
      return { ok: false, error: "Please enter a valid https:// or http:// server URL." };
    }
    const clean = url.trim().replace(/\/+$/, "");
    const cur = loadConfig();
    saveConfig({ ...cur, serverUrl: clean });
    loadServerWithFallback(clean);
    return { ok: true, serverUrl: clean };
  });
  ipcMain.handle("aether:reconnect", () => {
    loadServerWithFallback(loadConfig().serverUrl);
    return { ok: true };
  });
  ipcMain.handle("aether:notify", (_event, payload) => {
    if (!Notification.isSupported()) return { ok: false };
    const title = String(payload?.title || "AETHER & AERIS").slice(0, 120);
    const body = String(payload?.body || "").slice(0, 400);
    const n = new Notification({ title, body, icon: resolveAppIcon() });
    n.on("click", () => showWindow());
    n.show();
    return { ok: true };
  });
  ipcMain.handle("aether:pick-files", async (_event, options) => {
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ["openFile", "multiSelections"],
      filters: Array.isArray(options?.filters) ? options.filters : undefined,
    });
    if (res.canceled) return [];
    return res.filePaths;
  });
  ipcMain.handle("aether:pick-folder", async () => {
    const res = await dialog.showOpenDialog(mainWindow, {
      properties: ["openDirectory"],
    });
    return res.canceled ? null : res.filePaths[0] || null;
  });
  ipcMain.handle("aether:save-text-file", async (_event, payload) => {
    const res = await dialog.showSaveDialog(mainWindow, {
      defaultPath: String(payload?.defaultName || "aether-export.txt"),
    });
    if (res.canceled || !res.filePath) return { ok: false, canceled: true };
    fs.writeFileSync(res.filePath, String(payload?.content ?? ""), "utf8");
    return { ok: true, filePath: res.filePath };
  });
  ipcMain.handle("aether:open-external", (_event, url) => {
    if (typeof url === "string" && isSafeHttpUrl(url)) {
      return shell.openExternal(url).then(() => true).catch(() => false);
    }
    return false;
  });
  ipcMain.on("aether:window-action", (_event, action) => {
    if (!mainWindow) return;
    if (action === "minimize") mainWindow.minimize();
    else if (action === "maximize") {
      if (mainWindow.isMaximized()) mainWindow.unmaximize();
      else mainWindow.maximize();
    } else if (action === "hide") mainWindow.hide();
  });
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on("second-instance", () => showWindow());
  app.whenReady().then(() => {
    registerIpcHandlers();
    createMainWindow();
    createTray();
    globalShortcut.register("CommandOrControl+Shift+A", () => {
      if (mainWindow && mainWindow.isVisible() && mainWindow.isFocused()) {
        mainWindow.hide();
      } else {
        showWindow();
      }
    });
    globalShortcut.register("CommandOrControl+Shift+Space", () => {
      showWindow("chatbot");
    });

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
      else showWindow();
    });
  });

  app.on("before-quit", () => {
    isQuitting = true;
    globalShortcut.unregisterAll();
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
