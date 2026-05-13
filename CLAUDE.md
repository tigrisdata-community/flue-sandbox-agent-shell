# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Flue agents for xeiaso.net. Built with the [Flue](https://flueframework.com/) framework — a TypeScript agent harness deployed as a Node.js server.

## Commands

```bash
npm run dev        # flue dev --target node --env .env — watch-mode server on :3583
npm run build      # flue build --target node — emits ./dist
npm start          # node dist/server.mjs — run the built server (defaults to :3000)
npm run typecheck  # tsc --noEmit
```

Invoke an agent over HTTP (route is `/agents/<name>/<id>` — the `<id>` segment is the durable instance/conversation key; reuse it to continue the same session, change it to start fresh):

```bash
curl http://localhost:3583/agents/hello/test-1 \
  -H "Content-Type: application/json" \
  -d '{"name": "Xe"}'
```

One-shot CLI invocation without booting the server:

```bash
npx flue run hello --target node --id test-1 --env .env --payload '{"name": "Xe"}'
```

## Layout

Root layout (not `.flue/`). Source lives at the project root:

- `agents/<name>.ts` — agent handlers. Each exports `triggers` and a default async function `({ init, payload }: FlueContext) => …`.
- `roles/<name>.md` — optional role markdown (system-prompt overlays, referenced by name from `prompt()` / `skill()` / `task()`).
- `app.ts` — optional custom Hono app + provider registrations. When present, Flue's build delegates the request pipeline to its default export.

If you ever introduce a `.flue/` directory, Flue will switch to that layout and **stop reading the root-level files**. The two layouts never mix.

## Providers (`app.ts`)

`app.ts` is where model providers are wired. Two registration patterns:

- **`configureProvider(slug, settings)`** — patches transport (baseUrl/apiKey/headers) on a built-in provider (e.g. `anthropic`) while keeping its catalog metadata (cost, context window). Model IDs keep their original prefix.
- **`registerProvider(name, { api, baseUrl, apiKey })`** — registers a new URL prefix. Catalog metadata is not inherited (cost/context-window read as 0). `api` must be a wire-protocol slug pi-ai ships with — `openai-completions` is the safe default for local LLM gateways. `anthropic` is **not** registrable this way; the error `No API provider registered for api: anthropic` means you used a slug that isn't available at runtime.

Current registration: `zohar` → `http://100.117.67.239:8080/v1` (OpenAI-compatible). Models on this provider are referenced as `zohar/<model-id>` from agent code, e.g. `init({ model: 'zohar/qwen3.6' })`.

## Sandbox

Agents default to a virtual sandbox (just-bash, in-memory). Pass `sandbox: 'local'` to give the agent direct access to the host filesystem and shell — only safe inside an isolation boundary (container, CI runner, dedicated VM). Filesystem reads of `AGENTS.md` and `.agents/skills/` happen from the sandbox cwd at runtime.

## Sessions

On the Node target, session state is in-memory and lost on process restart. For durable sessions, pass `persist: <SessionStore>` to `init()` — a store implements `save`/`load`/`delete` against a session ID and `SessionData`.

## Commits

Use the `/conventional-commits` skill when creating git commits in this repo.

## Secrets

Provider keys live in `.env` at the project root and are loaded via `--env .env` (both `flue dev` and `flue run` accept this flag). The built server (`node dist/server.mjs`) reads `process.env` directly — source the env file in your shell before starting it. Never commit `.env`; `.env.example` is the placeholder template.
