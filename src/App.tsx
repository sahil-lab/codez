import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity, Bot, Boxes, BrainCircuit, CheckCircle2, ChevronDown, ChevronRight,
  CircleDot, Code2, Command, File, FileCode2, Folder, FolderGit2, GitBranch,
  HardDrive, LayoutDashboard, LoaderCircle, MessageSquarePlus, PanelRightClose,
  Play, Plus, Search, Send, Settings as SettingsIcon, ShieldCheck, Sparkles,
  SquareTerminal, X, Zap,
} from "lucide-react";
import type { AppState, ChatMessage, FileNode, ModelInfo, Project, Settings, Task } from "./types";

const uid = () => crypto.randomUUID();
const baseState: AppState = {
  projects: [],
  tasks: [],
  activeProjectId: null,
  activeTaskId: null,
  settings: { endpoint: "http://127.0.0.1:11434", model: "qwen2.5-coder:7b", reasoning: "balanced", theme: "midnight" },
};

function shortPath(value: string) {
  const parts = value.replaceAll("\\", "/").split("/");
  return parts.slice(-3).join("/");
}

function FileTree({ nodes, active, onOpen, level = 0 }: { nodes: FileNode[]; active: string | null; onOpen(path: string): void; level?: number }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  return <div className="file-tree">
    {nodes.map((node) => {
      const open = expanded[node.path] ?? level === 0;
      return <div key={node.path}>
        <button
          className={`tree-row ${active === node.path ? "active" : ""}`}
          style={{ paddingLeft: 10 + level * 14 }}
          onClick={() => node.kind === "directory" ? setExpanded((value) => ({ ...value, [node.path]: !open })) : onOpen(node.path)}
        >
          {node.kind === "directory" ? <>{open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}<Folder size={14} /></> : <><span className="tree-spacer" /><File size={14} /></>}
          <span>{node.name}</span>
        </button>
        {node.kind === "directory" && open && node.children && <FileTree nodes={node.children} active={active} onOpen={onOpen} level={level + 1} />}
      </div>;
    })}
  </div>;
}

function SettingsDialog({ value, onSave, onClose }: { value: Settings; onSave(settings: Settings): void; onClose(): void }) {
  const [draft, setDraft] = useState(value);
  const [models, setModels] = useState<ModelInfo[]>([]);
  const [status, setStatus] = useState("Not checked");
  const check = async () => {
    setStatus("Connecting…");
    try {
      const found = await window.codez.models.list(draft.endpoint);
      setModels(found);
      setStatus(`${found.length} local model${found.length === 1 ? "" : "s"} found`);
      if (found.length && !found.some((model) => model.name === draft.model)) setDraft((current) => ({ ...current, model: found[0].name }));
    } catch { setStatus("Ollama is not reachable"); }
  };
  return <div className="modal-backdrop" onMouseDown={onClose}>
    <section className="modal" onMouseDown={(event) => event.stopPropagation()}>
      <header><div><span className="eyebrow">Local intelligence</span><h2>Model settings</h2></div><button className="icon-button" onClick={onClose}><X size={18} /></button></header>
      <label>Ollama endpoint<input value={draft.endpoint} onChange={(event) => setDraft({ ...draft, endpoint: event.target.value })} /></label>
      <label>Model
        <input list="model-list" value={draft.model} onChange={(event) => setDraft({ ...draft, model: event.target.value })} />
        <datalist id="model-list">{models.map((model) => <option key={model.name} value={model.name} />)}</datalist>
      </label>
      <label>Reasoning profile<select value={draft.reasoning} onChange={(event) => setDraft({ ...draft, reasoning: event.target.value as Settings["reasoning"] })}><option value="fast">Fast</option><option value="balanced">Balanced</option><option value="deep">Deep</option></select></label>
      <div className="connection-row"><button className="secondary" onClick={check}>Test local server</button><span>{status}</span></div>
      <div className="privacy-note"><ShieldCheck size={18} /><div><strong>Local-only by design</strong><p>Codez sends prompts only to the endpoint above. No cloud fallback is implemented.</p></div></div>
      <footer><button className="secondary" onClick={onClose}>Cancel</button><button className="primary" onClick={() => onSave(draft)}>Save settings</button></footer>
    </section>
  </div>;
}

export function App() {
  const [state, setState] = useState<AppState>(baseState);
  const [loaded, setLoaded] = useState(false);
  const [files, setFiles] = useState<FileNode[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [fileContent, setFileContent] = useState("");
  const [git, setGit] = useState({ status: "", diff: "", available: false });
  const [prompt, setPrompt] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [terminalOpen, setTerminalOpen] = useState(false);
  const [command, setCommand] = useState("git status --short");
  const [terminalOutput, setTerminalOutput] = useState("Codez terminal ready. Commands run in the active project.\n");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [ollamaReady, setOllamaReady] = useState(false);
  const [activeView, setActiveView] = useState<"chat" | "changes" | "file">("chat");
  const bottomRef = useRef<HTMLDivElement>(null);

  const project = state.projects.find((item) => item.id === state.activeProjectId) ?? null;
  const task = state.tasks.find((item) => item.id === state.activeTaskId) ?? null;
  const projectTasks = state.tasks.filter((item) => item.projectId === project?.id).sort((a, b) => b.updatedAt - a.updatedAt);

  useEffect(() => { window.codez.state.load().then((saved) => { if (saved) setState(saved); setLoaded(true); }); }, []);
  useEffect(() => { if (loaded) window.codez.state.save(state); }, [state, loaded]);
  useEffect(() => {
    let active = true;
    const check = () => window.codez.models.list(state.settings.endpoint)
      .then((models) => { if (active) setOllamaReady(models.some((model) => model.name === state.settings.model)); })
      .catch(() => { if (active) setOllamaReady(false); });
    check();
    const timer = window.setInterval(check, 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [state.settings.endpoint, state.settings.model]);
  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [task?.messages, streaming]);
  useEffect(() => {
    setSelectedFile(null); setFileContent("");
    if (!project) { setFiles([]); return; }
    window.codez.workspace.list(project.path).then(setFiles).catch(() => setFiles([]));
    window.codez.workspace.gitSummary(project.path).then(setGit).catch(() => setGit({ status: "", diff: "", available: false }));
  }, [project?.id]);

  const updateTask = (taskId: string, updater: (task: Task) => Task) => setState((current) => ({ ...current, tasks: current.tasks.map((item) => item.id === taskId ? updater(item) : item) }));

  const addProject = async () => {
    const path = await window.codez.workspace.choose();
    if (!path) return;
    const existing = state.projects.find((item) => item.path.toLowerCase() === path.toLowerCase());
    const nextProject: Project = existing ?? { id: uid(), name: path.split(/[\\/]/).filter(Boolean).at(-1) || "Project", path };
    const nextTask: Task = { id: uid(), projectId: nextProject.id, title: "New task", messages: [], updatedAt: Date.now() };
    setState((current) => ({ ...current, projects: existing ? current.projects : [...current.projects, nextProject], tasks: [...current.tasks, nextTask], activeProjectId: nextProject.id, activeTaskId: nextTask.id }));
  };

  const addTask = (projectId = project?.id) => {
    if (!projectId) return;
    const next: Task = { id: uid(), projectId, title: "New task", messages: [], updatedAt: Date.now() };
    setState((current) => ({ ...current, tasks: [...current.tasks, next], activeProjectId: projectId, activeTaskId: next.id }));
    setActiveView("chat");
  };

  const openFile = async (path: string) => {
    if (!project) return;
    setSelectedFile(path); setActiveView("file");
    try { setFileContent(await window.codez.workspace.read(project.path, path)); }
    catch (error) { setFileContent(`Unable to preview this file.\n${String(error)}`); }
  };

  const sendPrompt = async (event: FormEvent) => {
    event.preventDefault();
    if (!task || !project || !prompt.trim() || streaming) return;
    const content = prompt.trim();
    const userMessage: ChatMessage = { id: uid(), role: "user", content, createdAt: Date.now() };
    const assistantId = uid();
    const assistantMessage: ChatMessage = { id: assistantId, role: "assistant", content: "", createdAt: Date.now() };
    const nextTitle = task.messages.length ? task.title : content.slice(0, 52);
    const history = [...task.messages, userMessage];
    updateTask(task.id, (current) => ({ ...current, title: nextTitle, messages: [...history, assistantMessage], updatedAt: Date.now() }));
    setPrompt(""); setStreaming(true);
    const system = `You are Codez, a local-first coding agent. Work carefully in project ${project.name} at ${project.path}. Reasoning profile: ${state.settings.reasoning}. Explain proposed file or command actions explicitly because tool execution requires user control.${selectedFile ? `\nThe user selected ${selectedFile}:\n${fileContent.slice(0, 8000)}` : ""}`;
    await window.codez.models.chat({
      id: assistantId,
      endpoint: state.settings.endpoint,
      model: state.settings.model,
      messages: [{ role: "system", content: system }, ...history.map(({ role, content }) => ({ role, content }))],
    }, (message) => {
      if (message.type === "token") { setOllamaReady(true); updateTask(task.id, (current) => ({ ...current, messages: current.messages.map((item) => item.id === assistantId ? { ...item, content: item.content + (message.content || "") } : item) })); }
      if (message.type === "error") { setOllamaReady(false); updateTask(task.id, (current) => ({ ...current, messages: current.messages.map((item) => item.id === assistantId ? { ...item, content: `Local model unavailable: ${message.message}\n\nInstall Ollama, run \`ollama pull ${state.settings.model}\`, then retry.` } : item) })); }
    });
    setStreaming(false);
  };

  const runCommand = async (event: FormEvent) => {
    event.preventDefault();
    if (!project || !command.trim()) return;
    const entered = command.trim();
    setTerminalOutput((value) => `${value}\nPS ${shortPath(project.path)}> ${entered}\n`);
    setCommand("");
    const result = await window.codez.terminal.run(project.path, entered);
    setTerminalOutput((value) => `${value}${result.stdout}${result.stderr}${result.exitCode ? `\nExited with code ${result.exitCode}` : ""}\n`);
    window.codez.workspace.gitSummary(project.path).then(setGit);
  };

  const dirtyCount = useMemo(() => git.status.split("\n").filter((line) => line && !line.startsWith("##")).length, [git.status]);

  if (!loaded) return <div className="splash"><div className="brand-mark"><Code2 /></div><h1>Codez</h1><LoaderCircle className="spin" /></div>;

  return <div className={`app theme-${state.settings.theme}`}>
    <aside className="rail">
      <div className="brand-mark"><Code2 size={21} /></div>
      <button className="rail-button active" title="Workspace"><LayoutDashboard size={19} /></button>
      <button className="rail-button" title="Automations"><Zap size={19} /></button>
      <button className="rail-button" title="Extensions"><Boxes size={19} /></button>
      <div className="rail-spacer" />
      <button className="rail-button" onClick={() => setSettingsOpen(true)} title="Settings"><SettingsIcon size={19} /></button>
      <div className="avatar">CZ</div>
    </aside>

    <aside className="sidebar">
      <div className="sidebar-title"><span>CODEZ</span><button className="icon-button" onClick={addProject}><Plus size={17} /></button></div>
      <button className="new-task" onClick={() => project ? addTask() : addProject()}><MessageSquarePlus size={17} />New task<kbd>Ctrl N</kbd></button>
      <div className="search"><Search size={15} /><input placeholder="Search tasks" /></div>
      <div className="section-label">Projects</div>
      <div className="project-list">
        {state.projects.map((item) => <div key={item.id} className="project-group">
          <button className={`project-row ${item.id === project?.id ? "active" : ""}`} onClick={() => setState((current) => ({ ...current, activeProjectId: item.id, activeTaskId: current.tasks.find((task) => task.projectId === item.id)?.id ?? null }))}>
            <FolderGit2 size={16} /><span>{item.name}</span><span className="count">{state.tasks.filter((task) => task.projectId === item.id).length}</span>
          </button>
          {item.id === project?.id && <div className="task-list">{projectTasks.map((item) => <button key={item.id} className={item.id === task?.id ? "active" : ""} onClick={() => setState((current) => ({ ...current, activeTaskId: item.id }))}><span>{item.title}</span><small>{new Date(item.updatedAt).toLocaleDateString([], { month: "short", day: "numeric" })}</small></button>)}</div>}
        </div>)}
      </div>
      {!state.projects.length && <div className="empty-sidebar"><Folder size={24} /><p>No projects yet</p><button onClick={addProject}>Open a folder</button></div>}
      <div className={`local-status ${ollamaReady ? "" : "offline"}`}><span className="status-dot" /><div><strong>{ollamaReady ? "Local model ready" : "Local model offline"}</strong><small>{state.settings.model}</small></div></div>
    </aside>

    <main className="workspace">
      <header className="topbar">
        <div className="breadcrumbs"><span>{project?.name ?? "Workspace"}</span><ChevronRight size={14} /><strong>{task?.title ?? "Welcome"}</strong></div>
        <div className="top-actions"><button className="model-pill" onClick={() => setSettingsOpen(true)}><BrainCircuit size={15} />{state.settings.model}<ChevronDown size={13} /></button><button className="icon-button" onClick={() => setTerminalOpen(!terminalOpen)}><SquareTerminal size={17} /></button><button className="icon-button" onClick={() => setInspectorOpen(!inspectorOpen)}><PanelRightClose size={17} /></button></div>
      </header>

      {!project || !task ? <section className="welcome">
        <div className="ambient ambient-one" /><div className="ambient ambient-two" />
        <div className="hero-icon"><Sparkles /></div><span className="eyebrow">Private by architecture</span><h1>Your code. Your machine.<br /><em>Your intelligence.</em></h1><p>Codez is a local-first coding workspace with no cloud model dependency. Open a project and build with an Ollama model running on your hardware.</p>
        <button className="primary hero-button" onClick={addProject}><Folder size={17} />Open your first project</button>
        <div className="feature-grid"><article><HardDrive /><strong>Local context</strong><span>Files stay on your device</span></article><article><Bot /><strong>Local models</strong><span>Ollama inference only</span></article><article><ShieldCheck /><strong>Controlled tools</strong><span>Explicit command execution</span></article></div>
      </section> : <>
        <nav className="view-tabs"><button className={activeView === "chat" ? "active" : ""} onClick={() => setActiveView("chat")}>Conversation</button><button className={activeView === "changes" ? "active" : ""} onClick={() => setActiveView("changes")}>Changes <span>{dirtyCount}</span></button>{selectedFile && <button className={activeView === "file" ? "active" : ""} onClick={() => setActiveView("file")}><FileCode2 size={14} />{selectedFile.split(/[\\/]/).at(-1)}</button>}</nav>
        <div className="content-row">
          <section className="content-pane">
            {activeView === "chat" && <div className="chat-view">
              <div className="messages">
                {!task.messages.length && <div className="task-intro"><div className="hero-icon small"><Command /></div><span className="eyebrow">New local task</span><h2>What should we build?</h2><p>I can inspect the selected file and help plan changes. Commands remain under your control.</p><div className="suggestions"><button onClick={() => setPrompt("Explain the architecture of this project")}>Explain this codebase</button><button onClick={() => setPrompt("Find the highest-impact issue and propose a fix")}>Find an important issue</button><button onClick={() => setPrompt("Create a concise implementation plan for the next feature")}>Plan a feature</button></div></div>}
                {task.messages.map((message) => <article key={message.id} className={`message ${message.role}`}><div className="message-avatar">{message.role === "user" ? "You" : <Code2 size={17} />}</div><div><header>{message.role === "user" ? "You" : "Codez"}<time>{new Date(message.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></header><div className="message-body">{message.content || (streaming && message.role === "assistant" ? <span className="thinking"><CircleDot />Thinking locally…</span> : "")}</div></div></article>)}
                <div ref={bottomRef} />
              </div>
              <form className="composer" onSubmit={sendPrompt}><textarea value={prompt} onChange={(event) => setPrompt(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} placeholder={`Ask ${state.settings.model} about ${project.name}…`} /><div className="composer-footer"><div><button type="button" className="composer-chip"><Plus size={14} />Context</button>{selectedFile && <span className="context-chip"><File size={13} />{selectedFile.split(/[\\/]/).at(-1)}</span>}</div><button className="send" disabled={!prompt.trim() || streaming}>{streaming ? <LoaderCircle className="spin" /> : <Send />}</button></div></form>
            </div>}
            {activeView === "changes" && <div className="changes-view"><div className="pane-heading"><div><span className="eyebrow">Working tree</span><h2>Project changes</h2></div><button className="secondary" onClick={() => window.codez.workspace.gitSummary(project.path).then(setGit)}>Refresh</button></div>{git.available ? <><pre className="status-output">{git.status || "Working tree clean"}</pre><h3>Diff summary</h3><pre className="status-output">{git.diff || "No unstaged diff"}</pre></> : <div className="empty-state"><GitBranch /><h3>Git unavailable</h3><p>This folder is not a Git repository or Git is not installed.</p></div>}</div>}
            {activeView === "file" && <div className="file-view"><div className="file-header"><FileCode2 size={17} /><span>{selectedFile}</span><small>{fileContent.split("\n").length} lines</small></div><pre><code>{fileContent}</code></pre></div>}
          </section>
          {inspectorOpen && <aside className="inspector"><div className="inspector-header"><div><span className="eyebrow">Workspace</span><strong>{project.name}</strong></div><Activity size={17} /></div><div className="path-card"><FolderGit2 size={17} /><span>{shortPath(project.path)}</span></div><div className="inspector-section"><header><span>Files</span><small>{files.length} roots</small></header><FileTree nodes={files} active={selectedFile} onOpen={openFile} /></div><div className="inspector-section health"><header><span>Environment</span></header><div><CheckCircle2 /><span>Filesystem bridge</span><small>Ready</small></div><div><CheckCircle2 /><span>Command runner</span><small>Ready</small></div><div className={ollamaReady ? "" : "warning"}>{ollamaReady ? <CheckCircle2 /> : <CircleDot />}<span>Ollama</span><small>{ollamaReady ? "Ready" : "Check setup"}</small></div></div></aside>}
        </div>
        {terminalOpen && <section className="terminal"><header><div><SquareTerminal size={15} /><strong>PowerShell</strong><span>{shortPath(project.path)}</span></div><button className="icon-button" onClick={() => setTerminalOpen(false)}><X size={15} /></button></header><pre>{terminalOutput}</pre><form onSubmit={runCommand}><span>PS ›</span><input autoFocus value={command} onChange={(event) => setCommand(event.target.value)} placeholder="Enter a command" /><button><Play size={14} /></button></form></section>}
      </>}
    </main>
    {settingsOpen && <SettingsDialog value={state.settings} onClose={() => setSettingsOpen(false)} onSave={(settings) => { setState((current) => ({ ...current, settings })); setSettingsOpen(false); }} />}
  </div>;
}
