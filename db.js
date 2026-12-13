import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), "data");
fs.mkdirSync(DATA_DIR, { recursive: true });
export const db = new Database(path.join(DATA_DIR, "statuspulse.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS workspaces (
  key TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS programs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  workspace_key TEXT NOT NULL REFERENCES workspaces(key) ON DELETE CASCADE,
  title TEXT NOT NULL,
  owner TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL DEFAULT '',
  rag TEXT NOT NULL DEFAULT 'green',
  progress INTEGER NOT NULL DEFAULT 0,
  share_token TEXT NOT NULL UNIQUE,
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS milestones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  due TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'not_started'
);
CREATE TABLE IF NOT EXISTS risks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'medium',
  mitigation TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open'
);
CREATE TABLE IF NOT EXISTS updates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  program_id INTEGER NOT NULL REFERENCES programs(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`);

export const RAG = ["green", "amber", "red"];
export const MS_STATUS = ["not_started", "in_progress", "done", "blocked"];
export const SEVERITY = ["low", "medium", "high"];
export const RISK_STATUS = ["open", "mitigated", "closed"];

const now = () => new Date().toISOString();
const token = (n = 16) => crypto.randomBytes(n).toString("hex");
const pick = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);

export function createWorkspace(name, key = token(12)) {
  db.prepare("INSERT OR IGNORE INTO workspaces (key, name, created_at) VALUES (?,?,?)").run(key, name, now());
  return getWorkspace(key);
}
export const getWorkspace = (key) => db.prepare("SELECT * FROM workspaces WHERE key=?").get(key);

export function listPrograms(wsKey) {
  const rows = db.prepare("SELECT * FROM programs WHERE workspace_key=? ORDER BY updated_at DESC").all(wsKey);
  return rows.map((p) => ({ ...p, counts: counts(p.id) }));
}
function counts(programId) {
  const m = db.prepare("SELECT status, COUNT(*) c FROM milestones WHERE program_id=? GROUP BY status").all(programId);
  const r = db.prepare("SELECT COUNT(*) c FROM risks WHERE program_id=? AND status='open'").get(programId);
  const total = m.reduce((a, x) => a + x.c, 0);
  const done = m.find((x) => x.status === "done")?.c || 0;
  return { milestones: total, done, openRisks: r.c };
}

export function getProgram(wsKey, id) {
  const p = db.prepare("SELECT * FROM programs WHERE id=? AND workspace_key=?").get(id, wsKey);
  return p ? hydrate(p) : null;
}
export function getProgramByToken(t) {
  const p = db.prepare("SELECT * FROM programs WHERE share_token=? AND published=1").get(t);
  return p ? hydrate(p) : null;
}
function hydrate(p) {
  return {
    ...p,
    milestones: db.prepare("SELECT * FROM milestones WHERE program_id=? ORDER BY due='' , due, id").all(p.id),
    risks: db.prepare("SELECT * FROM risks WHERE program_id=? ORDER BY id").all(p.id),
    updates: db.prepare("SELECT * FROM updates WHERE program_id=? ORDER BY id DESC").all(p.id),
  };
}
const touch = (id) => db.prepare("UPDATE programs SET updated_at=? WHERE id=?").run(now(), id);

export function createProgram(wsKey, d) {
  const t = now();
  const info = db
    .prepare(
      `INSERT INTO programs (workspace_key,title,owner,summary,rag,progress,share_token,created_at,updated_at)
       VALUES (?,?,?,?,?,?,?,?,?)`
    )
    .run(wsKey, String(d.title).slice(0, 200), d.owner || "", d.summary || "", pick(d.rag, RAG, "green"),
      clampPct(d.progress), token(), t, t);
  const id = Number(info.lastInsertRowid);
  (d.milestones || []).forEach((m) => addMilestone(wsKey, id, m));
  (d.risks || []).forEach((r) => addRisk(wsKey, id, r));
  if (d.update) addUpdate(wsKey, id, d.update);
  return getProgram(wsKey, id);
}
const clampPct = (n) => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));

export function updateProgram(wsKey, id, d) {
  const p = getProgram(wsKey, id);
  if (!p) return null;
  db.prepare("UPDATE programs SET title=?, owner=?, summary=?, rag=?, progress=?, published=?, updated_at=? WHERE id=?").run(
    d.title ?? p.title, d.owner ?? p.owner, d.summary ?? p.summary, pick(d.rag, RAG, p.rag),
    d.progress === undefined ? p.progress : clampPct(d.progress),
    d.published === undefined ? p.published : d.published ? 1 : 0, now(), id);
  return getProgram(wsKey, id);
}
export function deleteProgram(wsKey, id) {
  return db.prepare("DELETE FROM programs WHERE id=? AND workspace_key=?").run(id, wsKey).changes > 0;
}

const owns = (wsKey, programId) => !!getProgram(wsKey, programId);

export function addMilestone(wsKey, programId, m) {
  if (!owns(wsKey, programId)) return null;
  const info = db.prepare("INSERT INTO milestones (program_id,title,due,status) VALUES (?,?,?,?)")
    .run(programId, String(m.title).slice(0, 300), m.due || "", pick(m.status, MS_STATUS, "not_started"));
  touch(programId);
  return Number(info.lastInsertRowid);
}
export function updateMilestone(wsKey, id, d) {
  const m = db.prepare("SELECT m.* FROM milestones m JOIN programs p ON p.id=m.program_id WHERE m.id=? AND p.workspace_key=?").get(id, wsKey);
  if (!m) return false;
  db.prepare("UPDATE milestones SET title=?, due=?, status=? WHERE id=?")
    .run(d.title ?? m.title, d.due ?? m.due, pick(d.status, MS_STATUS, m.status), id);
  touch(m.program_id);
  return true;
}
export function deleteMilestone(wsKey, id) {
  const m = db.prepare("SELECT m.* FROM milestones m JOIN programs p ON p.id=m.program_id WHERE m.id=? AND p.workspace_key=?").get(id, wsKey);
  if (!m) return false;
  db.prepare("DELETE FROM milestones WHERE id=?").run(id);
  touch(m.program_id);
  return true;
}

export function addRisk(wsKey, programId, r) {
  if (!owns(wsKey, programId)) return null;
  const info = db.prepare("INSERT INTO risks (program_id,title,severity,mitigation,status) VALUES (?,?,?,?,?)")
    .run(programId, String(r.title).slice(0, 300), pick(r.severity, SEVERITY, "medium"), r.mitigation || "", pick(r.status, RISK_STATUS, "open"));
  touch(programId);
  return Number(info.lastInsertRowid);
}
export function updateRisk(wsKey, id, d) {
  const r = db.prepare("SELECT r.* FROM risks r JOIN programs p ON p.id=r.program_id WHERE r.id=? AND p.workspace_key=?").get(id, wsKey);
  if (!r) return false;
  db.prepare("UPDATE risks SET title=?, severity=?, mitigation=?, status=? WHERE id=?")
    .run(d.title ?? r.title, pick(d.severity, SEVERITY, r.severity), d.mitigation ?? r.mitigation, pick(d.status, RISK_STATUS, r.status), id);
  touch(r.program_id);
  return true;
}
export function deleteRisk(wsKey, id) {
  const r = db.prepare("SELECT r.* FROM risks r JOIN programs p ON p.id=r.program_id WHERE r.id=? AND p.workspace_key=?").get(id, wsKey);
  if (!r) return false;
  db.prepare("DELETE FROM risks WHERE id=?").run(id);
  touch(r.program_id);
  return true;
}

export function addUpdate(wsKey, programId, body) {
  if (!owns(wsKey, programId)) return null;
  const info = db.prepare("INSERT INTO updates (program_id,body,created_at) VALUES (?,?,?)").run(programId, String(body).slice(0, 5000), now());
  touch(programId);
  return Number(info.lastInsertRowid);
}
export function deleteUpdate(wsKey, id) {
  const u = db.prepare("SELECT u.* FROM updates u JOIN programs p ON p.id=u.program_id WHERE u.id=? AND p.workspace_key=?").get(id, wsKey);
  if (!u) return false;
  db.prepare("DELETE FROM updates WHERE id=?").run(id);
  touch(u.program_id);
  return true;
}
