export type Role = "user" | "assistant" | "system";

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  createdAt: number;
}

export interface Task {
  id: string;
  title: string;
  projectId: string;
  messages: ChatMessage[];
  updatedAt: number;
}

export interface Project {
  id: string;
  name: string;
  path: string;
}

export interface Settings {
  endpoint: string;
  model: string;
  reasoning: "fast" | "balanced" | "deep";
  theme: "midnight" | "graphite";
}

export interface AppState {
  projects: Project[];
  tasks: Task[];
  activeProjectId: string | null;
  activeTaskId: string | null;
  settings: Settings;
}

export interface FileNode {
  name: string;
  path: string;
  kind: "file" | "directory";
  children?: FileNode[];
}

export interface ModelInfo { name: string; size: number; modified_at: string }

export interface CodezApi {
  state: { load(): Promise<AppState | null>; save(state: AppState): Promise<boolean> };
  workspace: {
    choose(): Promise<string | null>;
    list(root: string): Promise<FileNode[]>;
    read(root: string, relativePath: string): Promise<string>;
    gitSummary(root: string): Promise<{ status: string; diff: string; available: boolean; error?: string }>;
  };
  terminal: { run(cwd: string, command: string): Promise<{ stdout: string; stderr: string; exitCode: number }> };
  models: {
    list(endpoint: string): Promise<ModelInfo[]>;
    chat(request: { id: string; endpoint: string; model: string; messages: Array<{ role: Role; content: string }> }, onEvent: (event: { type: string; content?: string; message?: string }) => void): Promise<{ ok: boolean; error?: string }>;
  };
}

declare global { interface Window { codez: CodezApi } }
