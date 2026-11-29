# Claudable

<img src="assets/Claudable.png" alt="Claudable" width="100%" />

<div align="center">
<h3>Connect CLI Agent • Build what you want • Deploy instantly</h3>
</div>

<p align="center">
<a href="https://github.com/anymorph-ai/Claudable/releases">
<img src="https://img.shields.io/github/v/release/anymorph-ai/Claudable?style=flat&labelColor=181717&color=DE7356" alt="Latest Release">
</a>
<a href="https://github.com/hesreallyhim/awesome-claude-code">
<img src="https://awesome.re/mentioned-badge.svg" alt="Mentioned in Awesome Claude Code">
</a>
<a href="https://twitter.com/aaron_xong">
<img src="https://img.shields.io/badge/Follow-@aaron__xong-000000?style=flat&logo=x&logoColor=white" alt="Follow Aaron">
</a>
<a href="https://discord.gg/NJNbafHNQC">
<img src="https://img.shields.io/badge/Discord-Join%20Community-7289da?style=flat&logo=discord&logoColor=white" alt="Join Discord Community">
</a>
<a href="https://github.com/anymorph-ai/Claudable">
<img src="https://img.shields.io/github/stars/anymorph-ai/Claudable?style=flat&logo=github&logoColor=white&labelColor=181717&color=f9d71c" alt="GitHub Stars">
</a>
<a href="https://github.com/anymorph-ai/Claudable">
<img src="https://img.shields.io/github/forks/anymorph-ai/Claudable?style=flat&logo=github&logoColor=white&labelColor=181717&color=181717" alt="GitHub Forks">
</a>
<a href="https://github.com/anymorph-ai/Claudable/blob/main/LICENSE">
<img src="https://img.shields.io/github/license/anymorph-ai/Claudable?style=flat&logo=github&logoColor=white&labelColor=181717&color=181717" alt="License">
</a>
</p>

## What is Claudable?

Claudable is an open-source Next.js web app builder that combines local AI coding CLI agents (**Claude Code**, **Codex CLI**, **Cursor CLI**, **Qwen Code**, **Z.AI GLM**, and **MiniMax**) with a fast, **Lovable-grade** visual app-building workspace.

Describe what you want — *"Build a minimalist habit tracker with weekly analytics"* — and watch Claudable stream code in real time, spin up an instant **Turbopack** live preview, inspect and edit elements visually, checkpoint every turn in Git, verify TypeScript diagnostics in one click, and deploy directly to **Vercel** with **Supabase** and **GitHub**.

**No extra builder subscription.** Use the CLI agents and plans you already own, 100% locally.

## Features

![Claudable Demo](assets/gif/Claudable_v2_cc_4_1080p.gif)

### Visual Builder & Live Preview
- **Instant Turbopack Preview & Auto-Dependency Sync**: Scaffolded Next.js 15 projects run with `--turbopack` for fast cold starts and HMR (`CLAUDABLE_DISABLE_TURBOPACK=1` to opt out). SHA-256 `package.json` tracking automatically installs newly added packages after AI turns.
- **Visual Element Picker (Select to Edit)**: Click any element inside the live **Desktop / Tablet / Mobile** preview to attach its tag, selector, text, and DOM path directly to your next AI prompt.
- **Preview Error Detection, Live Logs & Fix with AI**: Built-in dev server log drawer, automatic compile/runtime error detection, one-click **Fix with AI**, and an opt-in **Auto-fix** loop (capped at 2 attempts per error).
- **Real-Time Token Streaming & Instant Stop**: Live token-level streaming with an Extended Thinking toggle and immediate generation cancellation at any time.

### Code Workspace & Version Control
- **Git Checkpoints, Inline Diff & Non-Destructive Restore**: Every AI turn automatically saves a Git checkpoint. Inspect unified commit diffs inline inside Version History and restore forward or backward safely without rewriting history.
- **Multi-Tab Code Editor & `Cmd+P` Quick Search**: Open multiple files with preserved unsaved drafts, full file/folder CRUD, project-wide content search, and syntax highlighting.
- **One-Click TypeScript Check (`tsc --noEmit`)**: Run type checks right inside the Code view, jump straight to any `file:line:col` diagnostic, or click **Fix with AI** to resolve all errors.
- **Project Knowledge (`CLAUDABLE.md` / `CLAUDE.md` / `AGENTS.md`)**: Configure per-project custom instructions in Settings → Knowledge or drop a `CLAUDABLE.md` / `CLAUDE.md` / `AGENTS.md` file in your repo—automatically injected across all 6 CLI agents.
- **Project Duplicate / Remix & ZIP Export**: Duplicate any project from the sidebar (preserving Git history and Knowledge while skipping `node_modules`) or export a clean ZIP archive anytime.

### Engineered for Speed
- **Sub-3ms Cached CLI Probing**: 30s TTL cache with concurrent in-flight deduplication (`?refresh=1` to bypass).
- **Zero-Churn Chat Rendering**: Memoized Markdown/Thinking renderer and latest-first message pagination keep long sessions smooth during token streaming.
- **SQLite WAL & Single-Request File Tree**: SQLite WAL mode with tuned cache/busy timeout, depth-2 workspace tree loading, and on-demand Settings modal lazy-loading.

### Deploy & Desktop
- **GitHub, Vercel & Supabase Integrations**: Push to GitHub, connect PostgreSQL/Auth on Supabase, and publish to Vercel directly from the workspace.
- **Desktop App (Electron)**: Build and run natively on macOS, Windows, and Linux.

## Demo Examples

### Codex CLI Example

![Codex CLI Demo](assets/gif/Claudable_v2_codex_1_1080p.gif)

### Qwen Code Example

![Qwen Code Demo](assets/gif/Claudable_v2_qwen_1_1080p.gif)

## Supported AI Coding Agents

Claudable supports **6 active AI coding agents** out of the box—switch agents or models per project anytime:

| Agent | Featured Models | Notes |
| --- | --- | --- |
| **Claude Code** *(Recommended)* | Claude Fable 5.2, Opus 5.5, Sonnet 5.5 *(default)*, Haiku 5.5 | Extended Thinking toggle, multimodal images, token streaming |
| **Codex CLI** | Codex default *(default, uses your account's model)*, GPT-6.2 Astra, GPT-6.2 Sol, GPT-6.1 Terra, GPT-6 Luna | OpenAI coding agent via ChatGPT subscription or API |
| **Cursor CLI** | Auto *(default)*, Composer 2.5, Claude Opus 5.5, Claude Sonnet 5.5, GPT-5.6 Sol | Multi-model Cursor Agent router |
| **Qwen Code** | Qwen default *(default, uses your sign-in's model)*, Qwen3.8 Max, Qwen3.7 Max, Qwen3 Coder Plus | Apache 2.0 open-source CLI |
| **Z.AI GLM** | GLM-5.4 *(default)*, GLM-5.3, GLM-5.3-Flash | Cost-efficient coding runtime via Claude Code SDK |
| **MiniMax CLI** | MiniMax M3.1 Flash *(default)*, MiniMax M3 | 1M context, multimodal images, adaptive thinking |

### Claude Code (Recommended)
**[Claude Code](https://docs.anthropic.com/en/docs/claude-code/setup)** — Anthropic's agentic coding CLI supporting Claude Fable 5.2, Opus 5.5, Sonnet 5.5, and Haiku 5.5.
- **Pricing**: Included with Claude Pro/Max/Team/Enterprise plans, or Anthropic API key
- **Installation**:
  ```bash
  npm install -g @anthropic-ai/claude-code
  claude  # then run /login
  ```

### Codex CLI
**[Codex CLI](https://github.com/openai/codex)** — OpenAI's coding agent with GPT-6.2 Astra, GPT-6.2 Sol, and other GPT models.
- **Pricing**: Included with ChatGPT Plus/Pro/Business/Edu/Enterprise plans (from $20/month)
- **Installation**:
  ```bash
  npm install -g @openai/codex
  codex  # sign in with your ChatGPT account
  ```

### Cursor CLI
**[Cursor CLI](https://cursor.com/en/cli)** — Multi-model coding agent powered by Cursor Agent.
- **Pricing**: Free tier available, Pro from $20/month
- **Installation**:
  ```bash
  curl https://cursor.com/install -fsS | bash
  cursor-agent login
  ```

### Qwen Code
**[Qwen Code](https://github.com/QwenLM/qwen-code)** — Alibaba's open-source CLI for Qwen models.
- **Pricing**: The CLI is open source (Apache 2.0). Models need a Qwen Account subscription, an Alibaba Cloud Coding Plan, or an API key because the free Qwen OAuth tier ended on 2026-04-15.
- **Installation**:
  ```bash
  npm install -g @qwen-code/qwen-code@latest
  qwen --version
  ```

### Z.AI GLM
**[Z.AI GLM Coding Plan](https://z.ai/subscribe)** — Runs GLM-5.4, GLM-5.3, and GLM-5.3-Flash through the Claude Agent SDK runtime.
- **Pricing**: Lite, Pro, and Max plans from $18/month
- **Installation**: See [Quick Start Guide](https://docs.z.ai/devpack/quick-start)

### MiniMax CLI
**[MiniMax](https://platform.minimax.io/)** — Runs MiniMax M3.1 Flash (1M context, adaptive thinking) and MiniMax M3 via the Anthropic-compatible Claude Agent SDK runtime.
- **Setup**: Set `MINIMAX_API_KEY` in `.env.local` or Global Settings → AI Agents (optional `MINIMAX_REGION=cn_zh` for `api.minimaxi.com`; defaults to global `api.minimax.io`).

## Prerequisites

- **Node.js 20+** (`npm >= 10`)
- **Git**
- At least one supported AI CLI agent installed and authenticated (e.g. Claude Code, Codex CLI, Cursor CLI, Qwen Code, Z.AI GLM, or MiniMax API key)

## Quick Start

```bash
# Clone the repository
git clone https://github.com/anymorph-ai/Claudable.git
cd Claudable

# Install dependencies (auto-configures .env and ports)
npm install

# Start the development server
npm run dev
```

Open **http://localhost:3000** (if port 3000 is busy, Claudable automatically picks the next available port).

### Production Build

```bash
npm run prisma:generate
npm run build
npm run start
```

### Desktop App (Electron)

```bash
# Development mode
npm run dev:desktop

# Build & package for your platform
npm run package:mac      # macOS
npm run package:win      # Windows
npm run package:linux    # Linux
```

### Useful Commands

```bash
npm run type-check       # Run TypeScript check (tsc --noEmit)
npm run lint             # Run ESLint
npm run prisma:push      # Push Prisma schema to SQLite (data/cc.db)
npm run prisma:studio    # Inspect local SQLite database in Prisma Studio
npm run prisma:reset     # Reset local SQLite database (WARNING: deletes local data)
npm run check-cli        # Verify installed Claude CLI environment
```

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Cmd/Ctrl + P` | Switch to Code view and focus Quick File Search |
| `Cmd/Ctrl + S` | Save current file in the Code Editor |
| `Cmd/Ctrl + Enter` | Send chat prompt |
| `ArrowUp` / `ArrowDown` | Cycle through prompt history on single-line input |

## Integration Guide

### GitHub
1. **Get Token**: [GitHub Personal Access Tokens](https://github.com/settings/tokens) → Generate new token (classic) → select `repo` scope
2. **Connect**: Settings → Service Integrations → GitHub → enter token → create or link a repository

### Vercel
1. **Get Token**: [Vercel Account Settings](https://vercel.com/account/tokens) → Create Token
2. **Connect**: Settings → Service Integrations → Vercel → enter token → deploy in one click

### Supabase
1. **Get Credentials**: [Supabase Dashboard](https://supabase.com/dashboard) → Your Project → Settings → API
2. **Connect**: Provide your Project URL, Anon Key, and Service Role Key in Settings → Service Integrations

## Troubleshooting

- **Database migration conflicts**: If you upgraded from an older version and hit Prisma schema errors, reset the local SQLite database (back up `data/cc.db` first if needed):
  ```bash
  npm run prisma:reset
  ```
- **Port already in use**: Claudable automatically detects free ports on startup; check `.env` / `.env.local` for assigned ports.
- **Disable Turbopack for a project preview**: Set `CLAUDABLE_DISABLE_TURBOPACK=1` in your environment if a custom Next.js plugin requires webpack dev mode.
- **Claude Code permission issues (Windows / WSL)**: Do not run Claude Code as `root` or with `sudo`. Ensure directory ownership belongs to your user:
  ```bash
  sudo chown -R $(whoami):$(whoami) ~/Claudable
  npm install -g @anthropic-ai/claude-code --unsafe-perm=false
  ```

## Roadmap

- **Native MCP Server Management UI** — Configure and attach Model Context Protocol tools per project
- **Website Cloning** — Bootstrap a new project from a reference URL
- **Multi-Agent Workflows** — Parallel specialized subagents for design, backend, and QA

## License

[MIT License](LICENSE)

## Star History

[![Star History Chart](https://api.star-history.com/svg?repos=anymorph-ai/Claudable&type=Date)](https://www.star-history.com/#anymorph-ai/Claudable&Date)
