const { app, BrowserWindow, dialog, ipcMain, screen } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");

const execFileAsync = promisify(execFile);
const ignoredNames = new Set([".git", "node_modules", "target", "dist", ".next", ".cache"]);

function statePath() {
  return path.join(app.getPath("userData"), "state.json");
}

function assertRoot(root) {
  if (!root || !path.isAbsolute(root)) throw new Error("A valid absolute workspace path is required.");
  return path.resolve(root);
}

function safeChild(root, relativePath) {
  const resolvedRoot = assertRoot(root);
  const candidate = path.resolve(resolvedRoot, relativePath);
  const prefix = resolvedRoot.endsWith(path.sep) ? resolvedRoot : `${resolvedRoot}${path.sep}`;
  if (candidate !== resolvedRoot && !candidate.startsWith(prefix)) throw new Error("Path escapes the workspace.");
  return candidate;
}

async function listDirectory(root, relativePath = "", depth = 0) {
  const absolute = safeChild(root, relativePath);
  const entries = await fs.readdir(absolute, { withFileTypes: true });
  const visible = entries.filter((entry) => !ignoredNames.has(entry.name) && !entry.name.startsWith(".codez-cache"));
  visible.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name));
  return Promise.all(visible.slice(0, 180).map(async (entry) => {
    const childRelative = path.join(relativePath, entry.name);
    const node = { name: entry.name, path: childRelative, kind: entry.isDirectory() ? "directory" : "file" };
    if (entry.isDirectory() && depth < 1) node.children = await listDirectory(root, childRelative, depth + 1).catch(() => []);
    return node;
  }));
}

async function runCommand(cwd, command) {
  const root = assertRoot(cwd);
  const { stdout, stderr } = await execFileAsync(
    "powershell.exe",
    ["-NoProfile", "-NonInteractive", "-Command", command],
    { cwd: root, timeout: 120000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
  );
  return { stdout, stderr, exitCode: 0 };
}

async function createWindow() {
  const { width: workWidth, height: workHeight } = screen.getPrimaryDisplay().workAreaSize;
  const window = new BrowserWindow({
    width: Math.min(1500, workWidth),
    height: Math.min(940, workHeight),
    minWidth: 1100,
    minHeight: 720,
    backgroundColor: "#090b10",
    autoHideMenuBar: true,
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#090b10", symbolColor: "#b8bdc9", height: 44 },
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  const devUrl = process.env.CODEZ_DEV_URL;
  if (devUrl) await window.loadURL(devUrl);
  else await window.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

app.whenReady().then(() => {
  ipcMain.handle("state:load", async () => {
    try { return JSON.parse(await fs.readFile(statePath(), "utf8")); }
    catch { return null; }
  });
  ipcMain.handle("state:save", async (_event, state) => {
    await fs.mkdir(path.dirname(statePath()), { recursive: true });
    await fs.writeFile(statePath(), JSON.stringify(state, null, 2), "utf8");
    return true;
  });
  ipcMain.handle("workspace:choose", async () => {
    const result = await dialog.showOpenDialog({ properties: ["openDirectory", "createDirectory"] });
    return result.canceled ? null : result.filePaths[0];
  });
  ipcMain.handle("workspace:list", (_event, root) => listDirectory(root));
  ipcMain.handle("workspace:read", (_event, root, relativePath) => fs.readFile(safeChild(root, relativePath), "utf8"));
  ipcMain.handle("workspace:git-summary", async (_event, root) => {
    try {
      const status = await execFileAsync("git.exe", ["status", "--short", "--branch"], { cwd: assertRoot(root), windowsHide: true });
      const diff = await execFileAsync("git.exe", ["diff", "--stat"], { cwd: assertRoot(root), windowsHide: true });
      return { status: status.stdout, diff: diff.stdout, available: true };
    } catch (error) {
      return { status: "", diff: "", available: false, error: error.message };
    }
  });
  ipcMain.handle("terminal:run", async (_event, cwd, command) => {
    try { return await runCommand(cwd, command); }
    catch (error) { return { stdout: error.stdout || "", stderr: error.stderr || error.message, exitCode: error.code || 1 }; }
  });
  ipcMain.handle("models:list", async (_event, endpoint) => {
    const response = await fetch(`${endpoint.replace(/\/$/, "")}/api/tags`);
    if (!response.ok) throw new Error(`Local model server returned ${response.status}.`);
    const body = await response.json();
    return body.models || [];
  });
  ipcMain.handle("models:chat", async (event, request) => {
    const channel = `models:chat:event:${request.id}`;
    try {
      const response = await fetch(`${request.endpoint.replace(/\/$/, "")}/api/chat`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: request.model, messages: request.messages, stream: true }),
      });
      if (!response.ok || !response.body) throw new Error(`Local model server returned ${response.status}.`);
      const decoder = new TextDecoder();
      let buffered = "";
      for await (const chunk of response.body) {
        buffered += decoder.decode(chunk, { stream: true });
        const lines = buffered.split("\n");
        buffered = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const payload = JSON.parse(line);
          if (payload.message?.content) event.sender.send(channel, { type: "token", content: payload.message.content });
          if (payload.done) event.sender.send(channel, { type: "done", stats: payload });
        }
      }
      return { ok: true };
    } catch (error) {
      event.sender.send(channel, { type: "error", message: error.message });
      return { ok: false, error: error.message };
    }
  });
  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
