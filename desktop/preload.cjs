const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("aetherDesktop", {
  isDesktop: true,
  platform: process.platform,
  arch: process.arch,
  version: "1.0.0",
  getServerUrl: () => ipcRenderer.invoke("aether:get-server-url"),
  getDefaultServerUrl: () => ipcRenderer.invoke("aether:get-default-server-url"),
  setServerUrl: (url) => ipcRenderer.invoke("aether:set-server-url", url),
  reconnect: () => ipcRenderer.invoke("aether:reconnect"),
  notify: (title, body) => ipcRenderer.invoke("aether:notify", { title, body }),
  pickFiles: (options) => ipcRenderer.invoke("aether:pick-files", options),
  pickFolder: () => ipcRenderer.invoke("aether:pick-folder"),
  saveTextFile: (defaultName, content) =>
    ipcRenderer.invoke("aether:save-text-file", { defaultName, content }),
  openExternal: (url) => ipcRenderer.invoke("aether:open-external", url),
  minimize: () => ipcRenderer.send("aether:window-action", "minimize"),
  toggleMaximize: () => ipcRenderer.send("aether:window-action", "maximize"),
  hideToTray: () => ipcRenderer.send("aether:window-action", "hide"),
});
