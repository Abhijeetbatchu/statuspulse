import express from "express";
import { z } from "zod";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import * as D from "./db.js";
import * as V from "./render.js";

const app = express();
app.set("trust proxy", true);
app.use(express.urlencoded({ extended: false }));
app.use(express.json({ limit: "2mb" }));

const baseUrl = (req) => process.env.BASE_URL || `${req.protocol}://${req.get("host")}`;

// Demo workspace so reviewers can try the app immediately.
const DEMO_KEY = process.env.DEMO_KEY || "demo-workspace-key";
D.createWorkspace("Demo Delivery Office", DEMO_KEY);

/* ---------------------------- MCP (Claude plugs in here) ---------------------------- */
const msSchema = z.object({
  title: z.string().describe("Milestone name"),
  due: z.string().optional().describe("Due date, YYYY-MM-DD"),
  status: z.enum(D.MS_STATUS).optional(),
});
const riskSchema = z.object({
  title: z.string().describe("Risk description"),
  severity: z.enum(D.SEVERITY).optional(),
  mitigation: z.string().optional(),
  status: z.enum(D.RISK_STATUS).optional(),
});

function buildMcp(wsKey, base) {
  const server = new McpServer({ name: "statuspulse", version: "1.0.0" });
  const links = (p) => ({
    id: p.id,
    editUrl: `${base}/w/${wsKey}/p/${p.id}`,
    shareUrl: `${base}/s/${p.share_token}`,
  });
  const ok = (obj) => ({ content: [{ type: "text", text: JSON.stringify(obj, null, 2) }] });
  const err = (msg) => ({ isError: true, content: [{ type: "text", text: msg }] });
  const summary = (p) => ({
    ...links(p), title: p.title, owner: p.owner, rag: p.rag, progress: p.progress, summary: p.summary,
    milestones: p.milestones.map(({ id, title, due, status }) => ({ id, title, due, status })),
    risks: p.risks.map(({ id, title, severity, status, mitigation }) => ({ id, title, severity, status, mitigation })),
    recentUpdates: p.updates.slice(0, 3).map((u) => ({ id: u.id, body: u.body, at: u.created_at })),
  });

  server.registerTool("create_program", {
    title: "Create program status page",
    description:
      "Create a live program status page from the user's raw notes. Structure the notes yourself: a short executive summary, RAG status (green/amber/red), progress %, milestones, risks with mitigations, and an optional first update. Returns an edit URL for the user and a public share URL for stakeholders. Always show both links to the user.",
    inputSchema: {
      title: z.string(),
      owner: z.string().optional(),
      summary: z.string().optional().describe("2-4 sentence executive summary"),
      rag: z.enum(D.RAG).optional(),
      progress: z.number().min(0).max(100).optional(),
      milestones: z.array(msSchema).optional(),
      risks: z.array(riskSchema).optional(),
      update: z.string().optional().describe("First status update text"),
    },
  }, async (args) => ok(summary(D.createProgram(wsKey, args))));

  server.registerTool("list_programs", {
    title: "List programs",
    description: "List all programs in this workspace with RAG, progress and links.",
    inputSchema: {},
  }, async () => ok(D.listPrograms(wsKey).map((p) => ({ ...links(p), title: p.title, rag: p.rag, progress: p.progress, owner: p.owner, counts: p.counts }))));

  server.registerTool("get_program", {
    title: "Get program",
    description: "Get full details of one program including milestone and risk ids. Call this before updating items.",
    inputSchema: { program_id: z.number() },
  }, async ({ program_id }) => {
    const p = D.getProgram(wsKey, program_id);
    return p ? ok(summary(p)) : err("Program not found");
  });

  server.registerTool("update_program", {
    title: "Update program",
    description: "Change a program's title, owner, summary, RAG, progress, or whether its public link is published. Only send fields that change.",
    inputSchema: {
      program_id: z.number(), title: z.string().optional(), owner: z.string().optional(), summary: z.string().optional(),
      rag: z.enum(D.RAG).optional(), progress: z.number().min(0).max(100).optional(), published: z.boolean().optional(),
    },
  }, async ({ program_id, ...rest }) => {
    const p = D.updateProgram(wsKey, program_id, rest);
    return p ? ok(summary(p)) : err("Program not found");
  });

  server.registerTool("add_milestones", {
    title: "Add milestones",
    description: "Add one or more milestones to a program.",
    inputSchema: { program_id: z.number(), milestones: z.array(msSchema).min(1) },
  }, async ({ program_id, milestones }) => {
    const ids = milestones.map((m) => D.addMilestone(wsKey, program_id, m));
    if (ids.some((i) => i === null)) return err("Program not found");
    return ok(summary(D.getProgram(wsKey, program_id)));
  });

  server.registerTool("update_milestone", {
    title: "Update milestone",
    description: "Change a milestone's title, due date or status (not_started, in_progress, done, blocked).",
    inputSchema: { milestone_id: z.number(), title: z.string().optional(), due: z.string().optional(), status: z.enum(D.MS_STATUS).optional() },
  }, async ({ milestone_id, ...rest }) => (D.updateMilestone(wsKey, milestone_id, rest) ? ok({ updated: milestone_id }) : err("Milestone not found")));

  server.registerTool("add_risks", {
    title: "Add risks",
    description: "Add one or more risks to a program.",
    inputSchema: { program_id: z.number(), risks: z.array(riskSchema).min(1) },
  }, async ({ program_id, risks }) => {
    const ids = risks.map((r) => D.addRisk(wsKey, program_id, r));
    if (ids.some((i) => i === null)) return err("Program not found");
    return ok(summary(D.getProgram(wsKey, program_id)));
  });

  server.registerTool("update_risk", {
    title: "Update risk",
    description: "Change a risk's title, severity, mitigation or status (open, mitigated, closed).",
    inputSchema: { risk_id: z.number(), title: z.string().optional(), severity: z.enum(D.SEVERITY).optional(), mitigation: z.string().optional(), status: z.enum(D.RISK_STATUS).optional() },
  }, async ({ risk_id, ...rest }) => (D.updateRisk(wsKey, risk_id, rest) ? ok({ updated: risk_id }) : err("Risk not found")));

  server.registerTool("post_update", {
    title: "Post status update",
    description: "Append a dated status update to a program's timeline.",
    inputSchema: { program_id: z.number(), body: z.string() },
  }, async ({ program_id, body }) => (D.addUpdate(wsKey, program_id, body) ? ok(summary(D.getProgram(wsKey, program_id))) : err("Program not found")));

  return server;
}

// Stateless Streamable HTTP: a fresh server + transport per request.
async function handleMcp(req, res) {
  if (!D.getWorkspace(req.params.key)) return res.status(404).json({ error: "Unknown workspace key" });
  const server = buildMcp(req.params.key, baseUrl(req));
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => { transport.close(); server.close(); });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null });
  }
}
app.post("/mcp/:key", handleMcp);
app.get("/mcp/:key", (req, res) => res.status(405).set("Allow", "POST").json({ error: "Use POST (Streamable HTTP, stateless)" }));
app.delete("/mcp/:key", (req, res) => res.status(405).end());

/* ------------------------------------ Web app ------------------------------------ */
app.get("/", (req, res) => res.send(V.landing({ demoKey: DEMO_KEY })));
app.get("/healthz", (req, res) => res.send("ok"));

app.post("/signup", (req, res) => {
  const name = String(req.body.name || "").trim().slice(0, 80);
  if (!name) return res.redirect("/");
  res.redirect(`/w/${D.createWorkspace(name).key}`);
});

const needWs = (req, res, next) => {
  const ws = D.getWorkspace(req.params.key);
  if (!ws) return res.status(404).send(V.notFound("Workspace not found"));
  req.ws = ws;
  next();
};
const back = (req, res, id) => res.redirect(`/w/${req.ws.key}/p/${id}`);

app.get("/w/:key", needWs, (req, res) => res.send(V.dashboard(req.ws, D.listPrograms(req.ws.key), baseUrl(req))));
app.post("/w/:key/p", needWs, (req, res) => {
  const title = String(req.body.title || "").trim();
  if (!title) return res.redirect(`/w/${req.ws.key}`);
  back(req, res, D.createProgram(req.ws.key, { title, owner: req.body.owner, summary: req.body.summary }).id);
});
app.get("/w/:key/p/:id", needWs, (req, res) => {
  const p = D.getProgram(req.ws.key, Number(req.params.id));
  p ? res.send(V.editor(req.ws, p, baseUrl(req))) : res.status(404).send(V.notFound("Program not found"));
});
app.post("/w/:key/p/:id", needWs, (req, res) => {
  const b = req.body;
  D.updateProgram(req.ws.key, Number(req.params.id), {
    title: String(b.title || "").trim() || undefined, owner: b.owner, summary: b.summary, rag: b.rag, progress: b.progress,
    published: b.published === undefined ? undefined : b.published === "1",
  });
  back(req, res, req.params.id);
});
app.post("/w/:key/p/:id/delete", needWs, (req, res) => { D.deleteProgram(req.ws.key, Number(req.params.id)); res.redirect(`/w/${req.ws.key}`); });
app.post("/w/:key/p/:id/milestones", needWs, (req, res) => { if (req.body.title?.trim()) D.addMilestone(req.ws.key, Number(req.params.id), req.body); back(req, res, req.params.id); });
app.post("/w/:key/p/:id/risks", needWs, (req, res) => { if (req.body.title?.trim()) D.addRisk(req.ws.key, Number(req.params.id), req.body); back(req, res, req.params.id); });
app.post("/w/:key/p/:id/updates", needWs, (req, res) => { if (req.body.body?.trim()) D.addUpdate(req.ws.key, Number(req.params.id), req.body.body); back(req, res, req.params.id); });

// Item edits redirect back via the Referer, falling back to the dashboard.
const backRef = (req, res) => res.redirect(req.get("referer") || `/w/${req.ws.key}`);
app.post("/w/:key/m/:id", needWs, (req, res) => { D.updateMilestone(req.ws.key, Number(req.params.id), req.body); backRef(req, res); });
app.post("/w/:key/m/:id/delete", needWs, (req, res) => { D.deleteMilestone(req.ws.key, Number(req.params.id)); backRef(req, res); });
app.post("/w/:key/r/:id", needWs, (req, res) => { D.updateRisk(req.ws.key, Number(req.params.id), req.body); backRef(req, res); });
app.post("/w/:key/r/:id/delete", needWs, (req, res) => { D.deleteRisk(req.ws.key, Number(req.params.id)); backRef(req, res); });
app.post("/w/:key/u/:id/delete", needWs, (req, res) => { D.deleteUpdate(req.ws.key, Number(req.params.id)); backRef(req, res); });

app.get("/s/:token", (req, res) => {
  const p = D.getProgramByToken(req.params.token);
  p ? res.send(V.publicPage(p)) : res.status(404).send(V.notFound("This status page is not available"));
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`StatusPulse listening on :${port}`));
