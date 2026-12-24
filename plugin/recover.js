// Rebuild records from OpenCode's own database for THIS project only (read-only).
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { redact } from "./redact.js"

export function defaultDbPath() {
  const base = process.env.XDG_DATA_HOME || path.join(os.homedir(), ".local", "share")
  return path.join(base, "opencode", "opencode.db")
}

const inside = (dir, projectDir) => {
  const rel = path.relative(path.resolve(projectDir), path.resolve(dir))
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel))
}

/** Records for sessions whose directory is the project or inside it. Subagent sessions are skipped. */
export async function recoverRecords(projectDir, { dbPath = defaultDbPath() } = {}) {
  if (!fs.existsSync(dbPath)) return []
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const sessions = db.prepare("select id, directory from session_v2 where parent_id is null").all()
      .filter((s) => inside(s.directory, projectDir))
    const out = []
    const msgs = db.prepare("select id, type, time_created, data from session_message where session_id = ? and type in ('user','assistant','synthetic') order by seq")
    const parts = db.prepare("select data from session_part where message_id = ? and type = 'text' order by ordinal")
    for (const s of sessions) {
      let skipReply = false // the model's reply to a Tassel command notice is not the student's AI usage
      for (const m of msgs.all(s.id)) {
        const d = JSON.parse(m.data)
        if (m.type === "synthetic") { if (d.metadata?.tassel) skipReply = true }
        else if (m.type === "assistant" && skipReply) skipReply = false
        else if (m.type === "user") {
          out.push({ id: m.id, ts: d.time?.created ?? m.time_created, sessionID: s.id, role: "user", text: redact(d.text) })
        } else {
          const text = parts.all(m.id).map((p) => JSON.parse(p.data).text).join("\n\n")
          out.push({
            id: m.id, ts: d.time?.completed ?? d.time?.created ?? m.time_created, sessionID: s.id, role: "assistant", text: redact(text),
            provider: d.model?.providerID, model: d.model?.id, agent: d.agent,
            tokens: d.tokens ?? null, cost: d.cost ?? null, outcome: d.finish,
          })
        }
      }
    }
    return out
  } finally {
    db.close()
  }
}

/** Recovered records not already in the log. Users are matched by session+text (ids differ). */
export function missingFrom(logged, recovered) {
  const ids = new Set(logged.map((r) => r.id))
  const users = logged.filter((r) => r.role === "user")
  return recovered.filter((r) => {
    if (ids.has(r.id)) return false
    if (r.role === "user") return !users.some((u) => u.sessionID === r.sessionID && u.text === r.text && Math.abs(u.ts - r.ts) < 10_000)
    return true
  })
}

/** Project directory of a session, from OpenCode's database (used when no event has told us yet). */
export function sessionDirectory(sessionID, { dbPath = defaultDbPath() } = {}) {
  if (!fs.existsSync(dbPath)) return null
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try { return db.prepare("select directory from session_v2 where id = ?").get(sessionID)?.directory ?? null } finally { db.close() }
}

/** True if a session in this project looks mid-reply (latest message isn't "idle" and is under 2 minutes old). */
export function isBusy(projectDir, { dbPath = defaultDbPath(), now = Date.now() } = {}) {
  if (!fs.existsSync(dbPath)) return false
  const db = new DatabaseSync(dbPath, { readOnly: true })
  try {
    const last = db.prepare("select type, time_created from session_message where session_id = ? order by seq desc limit 1")
    return db.prepare("select id, directory from session_v2 where parent_id is null").all()
      .filter((s) => inside(s.directory, projectDir))
      .some((s) => { const m = last.get(s.id); return m && m.type !== "idle" && now - m.time_created < 120_000 })
  } catch { return false } finally { db.close() }
}
