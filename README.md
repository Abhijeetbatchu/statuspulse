# StatusPulse

Claude writes the program status report. StatusPulse keeps it live.

A user pastes raw notes (tickets, meeting minutes, emails) into Claude. Claude structures them into a program status page (RAG, progress, milestones, risks, updates) and sends it to StatusPulse over MCP. A human edits it in the dashboard, and stakeholders get one always-fresh public link.

**No AI inside.** The app has four dependencies (express, SQLite, the MCP SDK, zod). There are no AI SDKs and no API keys. Claude does all the thinking on the customer's own plan.

## Run locally

```bash
npm install
npm start          # http://localhost:3000
```

Open http://localhost:3000/w/demo-workspace-key for the demo workspace. MCP endpoint: `http://localhost:3000/mcp/demo-workspace-key`.

## Deploy (Render, ~5 minutes)

1. Push this folder to a new GitHub repo.
2. Render → New → Blueprint → pick the repo. `render.yaml` sets up a web service with a 1 GB persistent disk for SQLite.
3. After deploy, set env var `BASE_URL` to your public URL (for example `https://statuspulse-xxxx.onrender.com`) and set `DEMO_KEY` to a long random string, so the demo workspace key is not guessable.
4. Open the URL, click **Create workspace**. The dashboard shows your MCP URL.

Notes:
- Render's free plan has no persistent disk and sleeps when idle, so data resets on redeploy. Use a paid plan with a disk for the real submission, or any host that gives you a volume (Fly.io, Railway).
- Env vars: `PORT` (set by host), `DATA_DIR` (default `./data`; the blueprint points it at the disk), `BASE_URL`, `DEMO_KEY`.

## Connect to Claude

1. Claude → Settings → Connectors → **Add custom connector**.
2. Name: `StatusPulse`. URL: the MCP URL from your dashboard (`https://YOUR-APP/mcp/<workspace-key>`).
3. Start a chat and try:
   > Here are my notes from today's program review: [paste]. Create a status page for the Payments Migration program, mark it amber, and list the milestones and risks you can find.

Claude calls `create_program` and replies with an edit link and a public share link.

The workspace key in the URL is the credential. Anyone with the URL can read and write that workspace, so treat it like a password. (A production version would add OAuth.)

## MCP tools

`create_program`, `list_programs`, `get_program`, `update_program`, `add_milestones`, `update_milestone`, `add_risks`, `update_risk`, `post_update`.

## Layout

- `server.js` MCP server (stateless Streamable HTTP) and web routes
- `db.js` SQLite schema and queries
- `render.js` server-rendered HTML (no frontend build step)
