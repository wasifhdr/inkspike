# Inkspike

An MCP-first personal X (Twitter) copy desk built on Cloudflare Workers, D1 SQLite, React 19, Vite, and Tailwind v4.

## Features

- **Side-by-side editorial desk**: Edit any draft in your own voice while keeping the agent's original draft preserved beside it, with word-level diffing and edit history.
- **Triage & feedback loop**: Rate drafts with **Super like**, **Like**, **Dislike**, add a one-line feedback note, mark as posted on X, or delete with an 8-second Undo toast.
- **Thread traceability**: Every draft stores and links back to its originating T3 thread (`t3-thread://...`), thread title, machine, and agent.
- **MCP-first Streamable HTTP server (`/api/mcp`)**: Exposes 9 tools and 3 resources over JSON-RPC 2.0 so coding agents in T3 Code, Claude Code, Cursor, or Antigravity can read your feedback summary (`get_feedback_summary`), check already-mined threads (`list_sources`), and write deduplicated drafts (`create_draft` / `batch_create_drafts`).
- **Sole-user login**: Email and password authentication backed by PBKDF2-SHA256 + `HttpOnly` sessions, with separate rotatable Bearer token authentication for MCP agents.

## Local Development

```powershell
npm install
npm run db:migrate:local
npm run preview
```

Open `http://127.0.0.1:8787`. Default local credentials (overridden via Worker secrets in production):
- Email: `admin@example.com`
- Password: `inkspike-local-dev`

## Production Deployment (Cloudflare Workers + D1, Free Tier)

```powershell
npx wrangler d1 create inkspike-db
# Copy wrangler.jsonc to wrangler.local.jsonc (gitignored) and put your returned database_id there
npx wrangler d1 migrations apply inkspike-db --remote -c wrangler.local.jsonc
npx wrangler secret put OWNER_EMAIL -c wrangler.local.jsonc
npx wrangler secret put OWNER_PASSWORD -c wrangler.local.jsonc
npx wrangler secret put MCP_TOKEN -c wrangler.local.jsonc
npm run build
npx wrangler deploy -c wrangler.local.jsonc
```

Optionally seed sample demo drafts over the live MCP endpoint:

```powershell
node scripts/seed-via-mcp.mjs --url https://<your-worker-url>/api/mcp --token <MCP_TOKEN>
```
