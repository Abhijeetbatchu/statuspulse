import { RAG, MS_STATUS, SEVERITY, RISK_STATUS } from "./db.js";

export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const label = (s) => s.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
const fmt = (iso) => new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) + " IST";

const CSS = `
:root{--bg:#f6f7fb;--card:#fff;--ink:#14161f;--mute:#667085;--line:#e4e7ec;--brand:#4f46e5;
--green:#12a150;--amber:#d98a00;--red:#d92d20;--gbg:#e7f6ee;--abg:#fdf3dc;--rbg:#fde8e6}
@media(prefers-color-scheme:dark){:root{--bg:#0f1117;--card:#181b24;--ink:#eceef5;--mute:#9aa3b5;--line:#2a2f3d;--brand:#8b85ff;
--gbg:#12301f;--abg:#3a2d0a;--rbg:#3d1714}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
a{color:var(--brand)}.wrap{max-width:980px;margin:0 auto;padding:20px 16px 60px}
header.top{display:flex;align-items:center;justify-content:space-between;margin-bottom:20px}
.logo{font-weight:800;font-size:18px;text-decoration:none;color:var(--ink)}.logo b{color:var(--brand)}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin-bottom:16px}
h1{font-size:26px;margin:0 0 6px}h2{font-size:17px;margin:0 0 12px}.mute{color:var(--mute)}
.pill{display:inline-block;padding:2px 10px;border-radius:99px;font-size:12px;font-weight:600}
.pill.green{background:var(--gbg);color:var(--green)}.pill.amber{background:var(--abg);color:var(--amber)}.pill.red{background:var(--rbg);color:var(--red)}
.pill.neutral{background:var(--line);color:var(--mute)}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px}
.prog{height:8px;background:var(--line);border-radius:99px;overflow:hidden;margin:10px 0}.prog>i{display:block;height:100%;background:var(--brand)}
table{width:100%;border-collapse:collapse}td,th{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:middle;font-size:14px}
th{color:var(--mute);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.04em}
input,select,textarea{font:inherit;color:var(--ink);background:var(--bg);border:1px solid var(--line);border-radius:8px;padding:7px 9px;width:100%}
textarea{min-height:80px}label{font-size:12px;font-weight:600;color:var(--mute);display:block;margin:10px 0 4px}
button,.btn{font:inherit;font-weight:600;background:var(--brand);color:#fff;border:0;border-radius:8px;padding:8px 14px;cursor:pointer;text-decoration:none;display:inline-block}
button.ghost,.btn.ghost{background:transparent;color:var(--brand);border:1px solid var(--line)}
button.danger{background:transparent;color:var(--red);border:1px solid var(--line)}
.row{display:flex;gap:10px;flex-wrap:wrap}.row>*{flex:1;min-width:120px}.inline{display:flex;gap:6px;align-items:center}
.inline select,.inline input{width:auto}code,.mono{font-family:ui-monospace,Menlo,monospace;font-size:13px;background:var(--bg);border:1px solid var(--line);padding:2px 6px;border-radius:6px;word-break:break-all}
.copy{display:flex;gap:8px;align-items:center}.copy code{flex:1;padding:8px 10px}
.upd{border-left:3px solid var(--brand);padding:2px 12px;margin:10px 0;white-space:pre-wrap}
.hero{padding:40px 0 10px}.hero h1{font-size:34px}
@media(max-width:600px){.hero h1{font-size:26px}}
`;

const page = (title, body, { nav = "" } = {}) => `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${CSS}</style></head>
<body><div class="wrap"><header class="top"><a class="logo" href="/">Status<b>Pulse</b></a><div>${nav}</div></header>${body}</div>
<script>document.querySelectorAll('[data-copy]').forEach(b=>b.onclick=()=>{navigator.clipboard.writeText(b.dataset.copy);b.textContent='Copied'});</script>
</body></html>`;

const ragPill = (r) => `<span class="pill ${r}">${r === "green" ? "On track" : r === "amber" ? "At risk" : "Off track"}</span>`;
const opts = (list, sel) => list.map((o) => `<option value="${o}"${o === sel ? " selected" : ""}>${esc(label(o))}</option>`).join("");

export function landing({ demoKey } = {}) {
  return page("StatusPulse: live program status pages written by Claude", `
<div class="hero"><h1>Your Claude writes the status report.<br>StatusPulse keeps it live.</h1>
<p class="mute" style="font-size:17px;max-width:640px">Paste raw notes, tickets or meeting minutes into Claude. It structures them into a program status page with RAG, milestones and risks. You tweak it here and share one always-fresh link with stakeholders. No AI runs in this app.</p></div>
<div class="card"><h2>Create a workspace</h2>
<form method="post" action="/signup"><label>Workspace name</label><input name="name" placeholder="e.g. Platform Delivery Office" required maxlength="80">
<p><button>Create workspace</button></p></form></div>
${demoKey ? `<p class="mute">Reviewing this app? <a href="/w/${esc(demoKey)}">Open the demo workspace</a>.</p>` : ""}`);
}

export function dashboard(ws, programs, baseUrl) {
  const mcp = `${baseUrl}/mcp/${ws.key}`;
  const cards = programs.map((p) => `
<a href="/w/${ws.key}/p/${p.id}" style="text-decoration:none;color:inherit"><div class="card" style="margin:0">
<div style="display:flex;justify-content:space-between;gap:8px"><strong>${esc(p.title)}</strong>${ragPill(p.rag)}</div>
<div class="mute" style="font-size:13px">${esc(p.owner) || "No owner"} · ${fmt(p.updated_at)}</div>
<div class="prog"><i style="width:${p.progress}%"></i></div>
<div class="mute" style="font-size:13px">${p.progress}% · ${p.counts.done}/${p.counts.milestones} milestones · ${p.counts.openRisks} open risks</div>
</div></a>`).join("");
  return page(`${ws.name} · StatusPulse`, `
<h1>${esc(ws.name)}</h1><p class="mute">Programs your Claude has created, plus anything you add by hand.</p>
<div class="card"><h2>Connect Claude</h2>
<p class="mute" style="margin-top:0">In Claude: Settings → Connectors → Add custom connector. Paste this URL. Keep it private, it is your workspace key.</p>
<div class="copy"><code>${esc(mcp)}</code><button class="ghost" data-copy="${esc(mcp)}">Copy</button></div></div>
<h2>Programs</h2>
<div class="grid">${cards || `<p class="mute">No programs yet. Ask Claude: “Create a status page for …”</p>`}</div>
<div class="card" style="margin-top:20px"><h2>Add a program manually</h2>
<form method="post" action="/w/${ws.key}/p"><div class="row"><div><label>Title</label><input name="title" required></div>
<div><label>Owner</label><input name="owner"></div></div>
<label>Summary</label><textarea name="summary"></textarea><p><button>Create</button></p></form></div>`);
}

export function editor(ws, p, baseUrl) {
  const base = `/w/${ws.key}`;
  const share = `${baseUrl}/s/${p.share_token}`;
  const ms = p.milestones.map((m) => `<tr><td colspan="4"><form class="inline" method="post" action="${base}/m/${m.id}">
<input name="title" value="${esc(m.title)}" style="flex:1;width:100%"><input name="due" type="date" value="${esc(m.due)}">
<select name="status">${opts(MS_STATUS, m.status)}</select><button class="ghost">Save</button>
<button class="danger" formaction="${base}/m/${m.id}/delete">✕</button></form></td></tr>`).join("");
  const rs = p.risks.map((r) => `<tr><td colspan="4"><form method="post" action="${base}/r/${r.id}">
<div class="inline"><input name="title" value="${esc(r.title)}" style="flex:1;width:100%"><select name="severity">${opts(SEVERITY, r.severity)}</select>
<select name="status">${opts(RISK_STATUS, r.status)}</select></div>
<div class="inline" style="margin-top:6px"><input name="mitigation" placeholder="Mitigation" value="${esc(r.mitigation)}" style="flex:1;width:100%">
<button class="ghost">Save</button><button class="danger" formaction="${base}/r/${r.id}/delete">✕</button></div></form></td></tr>`).join("");
  const ups = p.updates.map((u) => `<div class="upd">${esc(u.body)}<div class="mute" style="font-size:12px">${fmt(u.created_at)}
<form method="post" action="${base}/u/${u.id}/delete" style="display:inline"><button class="danger" style="padding:0 6px;font-size:12px">delete</button></form></div></div>`).join("");
  return page(`${p.title} · StatusPulse`, `
<p><a href="${base}">← All programs</a></p>
<div class="card"><h2>Share link ${p.published ? "" : '<span class="pill neutral">unpublished</span>'}</h2>
<div class="copy"><code>${esc(share)}</code><button class="ghost" data-copy="${esc(share)}">Copy</button><a class="btn ghost" href="/s/${p.share_token}" target="_blank">Preview</a></div></div>
<div class="card"><h2>Program</h2><form method="post" action="${base}/p/${p.id}">
<div class="row"><div><label>Title</label><input name="title" value="${esc(p.title)}" required></div><div><label>Owner</label><input name="owner" value="${esc(p.owner)}"></div></div>
<div class="row"><div><label>Status</label><select name="rag">${RAG.map((r) => `<option value="${r}"${r === p.rag ? " selected" : ""}>${{ green: "Green · on track", amber: "Amber · at risk", red: "Red · off track" }[r]}</option>`).join("")}</select></div>
<div><label>Progress %</label><input name="progress" type="number" min="0" max="100" value="${p.progress}"></div>
<div><label>Published</label><select name="published"><option value="1"${p.published ? " selected" : ""}>Yes, link is live</option><option value="0"${p.published ? "" : " selected"}>No, hide link</option></select></div></div>
<label>Summary</label><textarea name="summary">${esc(p.summary)}</textarea>
<p class="inline"><button>Save changes</button><button class="danger" formaction="${base}/p/${p.id}/delete" onclick="return confirm('Delete this program?')">Delete program</button></p></form></div>
<div class="card"><h2>Milestones</h2><table>${ms || '<tr><td class="mute">None yet</td></tr>'}</table>
<form class="inline" style="margin-top:10px" method="post" action="${base}/p/${p.id}/milestones"><input name="title" placeholder="New milestone" required style="flex:1;width:100%">
<input name="due" type="date"><button>Add</button></form></div>
<div class="card"><h2>Risks</h2><table>${rs || '<tr><td class="mute">None yet</td></tr>'}</table>
<form class="inline" style="margin-top:10px" method="post" action="${base}/p/${p.id}/risks"><input name="title" placeholder="New risk" required style="flex:1;width:100%">
<select name="severity">${opts(SEVERITY, "medium")}</select><button>Add</button></form></div>
<div class="card"><h2>Updates</h2>${ups || '<p class="mute">No updates yet.</p>'}
<form method="post" action="${base}/p/${p.id}/updates"><textarea name="body" placeholder="Post an update" required></textarea><p><button>Post update</button></p></form></div>`);
}

export function publicPage(p) {
  const msRow = (m) => `<tr><td>${esc(m.title)}</td><td class="mute">${esc(m.due) || "TBD"}</td><td><span class="pill ${m.status === "done" ? "green" : m.status === "blocked" ? "red" : m.status === "in_progress" ? "amber" : "neutral"}">${esc(label(m.status))}</span></td></tr>`;
  const rkRow = (r) => `<tr><td>${esc(r.title)}<div class="mute" style="font-size:13px">${esc(r.mitigation)}</div></td><td><span class="pill ${r.severity === "high" ? "red" : r.severity === "medium" ? "amber" : "neutral"}">${esc(label(r.severity))}</span></td><td class="mute">${esc(label(r.status))}</td></tr>`;
  return page(`${p.title} · Status`, `
<div class="card"><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><h1>${esc(p.title)}</h1>${ragPill(p.rag)}</div>
<div class="mute">${p.owner ? "Owner: " + esc(p.owner) + " · " : ""}Last updated ${fmt(p.updated_at)}</div>
<div class="prog"><i style="width:${p.progress}%"></i></div><div class="mute">${p.progress}% complete</div>
${p.summary ? `<p style="white-space:pre-wrap">${esc(p.summary)}</p>` : ""}</div>
${p.milestones.length ? `<div class="card"><h2>Milestones</h2><table><tr><th>Milestone</th><th>Due</th><th>Status</th></tr>${p.milestones.map(msRow).join("")}</table></div>` : ""}
${p.risks.length ? `<div class="card"><h2>Risks</h2><table><tr><th>Risk</th><th>Severity</th><th>State</th></tr>${p.risks.map(rkRow).join("")}</table></div>` : ""}
${p.updates.length ? `<div class="card"><h2>Updates</h2>${p.updates.map((u) => `<div class="upd">${esc(u.body)}<div class="mute" style="font-size:12px">${fmt(u.created_at)}</div></div>`).join("")}</div>` : ""}
<p class="mute" style="text-align:center;font-size:13px">Powered by <a href="/">StatusPulse</a></p>`);
}

export const notFound = (msg = "Not found") => page("Not found", `<div class="card"><h2>${esc(msg)}</h2><p><a href="/">Home</a></p></div>`);
export const successKey = (ws, baseUrl) => dashboard(ws, [], baseUrl);
