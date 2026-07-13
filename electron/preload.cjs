const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("codez", {
  state: {
    load: () => ipcRenderer.invoke("state:load"),
    save: (state) => ipcRenderer.invoke("state:save", state),
  },
  workspace: {
    choose: () => ipcRenderer.invoke("workspace:choose"),
    list: (root) => ipcRenderer.invoke("workspace:list", root),
    read: (root, relativePath) => ipcRenderer.invoke("workspace:read", root, relativePath),
    gitSummary: (root) => ipcRenderer.invoke("workspace:git-summary", root),
  },
  terminal: {
    run: (cwd, command) => ipcRenderer.invoke("terminal:run", cwd, command),
  },
  models: {
    list: (endpoint) => ipcRenderer.invoke("models:list", endpoint),
    chat: (request, onEvent) => {
      const channel = `models:chat:event:${request.id}`;
      const listener = (_event, payload) => onEvent(payload);
      ipcRenderer.on(channel, listener);
      return ipcRenderer.invoke("models:chat", request).finally(() => {
        ipcRenderer.removeListener(channel, listener);
      });
    },
  },
});
