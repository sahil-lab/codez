# Codez

Codez is a clean-room, local-first desktop coding workspace. It uses Electron and React for the desktop interface and connects only to an Ollama server selected by the user. There is no cloud-model fallback.

## Current foundation

- Multiple local projects and persisted task threads
- Streaming chat with Ollama `/api/chat`
- Workspace file tree and safe text-file previews
- Git status and diff summaries
- Explicit PowerShell command runner with captured output
- Local settings and model discovery
- Context isolation between the renderer and privileged desktop APIs
- A polished three-pane UI with conversation, changes, file, inspector, and terminal views

## Run

```powershell
npm install
npm run dev
```

For local inference, install Ollama and pull a coding model:

```powershell
ollama pull qwen2.5-coder:7b
ollama serve
```

Then open **Settings → Model settings** inside Codez and verify the endpoint.

## Product roadmap

1. Agent tool loop with typed file-edit, search, patch, and command tools
2. Git diff editor, checkpoints, branches, commits, and pull requests
3. PTY-backed interactive terminals
4. Local semantic indexing and bounded repository context
5. Plugin/skill manifests and MCP-compatible local tool servers
6. Sandboxed command profiles and approval policies
7. Parallel agent worktrees and task handoff
8. Scheduled local automations and notifications
9. Packaging, auto-update, crash recovery, and end-to-end tests

These stages intentionally keep model inference local while allowing optional user-installed integrations.
